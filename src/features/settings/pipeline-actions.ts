"use server"

import { and, asc, count, eq, isNotNull, isNull } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { deals, pipelineStages } from "@/db/schema"
import { ActionError, runTenantAction } from "@/lib/action"
import { normalizeHex } from "@/lib/branding"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { moveStage, removesLastOpenStage, STAGE_KINDS } from "./stage-order"

const MAX_STAGES = 20

const stageFields = {
  name: z.string().trim().min(1, "Enter a stage name.").max(40, "Keep the name under 40 characters."),
  color: z
    .string()
    .trim()
    .refine((value) => normalizeHex(value) !== null, "Enter a hex color like #2563eb.")
    .transform((value) => normalizeHex(value)!),
  probability: z
    .number("Enter a whole number from 0 to 100.")
    .int("Enter a whole number from 0 to 100.")
    .min(0, "Enter a whole number from 0 to 100.")
    .max(100, "Enter a whole number from 0 to 100."),
  kind: z.enum(STAGE_KINDS),
}

/** The tenant's stages in order, locked so concurrent edits serialize. */
async function lockStages(ctx: TenantContext, tx: Tx) {
  return tx
    .select({
      id: pipelineStages.id,
      name: pipelineStages.name,
      kind: pipelineStages.kind,
      position: pipelineStages.position,
    })
    .from(pipelineStages)
    .where(eq(pipelineStages.tenantId, ctx.tenant.id))
    .orderBy(asc(pipelineStages.position), asc(pipelineStages.createdAt))
    .for("update")
}

async function writePositions(ctx: TenantContext, tx: Tx, ids: string[]) {
  for (const [position, id] of ids.entries()) {
    await tx
      .update(pipelineStages)
      .set({ position })
      .where(and(eq(pipelineStages.id, id), eq(pipelineStages.tenantId, ctx.tenant.id)))
  }
}

function stagesChanged() {
  revalidatePath("/", "layout")
}

export async function createStageAction(raw: unknown) {
  return runTenantAction(
    { schema: z.object(stageFields), raw, permission: "settings.manage" },
    async (input, ctx) => {
      await ctx.db(async (tx) => {
        const stages = await lockStages(ctx, tx)
        if (stages.length >= MAX_STAGES) {
          throw new ActionError(`A pipeline can have up to ${MAX_STAGES} stages.`)
        }
        const [created] = await tx
          .insert(pipelineStages)
          .values({ ...input, tenantId: ctx.tenant.id, position: stages.length })
          .returning({ id: pipelineStages.id })
        // Close any gaps left by earlier edits.
        await writePositions(ctx, tx, [...stages.map((stage) => stage.id), created.id])
      })
      stagesChanged()
    }
  )
}

export async function updateStageAction(raw: unknown) {
  return runTenantAction(
    { schema: z.object({ id: z.uuid(), ...stageFields }), raw, permission: "settings.manage" },
    async ({ id, ...input }, ctx) => {
      await ctx.db(async (tx) => {
        const stages = await lockStages(ctx, tx)
        const current = stages.find((stage) => stage.id === id)
        if (!current) throw new ActionError("That stage no longer exists.")
        if (removesLastOpenStage(stages, id, input.kind)) {
          throw new ActionError(
            "Keep at least one open stage, so new deals have somewhere to start."
          )
        }

        const inStage = and(eq(pipelineStages.id, id), eq(pipelineStages.tenantId, ctx.tenant.id))
        await tx.update(pipelineStages).set(input).where(inStage)

        // Deals follow their stage: closed while it is won/lost, open otherwise.
        const wasClosed = current.kind !== "open"
        const isClosed = input.kind !== "open"
        if (wasClosed !== isClosed) {
          const dealsInStage = and(eq(deals.stageId, id), eq(deals.tenantId, ctx.tenant.id))
          if (isClosed) {
            await tx
              .update(deals)
              .set({ closedAt: new Date(), updatedAt: new Date() })
              .where(and(dealsInStage, isNull(deals.closedAt)))
          } else {
            await tx
              .update(deals)
              .set({ closedAt: null, updatedAt: new Date() })
              .where(and(dealsInStage, isNotNull(deals.closedAt)))
          }
        }
      })
      stagesChanged()
    }
  )
}

export async function moveStageAction(raw: unknown) {
  return runTenantAction(
    {
      schema: z.object({ id: z.uuid(), direction: z.enum(["up", "down"]) }),
      raw,
      permission: "settings.manage",
    },
    async ({ id, direction }, ctx) => {
      await ctx.db(async (tx) => {
        const stages = await lockStages(ctx, tx)
        const order = moveStage(
          stages.map((stage) => stage.id),
          id,
          direction
        )
        if (!order) throw new ActionError("That stage no longer exists.")
        await writePositions(ctx, tx, order)
      })
      stagesChanged()
    }
  )
}

export async function deleteStageAction(raw: unknown) {
  return runTenantAction(
    { schema: z.object({ id: z.uuid() }), raw, permission: "settings.manage" },
    async ({ id }, ctx) => {
      await ctx.db(async (tx) => {
        const stages = await lockStages(ctx, tx)
        if (!stages.some((stage) => stage.id === id)) {
          throw new ActionError("That stage no longer exists.")
        }
        if (removesLastOpenStage(stages, id, null)) {
          throw new ActionError(
            "Keep at least one open stage, so new deals have somewhere to start."
          )
        }
        const [{ dealCount }] = await tx
          .select({ dealCount: count() })
          .from(deals)
          .where(and(eq(deals.stageId, id), eq(deals.tenantId, ctx.tenant.id)))
        if (dealCount > 0) {
          throw new ActionError(
            `This stage still has ${dealCount} deal${dealCount === 1 ? "" : "s"}. Move them to another stage first.`
          )
        }
        // A deal added in the meantime is caught by the stage foreign key.
        await tx
          .delete(pipelineStages)
          .where(and(eq(pipelineStages.id, id), eq(pipelineStages.tenantId, ctx.tenant.id)))
        await writePositions(
          ctx,
          tx,
          stages.filter((stage) => stage.id !== id).map((stage) => stage.id)
        )
      })
      stagesChanged()
    }
  )
}
