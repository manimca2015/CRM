"use server"

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm"
import { z } from "zod"
import { activities, companies, contacts, contactTags, deals, pipelineStages, tags, users } from "@/db/schema"
import { displayCustomValue } from "@/features/contacts/custom-fields"
import { guardDb } from "@/features/data-quality/db-guard"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { runAiCall } from "@/lib/ai-call"
import { formatCurrency } from "@/lib/format"
import { claudeSummaryCaller } from "./ai-summary"
import {
  FIELD_PREFIX,
  SUMMARY_LIMITS,
  buildSummaryPrompt,
  cleanSummary,
  firstNameOnly,
  hasHistory,
  type RecordSummary,
  safeTimeZone,
  type SummaryInput,
} from "./summary"

const schema = z.object({
  kind: z.enum(["contact", "deal"]),
  id: z.uuid(),
  /** The browser's IANA time zone, for writing dates; checked by safeTimeZone. */
  timeZone: z.string().max(64).optional(),
})

const FAILED = "Couldn't summarize. Try again."
/** Stays inside the page's 60 s maxDuration with room for the database reads. */
const AI_TIMEOUT_MS = 40_000

/**
 * A short AI brief for one contact or deal, built from the record and its
 * newest activities. Nothing is saved. The record is read as this member, so
 * one they cannot open is "Not found." and never reaches Claude.
 */
export async function summarizeRecord(raw: {
  kind: "contact" | "deal"
  id: string
  timeZone?: string
}): Promise<ActionResult<RecordSummary | "no-history">> {
  return runTenantAction({ schema, raw }, async (input, ctx) => {
    if (!isAiAvailable(ctx.tenant.settings, aiConfigured())) {
      throw new ActionError("AI suggestions are turned off.")
    }
    const tenantId = ctx.tenant.id
    const owner = users

    const summaryInput: SummaryInput = await guardDb("record-summary", FAILED, () =>
      ctx.db(async (tx) => {
        let facts: SummaryInput["facts"]
        if (input.kind === "contact") {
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
            .where(and(eq(contacts.id, input.id), eq(contacts.tenantId, tenantId)))
            .limit(1)
          if (!contact) throw new ActionError("Not found.")
          const tagRows = await tx
            .select({ name: tags.name })
            .from(contactTags)
            .innerJoin(tags, eq(tags.id, contactTags.tagId))
            .where(eq(contactTags.contactId, input.id))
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
          const [deal] = await tx
            .select({
              title: deals.title,
              value: deals.value,
              currency: deals.currency,
              probability: deals.probability,
              expectedCloseDate: deals.expectedCloseDate,
              stageName: pipelineStages.name,
              stageKind: pipelineStages.kind,
              contactFirstName: contacts.firstName,
              companyName: companies.name,
              ownerName: owner.name,
            })
            .from(deals)
            .leftJoin(pipelineStages, eq(pipelineStages.id, deals.stageId))
            .leftJoin(contacts, eq(contacts.id, deals.contactId))
            .leftJoin(companies, eq(companies.id, deals.companyId))
            .leftJoin(owner, eq(owner.id, deals.ownerId))
            .where(and(eq(deals.id, input.id), eq(deals.tenantId, tenantId)))
            .limit(1)
          if (!deal) throw new ActionError("Not found.")
          facts = [
            ["Deal", deal.title],
            ["Value", formatCurrency(deal.value, deal.currency)],
            ["Stage", deal.stageName ? `${deal.stageName} (${deal.stageKind})` : ""],
            ["Probability", `${deal.probability}%`],
            ["Expected close", deal.expectedCloseDate ?? ""],
            ["Contact", firstNameOnly(deal.contactFirstName) ?? ""],
            ["Company", deal.companyName ?? ""],
            ["Owner", firstNameOnly(deal.ownerName) ?? "Unassigned"],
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
          input.kind === "contact" ? eq(activities.contactId, input.id) : eq(activities.dealId, input.id)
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
          kind: input.kind,
          facts,
          activities: rows.map(withFirstName),
          openTasks: openTasks.map(withFirstName),
          today: new Date(),
          timeZone: safeTimeZone(input.timeZone),
        }
      })
    )

    if (!hasHistory(summaryInput)) return "no-history"

    const outcome = await runAiCall(
      "record-summary",
      (signal) => claudeSummaryCaller(buildSummaryPrompt(summaryInput), { signal }),
      AI_TIMEOUT_MS
    )
    if (!outcome.ok) throw new ActionError(FAILED)
    return cleanSummary(outcome.value)
  })
}
