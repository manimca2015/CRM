"use server"

import { and, asc, desc, eq, inArray, lte, ne, sql } from "drizzle-orm"
import { z } from "zod"
import { activities, companies, contacts, contactTags, tags } from "@/db/schema"
import { dbErrorCode } from "@/features/csv/db-error"
import { TAG_LIMITS, type Tag } from "@/features/tags/tags"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { runAiCall } from "@/lib/ai-call"
import { can } from "@/lib/permissions"
import { claudeTagCaller } from "./ai-tags"
import {
  buildTagPrompt,
  filterTagSuggestions,
  TAG_SUGGEST_LIMITS,
  tagBatchBudget,
  tagInputFor,
  type TagInput,
  type TagSuggestion,
} from "./tag-suggest"

const suggestSchema = z.object({
  contactIds: z.array(z.uuid()).min(1).max(TAG_SUGGEST_LIMITS.contactsPerCall),
})

export type TagSuggestResults = {
  /** Per visible contact: suggestions, or "no-info" when there was nothing to send. */
  results: Record<string, TagSuggestion[] | "no-info">
  /** True when Claude was asked but gave no usable answer. */
  aiFailed: boolean
}

/**
 * Suggests tags for 1–20 contacts with one Claude call. Nothing is saved: the
 * person adds each suggestion. Contacts the member can't see are left out.
 */
export async function suggestContactTags(raw: {
  contactIds: string[]
}): Promise<ActionResult<TagSuggestResults>> {
  return runTenantAction({ schema: suggestSchema, raw }, async (input, ctx) => {
    if (!isAiAvailable(ctx.tenant.settings, aiConfigured())) {
      throw new ActionError("AI suggestions are turned off.")
    }
    const ids = [...new Set(input.contactIds)]
    if (ids.length > 1 && !can(ctx.role, "records.cleanup")) {
      throw new ActionError("You don't have permission to do that.")
    }

    const defs = ctx.tenant.settings.customFields?.contact ?? []
    const fieldLabels = Object.fromEntries(defs.map((def) => [def.key, def.label]))

    let loaded: { inputs: Array<{ id: string; input: TagInput | null }>; allTags: Tag[]; onContact: Map<string, Tag[]> }
    try {
      loaded = await ctx.db(async (tx) => {
        const rows = await tx
          .select({
            id: contacts.id,
            email: contacts.email,
            customFields: contacts.customFields,
            companyName: companies.name,
            industry: companies.industry,
          })
          .from(contacts)
          .leftJoin(companies, eq(companies.id, contacts.companyId))
          .where(inArray(contacts.id, ids))
        const visible = rows.map((row) => row.id)
        if (visible.length === 0) return { inputs: [], allTags: [], onContact: new Map() }

        // Latest notes per contact; audit ("system") entries say nothing about the contact.
        const ranked = tx
          .select({
            contactId: activities.contactId,
            content: activities.content,
            createdAt: activities.createdAt,
            rank: sql<number>`row_number() over (partition by ${activities.contactId} order by ${activities.createdAt} desc)`.as("rank"),
          })
          .from(activities)
          .where(and(inArray(activities.contactId, visible), ne(activities.type, "system")))
          .as("ranked")
        const notes = await tx
          .select({ contactId: ranked.contactId, content: ranked.content })
          .from(ranked)
          .where(lte(ranked.rank, TAG_SUGGEST_LIMITS.notes))
          .orderBy(desc(ranked.createdAt))

        const allTags = await tx
          .select({ id: tags.id, name: tags.name })
          .from(tags)
          .orderBy(asc(tags.name))
          .limit(TAG_LIMITS.perTenant)
        const current = await tx
          .select({ contactId: contactTags.contactId, id: tags.id, name: tags.name })
          .from(contactTags)
          .innerJoin(tags, eq(tags.id, contactTags.tagId))
          .where(inArray(contactTags.contactId, visible))

        const notesBy = new Map<string, string[]>()
        for (const note of notes) {
          if (!note.contactId) continue
          notesBy.set(note.contactId, [...(notesBy.get(note.contactId) ?? []), note.content])
        }
        const onContact = new Map<string, Tag[]>()
        for (const row of current) {
          onContact.set(row.contactId, [...(onContact.get(row.contactId) ?? []), { id: row.id, name: row.name }])
        }
        const inputs = rows.map((row) => ({
          id: row.id,
          input: tagInputFor({
            email: row.email,
            companyName: row.companyName,
            industry: row.industry,
            customFields: row.customFields,
            fieldLabels,
            activities: notesBy.get(row.id) ?? [],
          }),
        }))
        return { inputs, allTags, onContact }
      })
    } catch (err) {
      if (err instanceof ActionError) throw err
      if (err instanceof Error && "digest" in err) throw err
      console.warn("[tag-suggest] failed", { code: dbErrorCode(err) })
      throw new ActionError("Couldn't get suggestions. Try again.")
    }

    const results: TagSuggestResults["results"] = {}
    // Short keys in the prompt; database ids never leave the server.
    const asked: Array<{ key: string; id: string; input: TagInput }> = []
    for (const { id, input: tagInput } of loaded.inputs) {
      if (tagInput) asked.push({ key: `c${asked.length + 1}`, id, input: tagInput })
      else results[id] = "no-info"
    }
    if (asked.length === 0) return { results, aiFailed: false }

    const prompt = buildTagPrompt(
      asked.map(({ key, input: tagInput }) => ({ key, input: tagInput })),
      loaded.allTags.map((tag) => tag.name),
    )
    const budget = tagBatchBudget(asked.length)
    const outcome = await runAiCall(
      "tag-suggest",
      (signal) => claudeTagCaller(prompt, { maxTokens: budget.maxTokens, signal }),
      budget.timeoutMs,
    )
    if (!outcome.ok) return { results, aiFailed: true }

    const byKey = new Map(outcome.value.map((entry) => [entry.id, entry.tags]))
    for (const { key, id } of asked) {
      results[id] = filterTagSuggestions(byKey.get(key) ?? [], loaded.allTags, loaded.onContact.get(id) ?? [])
    }
    return { results, aiFailed: false }
  })
}
