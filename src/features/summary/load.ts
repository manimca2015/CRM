import "server-only"

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm"
import { activities, companies, contacts, contactTags, deals, pipelineStages, tags, tenantMembers, users } from "@/db/schema"
import { displayCustomValue } from "@/features/contacts/custom-fields"
import { ActionError } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import { formatCurrency } from "@/lib/format"
import { FIELD_PREFIX, SUMMARY_LIMITS, firstNameOnly, safeTimeZone, type SummaryInput } from "./summary"

export type LoadedDeal = {
  /** Deal owner, only while they are still a member of this workspace. */
  ownerId: string | null
  stageKind: string | null
}

/**
 * Everything the AI features send about one contact or deal: facts (never
 * phone, email or last name), the newest activities and open tasks. Read as
 * this member under RLS, so a record they cannot open is "Not found.". Call it
 * inside guardDb so database errors are logged by code only.
 */
export async function loadRecordInput(
  ctx: TenantContext,
  kind: "contact" | "deal",
  id: string,
  timeZone?: string
): Promise<SummaryInput & { deal?: LoadedDeal }> {
  const tenantId = ctx.tenant.id
  const owner = users
  return ctx.db(async (tx) => {
        let facts: SummaryInput["facts"]
        let deal: LoadedDeal | undefined
        if (kind === "contact") {
          const [contact] = await tx
            .select({
              firstName: contacts.firstName,
              customFields: contacts.customFields,
              companyName: companies.name,
              industry: companies.industry,
              ownerName: owner.name,
            })
            .from(contacts)
            .leftJoin(companies, eq(companies.id, contacts.companyId))
            .leftJoin(owner, eq(owner.id, contacts.ownerId))
            .where(and(eq(contacts.id, id), eq(contacts.tenantId, tenantId)))
            .limit(1)
          if (!contact) throw new ActionError("Not found.")
          const tagRows = await tx
            .select({ name: tags.name })
            .from(contactTags)
            .innerJoin(tags, eq(tags.id, contactTags.tagId))
            .where(eq(contactTags.contactId, id))
            .orderBy(asc(tags.name))
          const defs = ctx.tenant.settings.customFields?.contact ?? []
          facts = [
            ["Contact", firstNameOnly(contact.firstName) ?? ""],
            ["Company", contact.companyName ?? ""],
            ["Industry", contact.industry ?? ""],
            ["Owner", firstNameOnly(contact.ownerName) ?? "Unassigned"],
            ["Tags", tagRows.map((row) => row.name).join(", ")],
            ...defs.map(
              (def) =>
                [`${FIELD_PREFIX}${def.label}`, displayCustomValue(def, contact.customFields[def.key])] as [
                  string,
                  string,
                ]
            ),
          ]
        } else {
          const [row] = await tx
            .select({
              title: deals.title,
              value: deals.value,
              currency: deals.currency,
              probability: deals.probability,
              expectedCloseDate: deals.expectedCloseDate,
              stageName: pipelineStages.name,
              stageKind: pipelineStages.kind,
              // A departed owner keeps deals.owner_id but has no membership row.
              ownerId: tenantMembers.userId,
              contactFirstName: contacts.firstName,
              companyName: companies.name,
              ownerName: owner.name,
            })
            .from(deals)
            .leftJoin(pipelineStages, eq(pipelineStages.id, deals.stageId))
            .leftJoin(contacts, eq(contacts.id, deals.contactId))
            .leftJoin(companies, eq(companies.id, deals.companyId))
            .leftJoin(owner, eq(owner.id, deals.ownerId))
            .leftJoin(
              tenantMembers,
              and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, deals.ownerId))
            )
            .where(and(eq(deals.id, id), eq(deals.tenantId, tenantId)))
            .limit(1)
          if (!row) throw new ActionError("Not found.")
          deal = { ownerId: row.ownerId, stageKind: row.stageKind }
          facts = [
            ["Deal", row.title],
            ["Value", formatCurrency(row.value, row.currency)],
            ["Stage", row.stageName ? `${row.stageName} (${row.stageKind})` : ""],
            ["Probability", `${row.probability}%`],
            ["Expected close", row.expectedCloseDate ?? ""],
            ["Contact", firstNameOnly(row.contactFirstName) ?? ""],
            ["Company", row.companyName ?? ""],
            ["Owner", firstNameOnly(row.ownerName) ?? "Unassigned"],
          ]
        }

        const activityColumns = {
          type: activities.type,
          at: activities.createdAt,
          author: users.name,
          content: activities.content,
          dueDate: activities.dueDate,
          completedAt: activities.completedAt,
        }
        const onRecord = and(
          eq(activities.tenantId, tenantId),
          kind === "contact" ? eq(activities.contactId, id) : eq(activities.dealId, id)
        )
        const rows = await tx
          .select(activityColumns)
          .from(activities)
          .leftJoin(users, eq(users.id, activities.userId))
          .where(onRecord)
          .orderBy(desc(activities.createdAt), desc(activities.id))
          .limit(SUMMARY_LIMITS.activities)
        // Open tasks can be older than the newest activities; they matter most.
        const openTasks = await tx
          .select(activityColumns)
          .from(activities)
          .leftJoin(users, eq(users.id, activities.userId))
          .where(and(onRecord, eq(activities.type, "task"), isNull(activities.completedAt)))
          .orderBy(sql`${activities.dueDate} asc nulls last`, desc(activities.createdAt))
          .limit(SUMMARY_LIMITS.openTasks)
        const withFirstName = (row: (typeof rows)[number]) => ({ ...row, author: firstNameOnly(row.author) })

        return {
          kind: kind,
          facts,
          activities: rows.map(withFirstName),
          openTasks: openTasks.map(withFirstName),
          today: new Date(),
          timeZone: safeTimeZone(timeZone),
          deal,
        }
  })
}
