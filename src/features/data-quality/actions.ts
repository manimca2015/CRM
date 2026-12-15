"use server"

import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { activities, companies, contacts, contactTags, tags } from "@/db/schema"
import { dbErrorCode } from "@/features/csv/db-error"
import { TAG_LIMITS, type Tag } from "@/features/tags/tags"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { runAiCall } from "@/lib/ai-call"
import { can } from "@/lib/permissions"
import { claudeIndustryCaller } from "./ai-industry"
import { claudeTagCaller } from "./ai-tags"
import {
  buildIndustryPrompt,
  filterIndustrySuggestions,
  INDUSTRY_LIMITS,
  industryBatchBudget,
  type IndustrySuggestion,
} from "./industry-suggest"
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

const noIndustry = or(isNull(companies.industry), sql`btrim(${companies.industry}) = ''`)

/** Up to 20 companies with no industry, oldest first. */
export async function listCompaniesWithoutIndustry(): Promise<
  ActionResult<Array<{ id: string; name: string; domain: string | null }>>
> {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "records.cleanup" },
    async (_input, ctx) => {
      try {
        return await ctx.db((tx) =>
          tx
            .select({ id: companies.id, name: companies.name, domain: companies.domain })
            .from(companies)
            .where(noIndustry)
            .orderBy(asc(companies.createdAt), asc(companies.id))
            .limit(INDUSTRY_LIMITS.companiesPerCall),
        )
      } catch (err) {
        if (err instanceof ActionError) throw err
        if (err instanceof Error && "digest" in err) throw err
        console.warn("[industry-suggest] failed", { code: dbErrorCode(err) })
        throw new ActionError("Couldn't get suggestions. Try again.")
      }
    },
  )
}

const industrySuggestSchema = z.object({
  companyIds: z.array(z.uuid()).min(1).max(INDUSTRY_LIMITS.companiesPerCall),
})

/**
 * Suggests an industry for 1–20 companies with one Claude call, sending only
 * name and domain. Nothing is saved: the person accepts each suggestion.
 */
export async function suggestIndustries(raw: {
  companyIds: string[]
}): Promise<ActionResult<{ suggestions: IndustrySuggestion[]; aiFailed: boolean }>> {
  return runTenantAction({ schema: industrySuggestSchema, raw, permission: "records.cleanup" }, async (input, ctx) => {
    if (!isAiAvailable(ctx.tenant.settings, aiConfigured())) {
      throw new ActionError("AI suggestions are turned off.")
    }
    const ids = [...new Set(input.companyIds)]

    let loaded: { rows: Array<{ id: string; name: string; domain: string | null }>; known: string[] }
    try {
      loaded = await ctx.db(async (tx) => {
        const rows = await tx
          .select({ id: companies.id, name: companies.name, domain: companies.domain })
          .from(companies)
          .where(and(inArray(companies.id, ids), noIndustry))
        const industries = await tx
          .selectDistinct({ industry: companies.industry })
          .from(companies)
          .where(and(isNotNull(companies.industry), sql`btrim(${companies.industry}) <> ''`))
          .orderBy(asc(companies.industry))
          .limit(INDUSTRY_LIMITS.known)
        return { rows, known: industries.map((row) => row.industry ?? "") }
      })
    } catch (err) {
      if (err instanceof ActionError) throw err
      if (err instanceof Error && "digest" in err) throw err
      console.warn("[industry-suggest] failed", { code: dbErrorCode(err) })
      throw new ActionError("Couldn't get suggestions. Try again.")
    }
    if (loaded.rows.length === 0) return { suggestions: [], aiFailed: false }

    // Short refs in the prompt; database ids never leave the server.
    const refs = new Map<string, string>()
    const asked = loaded.rows.map((row, i) => {
      const ref = `co${i + 1}`
      refs.set(ref, row.id)
      return { ref, name: row.name, domain: row.domain }
    })
    const prompt = buildIndustryPrompt(asked, loaded.known)
    const budget = industryBatchBudget(asked.length)
    const outcome = await runAiCall(
      "industry-suggest",
      (signal) => claudeIndustryCaller(prompt, { maxTokens: budget.maxTokens, signal }),
      budget.timeoutMs,
    )
    if (!outcome.ok) return { suggestions: [], aiFailed: true }
    return { suggestions: filterIndustrySuggestions(outcome.value, refs, loaded.known), aiFailed: false }
  })
}

const setIndustriesSchema = z.object({
  items: z
    .array(z.object({ companyId: z.uuid(), industry: z.string().trim().min(1).max(INDUSTRY_LIMITS.maxChars) }))
    .min(1)
    .max(INDUSTRY_LIMITS.companiesPerCall),
})

/** Saves accepted industries; companies that got an industry meanwhile are skipped. */
export async function setCompanyIndustries(raw: {
  items: Array<{ companyId: string; industry: string }>
}): Promise<ActionResult<{ updated: number }>> {
  return runTenantAction({ schema: setIndustriesSchema, raw, permission: "records.cleanup" }, async (input, ctx) => {
    const byId = new Map(input.items.map((item) => [item.companyId, item.industry]))
    let updated = 0
    try {
      updated = await ctx.db(async (tx) => {
        let count = 0
        for (const [id, industry] of byId) {
          const rows = await tx
            .update(companies)
            .set({ industry })
            .where(and(eq(companies.id, id), noIndustry))
            .returning({ id: companies.id })
          count += rows.length
        }
        return count
      })
    } catch (err) {
      if (err instanceof ActionError) throw err
      if (err instanceof Error && "digest" in err) throw err
      console.warn("[industry-suggest] failed", { code: dbErrorCode(err) })
      throw new ActionError("Couldn't save industries. Try again.")
    }
    revalidatePath("/companies")
    return { updated }
  })
}
