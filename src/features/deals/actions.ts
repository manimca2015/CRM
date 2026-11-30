"use server"

import { and, asc, eq, inArray, max, ne, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import {
  attachments,
  companies,
  contacts,
  deals,
  pipelineStages,
  tenantMembers,
} from "@/db/schema"
import { logSystemActivity } from "@/features/activities/log"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { can } from "@/lib/permissions"
import { deleteObject, keyBelongsToTenant } from "@/lib/storage"
import { planMove, type Positioned } from "./reorder"
import {
  createDealSchema,
  deleteDealSchema,
  moveDealSchema,
  updateDealSchema,
} from "./schemas"

const GONE = "That deal no longer exists, or you don't have access to it."
const MOVED_MEANWHILE = "Someone else just moved this deal. The board has been refreshed; try again."

function revalidateDeal(id: string) {
  revalidatePath("/deals")
  revalidatePath(`/deals/${id}`)
}

/**
 * Locks the given pipeline stages, always in id order. Every operation that
 * changes which deals are in a stage, or their order, takes these locks before
 * touching any deal row, so two members reordering the same columns run one
 * after the other and can never deadlock.
 */
async function lockStages(tx: Tx, tenantId: string, stageIds: string[]) {
  return tx
    .select({
      id: pipelineStages.id,
      name: pipelineStages.name,
      probability: pipelineStages.probability,
      kind: pipelineStages.kind,
    })
    .from(pipelineStages)
    .where(and(eq(pipelineStages.tenantId, tenantId), inArray(pipelineStages.id, stageIds)))
    .orderBy(asc(pipelineStages.id))
    .for("update")
}

/** Position that puts a deal after every card this member can see in the stage. */
async function endPosition(tx: Tx, tenantId: string, stageId: string, exceptDealId?: string) {
  const [row] = await tx
    .select({ last: max(deals.position) })
    .from(deals)
    .where(
      and(
        eq(deals.tenantId, tenantId),
        eq(deals.stageId, stageId),
        exceptDealId ? ne(deals.id, exceptDealId) : undefined
      )
    )
  return (row?.last ?? -1) + 1
}

async function assertContact(tx: Tx, tenantId: string, contactId: string) {
  const [row] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.tenantId, tenantId)))
    .limit(1)
  if (!row) throw new ActionError("That contact isn't available. Pick another one.")
}

async function assertCompany(tx: Tx, tenantId: string, companyId: string) {
  const [row] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.tenantId, tenantId)))
    .limit(1)
  if (!row) throw new ActionError("That company isn't available. Pick another one.")
}

async function assertMember(tx: Tx, tenantId: string, userId: string) {
  const [row] = await tx
    .select({ id: tenantMembers.id })
    .from(tenantMembers)
    .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, userId)))
    .limit(1)
  if (!row) throw new ActionError("That owner is not a member of this workspace.")
}

/**
 * Moves a deal to `toIndex` of `toStageId` (the index it should have in that
 * column once moved). One transaction: stage locks, then row locks on every
 * visible deal in the source and target columns, then the position rewrite.
 */
export async function moveDeal(
  raw: unknown
): Promise<ActionResult<{ stageId: string; index: number }>> {
  return runTenantAction({ schema: moveDealSchema, raw }, async (input, ctx) => {
    const tenantId = ctx.tenant.id

    const result = await ctx.db(async (tx) => {
      // Unlocked read, only to learn which stages to lock.
      const [seen] = await tx
        .select({ stageId: deals.stageId })
        .from(deals)
        .where(and(eq(deals.id, input.dealId), eq(deals.tenantId, tenantId)))
        .limit(1)
      if (!seen) throw new ActionError(GONE)

      const stageIds = [...new Set([seen.stageId, input.toStageId])]
      const stages = await lockStages(tx, tenantId, stageIds)
      const toStage = stages.find((stage) => stage.id === input.toStageId)
      if (!toStage) throw new ActionError("That stage no longer exists. Refresh the board and try again.")

      const rows = await tx
        .select({
          id: deals.id,
          stageId: deals.stageId,
          position: deals.position,
          createdAt: deals.createdAt,
        })
        .from(deals)
        .where(and(eq(deals.tenantId, tenantId), inArray(deals.stageId, stageIds)))
        .orderBy(asc(deals.id))
        .for("update")

      // The deal left the stage we locked between the first read and the lock.
      const deal = rows.find((row) => row.id === input.dealId)
      if (!deal) throw new ActionError(MOVED_MEANWHILE)
      const fromStage = stages.find((stage) => stage.id === deal.stageId)
      if (!fromStage) throw new ActionError(MOVED_MEANWHILE)

      // Same order the board query uses.
      const column = (stageId: string): Positioned[] =>
        rows
          .filter((row) => row.stageId === stageId)
          .sort(
            (a, b) =>
              a.position - b.position ||
              a.createdAt.getTime() - b.createdAt.getTime() ||
              (a.id < b.id ? -1 : 1)
          )

      const stageChanged = fromStage.id !== toStage.id
      const plan = planMove({
        dealId: deal.id,
        fromStageId: fromStage.id,
        toStageId: toStage.id,
        toIndex: input.toIndex,
        source: column(fromStage.id),
        target: column(toStage.id),
        // A member limited to their own records only sees part of each column.
        dense: ctx.scope === "all",
      })

      if (plan.others.length > 0) {
        const values = sql.join(
          plan.others.map((row) => sql`(${row.id}::uuid, ${row.position}::int)`),
          sql`, `
        )
        await tx.execute(sql`
          update ${deals} set "position" = v.position
          from (values ${values}) as v(id, position)
          where ${deals.id} = v.id and ${deals.tenantId} = ${tenantId}
        `)
      }

      if (stageChanged || plan.dealPosition !== deal.position) {
        const now = new Date()
        await tx
          .update(deals)
          .set({
            position: plan.dealPosition,
            updatedAt: now,
            ...(stageChanged && {
              stageId: toStage.id,
              probability: toStage.probability,
              closedAt: toStage.kind === "open" ? null : now,
            }),
          })
          .where(and(eq(deals.id, deal.id), eq(deals.tenantId, tenantId)))
      }

      if (stageChanged) {
        await logSystemActivity(tx, ctx, {
          dealId: deal.id,
          content: `Moved from ${fromStage.name} to ${toStage.name}`,
          metadata: {
            event: "deal.stage_changed",
            fromStageId: fromStage.id,
            toStageId: toStage.id,
          },
        })
      }

      return { stageId: toStage.id, index: plan.index }
    })

    revalidateDeal(input.dealId)
    return result
  })
}

/** Who should own the deal, given what the member asked for and may do. */
async function resolveOwner(
  tx: Tx,
  ctx: TenantContext,
  requested: string | null | undefined,
  current: string | null | undefined
): Promise<string | null> {
  const fallback = current === undefined ? ctx.user.id : current
  if (requested === undefined || requested === fallback) return fallback
  if (!can(ctx.role, "records.assign")) {
    throw new ActionError("You don't have permission to change who owns a deal.")
  }
  if (requested !== null) await assertMember(tx, ctx.tenant.id, requested)
  return requested
}

export async function createDeal(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction({ schema: createDealSchema, raw }, async (input, ctx) => {
    const tenantId = ctx.tenant.id

    const id = await ctx.db(async (tx) => {
      const [stage] = await lockStages(tx, tenantId, [input.stageId])
      if (!stage) throw new ActionError("That stage no longer exists. Refresh and try again.")
      if (input.contactId) await assertContact(tx, tenantId, input.contactId)
      if (input.companyId) await assertCompany(tx, tenantId, input.companyId)
      // Without `records.assign` a new deal always belongs to its creator.
      const ownerId = await resolveOwner(tx, ctx, input.ownerId, undefined)

      const [created] = await tx
        .insert(deals)
        .values({
          tenantId,
          stageId: stage.id,
          contactId: input.contactId,
          companyId: input.companyId,
          ownerId,
          title: input.title,
          value: input.value.toFixed(2),
          currency: input.currency,
          expectedCloseDate: input.expectedCloseDate,
          probability: input.probability,
          position: await endPosition(tx, tenantId, stage.id),
          closedAt: stage.kind === "open" ? null : new Date(),
        })
        .returning({ id: deals.id })

      await logSystemActivity(tx, ctx, {
        dealId: created.id,
        content: `Deal created in ${stage.name}`,
        metadata: { event: "deal.created", stageId: stage.id },
      })
      return created.id
    })

    revalidateDeal(id)
    return { id }
  })
}

export async function updateDeal(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction({ schema: updateDealSchema, raw }, async (input, ctx) => {
    const tenantId = ctx.tenant.id

    await ctx.db(async (tx) => {
      const [seen] = await tx
        .select({ stageId: deals.stageId })
        .from(deals)
        .where(and(eq(deals.id, input.id), eq(deals.tenantId, tenantId)))
        .limit(1)
      if (!seen) throw new ActionError(GONE)

      const stages = await lockStages(tx, tenantId, [...new Set([seen.stageId, input.stageId])])
      const toStage = stages.find((stage) => stage.id === input.stageId)
      if (!toStage) throw new ActionError("That stage no longer exists. Refresh and try again.")

      const [deal] = await tx
        .select({
          id: deals.id,
          stageId: deals.stageId,
          ownerId: deals.ownerId,
          contactId: deals.contactId,
          companyId: deals.companyId,
        })
        .from(deals)
        .where(and(eq(deals.id, input.id), eq(deals.tenantId, tenantId)))
        .for("update")
      if (!deal) throw new ActionError(GONE)
      const fromStage = stages.find((stage) => stage.id === deal.stageId)
      if (!fromStage) throw new ActionError(MOVED_MEANWHILE)

      const contactId = input.contactId === undefined ? deal.contactId : input.contactId
      const companyId = input.companyId === undefined ? deal.companyId : input.companyId
      if (contactId && contactId !== deal.contactId) await assertContact(tx, tenantId, contactId)
      if (companyId && companyId !== deal.companyId) await assertCompany(tx, tenantId, companyId)
      const ownerId = await resolveOwner(tx, ctx, input.ownerId, deal.ownerId)

      const stageChanged = fromStage.id !== toStage.id
      const now = new Date()
      await tx
        .update(deals)
        .set({
          title: input.title,
          value: input.value.toFixed(2),
          currency: input.currency,
          expectedCloseDate: input.expectedCloseDate,
          probability: input.probability,
          ownerId,
          contactId,
          companyId,
          updatedAt: now,
          ...(stageChanged && {
            stageId: toStage.id,
            position: await endPosition(tx, tenantId, toStage.id, deal.id),
            closedAt: toStage.kind === "open" ? null : now,
          }),
        })
        .where(and(eq(deals.id, deal.id), eq(deals.tenantId, tenantId)))

      if (stageChanged) {
        await logSystemActivity(tx, ctx, {
          dealId: deal.id,
          content: `Moved from ${fromStage.name} to ${toStage.name}`,
          metadata: {
            event: "deal.stage_changed",
            fromStageId: fromStage.id,
            toStageId: toStage.id,
          },
        })
      }
    })

    revalidateDeal(input.id)
    return { id: input.id }
  })
}

export async function deleteDeal(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction(
    { schema: deleteDealSchema, raw, permission: "records.delete" },
    async (input, ctx) => {
      const tenantId = ctx.tenant.id

      const keys = await ctx.db(async (tx) => {
        const [deal] = await tx
          .select({ id: deals.id })
          .from(deals)
          .where(and(eq(deals.id, input.id), eq(deals.tenantId, tenantId)))
          .for("update")
        if (!deal) throw new ActionError(GONE)

        // The rows cascade with the deal; their objects have to be removed by hand.
        const files = await tx
          .select({ key: attachments.storageKey })
          .from(attachments)
          .where(and(eq(attachments.dealId, deal.id), eq(attachments.tenantId, tenantId)))

        await tx.delete(deals).where(and(eq(deals.id, deal.id), eq(deals.tenantId, tenantId)))
        return files.map((file) => file.key)
      })

      await Promise.all(
        keys
          .filter((key) => keyBelongsToTenant(key, tenantId))
          .map((key) =>
            deleteObject(key).catch((error) => console.error("[deals] orphaned object", key, error))
          )
      )

      revalidateDeal(input.id)
      return { id: input.id }
    }
  )
}
