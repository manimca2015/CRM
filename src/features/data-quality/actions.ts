"use server"

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lte, ne, notExists, notInArray, or, sql, type SQL } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { activities, attachments, companies, contacts, contactTags, deals, duplicateDismissals, tags } from "@/db/schema"
import { logSystemActivity } from "@/features/activities/log"
import { TAG_LIMITS, type Tag } from "@/features/tags/tags"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { oneLine, runAiCall } from "@/lib/ai-call"
import { can } from "@/lib/permissions"
import { guardDb } from "./db-guard"
import {
  collapsePairs,
  DUPLICATE_LIMITS,
  orderPair,
  pairKey,
  type DupContact,
  type DuplicateSkips,
  type DuplicatePair,
  type DuplicateReason,
} from "./duplicates"
import { checkMergePair, fieldsTakenFromOther, mergedValues, type MergeContact } from "./merge"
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

    const loaded: { inputs: Array<{ id: string; input: TagInput | null }>; allTags: Tag[]; onContact: Map<string, Tag[]> } = await guardDb("tag-suggest", "Couldn't get suggestions. Try again.", () =>
      ctx.db(async (tx) => {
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
      }),
    )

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

/** Up to 20 visible contacts with no tags, newest first. */
export async function listUntaggedContacts(): Promise<
  ActionResult<Array<{ id: string; name: string; companyName: string | null }>>
> {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "records.cleanup" },
    async (_input, ctx) => {
      const rows = await guardDb("untagged", "Couldn't load contacts. Try again.", () =>
        ctx.db((tx) =>
          tx
            .select({
              id: contacts.id,
              firstName: contacts.firstName,
              lastName: contacts.lastName,
              companyName: companies.name,
            })
            .from(contacts)
            .leftJoin(companies, eq(companies.id, contacts.companyId))
            .where(
              notExists(
                tx.select({ one: sql`1` }).from(contactTags).where(eq(contactTags.contactId, contacts.id)),
              ),
            )
            .orderBy(desc(contacts.createdAt), desc(contacts.id))
            .limit(TAG_SUGGEST_LIMITS.contactsPerCall),
        ),
      )
      return rows.map((row) => ({
        id: row.id,
        name: `${row.firstName} ${row.lastName}`.trim(),
        companyName: row.companyName,
      }))
    },
  )
}

const noIndustry = or(isNull(companies.industry), sql`btrim(${companies.industry}) = ''`)

/** Up to 20 companies with no industry, oldest first. */
export async function listCompaniesWithoutIndustry(): Promise<
  ActionResult<Array<{ id: string; name: string; domain: string | null }>>
> {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "records.cleanup" },
    async (_input, ctx) => {
      return await guardDb("industry-suggest", "Couldn't get suggestions. Try again.", () =>
        ctx.db((tx) =>
          tx
            .select({ id: companies.id, name: companies.name, domain: companies.domain })
            .from(companies)
            .where(noIndustry)
            .orderBy(asc(companies.createdAt), asc(companies.id))
            .limit(INDUSTRY_LIMITS.companiesPerCall),
        ),
      )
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

    const loaded: { rows: Array<{ id: string; name: string; domain: string | null }>; known: string[] } = await guardDb("industry-suggest", "Couldn't get suggestions. Try again.", () =>
      ctx.db(async (tx) => {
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
      }),
    )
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
    const updated = await guardDb("industry-suggest", "Couldn't save industries. Try again.", () =>
      ctx.db(async (tx) => {
        let count = 0
        for (const [id, raw] of byId) {
          const industry = oneLine(raw.trim())
          if (industry === "") continue
          const rows = await tx
            .update(companies)
            .set({ industry, updatedAt: new Date() })
            .where(and(eq(companies.id, id), noIndustry))
            .returning({ id: companies.id })
          count += rows.length
        }
        return count
      }),
    )
    revalidatePath("/companies", "layout")
    return { updated }
  })
}

export type DuplicatePairWithContacts = DuplicatePair & { contacts: [DupContact, DupContact] }

// Pair columns are compared as uuid (c1.id < c2.id); Postgres uuid order and
// the string order of lowercase canonical uuids (orderPair) agree.
// Under RLS the planner may not push non-leakproof expressions (lower(),
// regexp_replace, %) into index scans, so the migration 0006/0007 indexes are
// not relied on. Cost is bounded instead: a key shared by more than
// DUPLICATE_LIMITS.maxGroup contacts, or a company with more than
// maxCompanyForName contacts, is skipped (and counted) rather than self-joined.
const phoneKey = (alias: string) =>
  sql.raw(`right(regexp_replace(coalesce(${alias}.phone, ''), '\\D', '', 'g'), 10)`)
const fullName = (alias: string) => sql.raw(`lower(${alias}.first_name || ' ' || ${alias}.last_name)`)
const hasEmail = sql`btrim(coalesce(c.email, '')) <> ''`
const hasPhoneKey = sql`length(${phoneKey("c")}) >= 7 and c.phone !~* '[a-z]'`

function duplicateQueries(tenantId: string): Array<{ reason: DuplicateReason; query: SQL }> {
  const { perSignal: limit, maxGroup, maxCompanyForName } = DUPLICATE_LIMITS
  const notDismissed = sql`not exists (
    select 1 from duplicate_dismissals d
    where d.tenant_id = ${tenantId} and d.contact_a = c1.id and d.contact_b = c2.id
  )`
  const newerFirst = sql`order by greatest(c1.created_at, c2.created_at) desc, c1.id, c2.id`
  // Self-join only inside groups of 2..maxGroup contacts sharing a key.
  const byKey = (key: SQL, filter: SQL) => sql`
    with keys as (
      select ${key} as k from contacts c
      where c.tenant_id = ${tenantId} and ${filter}
      group by 1
      having count(*) between 2 and ${maxGroup}
    ), m as (
      select c.id, c.created_at, ${key} as k from contacts c
      where c.tenant_id = ${tenantId} and ${filter} and ${key} in (select k from keys)
    )
    select c1.id as a, c2.id as b
    from m c1
    join m c2 on c2.k = c1.k and c1.id < c2.id
    where ${notDismissed}
    ${newerFirst}
    limit ${limit}
  `
  return [
    { reason: "email", query: byKey(sql`lower(c.email)`, hasEmail) },
    { reason: "phone", query: byKey(phoneKey("c"), hasPhoneKey) },
    {
      reason: "name",
      // `%` (pg_trgm.similarity_threshold) is a cheap prefilter before the
      // stricter similarity() check.
      query: sql`
        with small as (
          select c.company_id from contacts c
          where c.tenant_id = ${tenantId} and c.company_id is not null
          group by c.company_id
          having count(*) <= ${maxCompanyForName}
        ), m as (
          select c.id, c.created_at, c.company_id, ${fullName("c")} as n from contacts c
          where c.tenant_id = ${tenantId} and c.company_id in (select company_id from small)
        )
        select c1.id as a, c2.id as b
        from m c1
        join m c2
          on c2.company_id = c1.company_id
          and c1.id < c2.id
          and c2.n % c1.n
        where similarity(c1.n, c2.n) >= 0.8
          and ${notDismissed}
        ${newerFirst}
        limit ${limit}
      `,
    },
  ]
}

function skippedQuery(tenantId: string): SQL {
  const { maxGroup, maxCompanyForName } = DUPLICATE_LIMITS
  return sql`
    select
      (select count(*) from (
        select 1 from contacts c where c.tenant_id = ${tenantId} and ${hasEmail}
        group by lower(c.email) having count(*) > ${maxGroup}
      ) e)
      + (select count(*) from (
        select 1 from contacts c where c.tenant_id = ${tenantId} and ${hasPhoneKey}
        group by ${phoneKey("c")} having count(*) > ${maxGroup}
      ) p) as shared_values,
      (select count(*) from (
        select 1 from contacts c where c.tenant_id = ${tenantId} and c.company_id is not null
        group by c.company_id having count(*) > ${maxCompanyForName}
      ) co) as large_companies
  `
}

/**
 * Pairs of contacts that look like the same person: same email, same phone
 * (last 10 digits), or a near-identical name at the same company. One row per
 * pair with its strongest reason, newer contacts first within a reason, at
 * most 100; dismissed pairs left out. Emails/phones shared by too many
 * contacts and very large companies are skipped and counted in `skipped`.
 * Runs under RLS, so only contacts the member can see are compared.
 */
export async function findContactDuplicates(): Promise<
  ActionResult<{ pairs: DuplicatePairWithContacts[]; skipped: DuplicateSkips }>
> {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "records.cleanup" },
    async (_input, ctx) => {
      return await guardDb("duplicates", "Couldn't check for duplicates.", () =>
        ctx.db(async (tx) => {
          await tx.execute(sql`set local statement_timeout = '15s'`)

          const skipResult = await tx.execute(skippedQuery(ctx.tenant.id))
          const skipRow = skipResult.rows[0] as { shared_values: unknown; large_companies: unknown } | undefined
          const skipped: DuplicateSkips = {
            sharedValues: Number(skipRow?.shared_values ?? 0),
            largeCompanies: Number(skipRow?.large_companies ?? 0),
          }

          const candidates: DuplicatePair[] = []
          for (const { reason, query } of duplicateQueries(ctx.tenant.id)) {
            const result = await tx.execute(query)
            for (const row of result.rows as Array<{ a: string; b: string }>) {
              candidates.push({ a: String(row.a).toLowerCase(), b: String(row.b).toLowerCase(), reason })
            }
          }
          if (candidates.length === 0) return { pairs: [], skipped }

          const candidateIds = [...new Set(candidates.map((pair) => orderPair(pair.a, pair.b)[0]))]
          const dismissedRows = await tx
            .select({ a: duplicateDismissals.contactA, b: duplicateDismissals.contactB })
            .from(duplicateDismissals)
            .where(sql`${duplicateDismissals.contactA} = any(${sql.param(candidateIds)}::uuid[])`)
          const dismissed = new Set(dismissedRows.map((row) => pairKey(row.a.toLowerCase(), row.b.toLowerCase())))
          const pairs = collapsePairs(candidates, dismissed)
          if (pairs.length === 0) return { pairs: [], skipped }

          const ids = [...new Set(pairs.flatMap((pair) => [pair.a, pair.b]))]
          const rows = await tx
            .select({
              id: contacts.id,
              firstName: contacts.firstName,
              lastName: contacts.lastName,
              email: contacts.email,
              phone: contacts.phone,
              companyName: companies.name,
              createdAt: contacts.createdAt,
            })
            .from(contacts)
            .leftJoin(companies, eq(companies.id, contacts.companyId))
            .where(inArray(contacts.id, ids))
          const byId = new Map<string, DupContact>(
            rows.map((row) => [
              row.id.toLowerCase(),
              {
                id: row.id,
                name: `${row.firstName} ${row.lastName}`.trim(),
                email: row.email,
                phone: row.phone,
                companyName: row.companyName,
                createdAt: row.createdAt.toISOString(),
              },
            ]),
          )
          const withContacts: DuplicatePairWithContacts[] = []
          for (const pair of pairs) {
            const a = byId.get(pair.a)
            const b = byId.get(pair.b)
            if (a && b) withContacts.push({ ...pair, contacts: [a, b] })
          }
          return { pairs: withContacts, skipped }
        }),
      )
    },
  )
}

const dismissSchema = z.object({ a: z.uuid(), b: z.uuid() })

/** Marks two contacts "Not a duplicate" so the finder stops showing the pair. */
export async function dismissDuplicate(raw: { a: string; b: string }): Promise<ActionResult> {
  return runTenantAction({ schema: dismissSchema, raw, permission: "records.merge" }, async (input, ctx) => {
    const [a, b] = orderPair(input.a.toLowerCase(), input.b.toLowerCase())
    if (a === b) throw new ActionError("Pick two different contacts.")
    await guardDb("duplicates", "Couldn't save that. Try again.", () =>
      ctx.db((tx) =>
        tx
          .insert(duplicateDismissals)
          .values({ tenantId: ctx.tenant.id, contactA: a, contactB: b, dismissedBy: ctx.user.id })
          .onConflictDoNothing(),
      ),
    )
  })
}

const mergePairSchema = z.object({ keptId: z.uuid(), otherId: z.uuid() })

const mergeContactColumns = {
  id: contacts.id,
  firstName: contacts.firstName,
  lastName: contacts.lastName,
  email: contacts.email,
  phone: contacts.phone,
  companyId: contacts.companyId,
  ownerId: contacts.ownerId,
  customFields: contacts.customFields,
  createdAt: contacts.createdAt,
}

function pairFrom(found: MergeContact[], keptId: string, otherId: string): { kept: MergeContact; other: MergeContact } {
  const problem = checkMergePair(keptId, otherId, found)
  if (problem) throw new ActionError(problem)
  const byId = new Map(found.map((row) => [row.id.toLowerCase(), row]))
  return { kept: byId.get(keptId.toLowerCase())!, other: byId.get(otherId.toLowerCase())! }
}

export type MergeCounts = { activities: number; deals: number; attachments: number; tags: number }

/** Both contacts and what would move from `otherId` to `keptId`. Changes nothing. */
export async function mergePreview(raw: {
  keptId: string
  otherId: string
}): Promise<ActionResult<{ kept: MergeContact; other: MergeContact; counts: MergeCounts }>> {
  return runTenantAction({ schema: mergePairSchema, raw, permission: "records.merge" }, async (input, ctx) => {
    return await guardDb("merge", "Couldn't merge these contacts.", () =>
      ctx.db(async (tx) => {
        const found = await tx
          .select(mergeContactColumns)
          .from(contacts)
          .where(inArray(contacts.id, [input.keptId, input.otherId]))
        const { kept, other } = pairFrom(found, input.keptId, input.otherId)

        const [activityCount] = await tx
          .select({ n: count() })
          .from(activities)
          .where(eq(activities.contactId, other.id))
        const [dealCount] = await tx.select({ n: count() }).from(deals).where(eq(deals.contactId, other.id))
        const [attachmentCount] = await tx
          .select({ n: count() })
          .from(attachments)
          .where(eq(attachments.contactId, other.id))
        const keptTags = tx
          .select({ tagId: contactTags.tagId })
          .from(contactTags)
          .where(eq(contactTags.contactId, kept.id))
        const [tagCount] = await tx
          .select({ n: count() })
          .from(contactTags)
          .where(and(eq(contactTags.contactId, other.id), notInArray(contactTags.tagId, keptTags)))

        return {
          kept,
          other,
          counts: {
            activities: activityCount?.n ?? 0,
            deals: dealCount?.n ?? 0,
            attachments: attachmentCount?.n ?? 0,
            tags: tagCount?.n ?? 0,
          },
        }
      }),
    )
  })
}

const mergeContactsSchema = mergePairSchema.extend({
  choices: z.record(z.string().max(200), z.enum(["kept", "other"])),
})

/**
 * Merges `otherId` into `keptId` in one transaction: the kept contact takes the
 * chosen values, everything linked to the other moves over, the other is
 * deleted, and the kept contact's timeline records the merge. Irreversible.
 */
export async function mergeContacts(raw: {
  keptId: string
  otherId: string
  choices: Record<string, "kept" | "other">
}): Promise<ActionResult<{ keptId: string }>> {
  return runTenantAction({ schema: mergeContactsSchema, raw, permission: "records.merge" }, async (input, ctx) => {
    const keptId = await guardDb("merge", "Couldn't merge these contacts.", () =>
      ctx.db(async (tx) => {
        // Lock both rows (in id order, so two merges can't deadlock) and re-check:
        // either may have been merged or deleted while the dialog was open.
        const found = await tx
          .select(mergeContactColumns)
          .from(contacts)
          .where(inArray(contacts.id, [input.keptId, input.otherId]))
          .orderBy(asc(contacts.id))
          .for("update")
        const { kept, other } = pairFrom(found, input.keptId, input.otherId)

        // Only fields of these two contacts count; unknown choice keys are ignored.
        const values = mergedValues(kept, other, input.choices)
        const fields = fieldsTakenFromOther(kept, other, input.choices)

        await tx
          .update(contacts)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(contacts.id, kept.id))

        // Everything linked to the other contact must move BEFORE it is deleted:
        // attachments.contact_id cascades (the files' rows would be destroyed) and
        // activities/deals.contact_id are SET NULL (they'd be orphaned, not moved).
        await tx.update(attachments).set({ contactId: kept.id }).where(eq(attachments.contactId, other.id))
        await tx.update(activities).set({ contactId: kept.id }).where(eq(activities.contactId, other.id))
        await tx.update(deals).set({ contactId: kept.id }).where(eq(deals.contactId, other.id))

        // Union of tags: copy the other's tags onto the kept contact; ones it
        // already has hit the (contact_id, tag_id) key and are skipped. The
        // other's own contact_tags rows go with it in the cascade below.
        await tx.execute(sql`
          insert into contact_tags (tenant_id, contact_id, tag_id, created_by, created_at)
          select tenant_id, ${kept.id}::uuid, tag_id, created_by, created_at
          from contact_tags
          where contact_id = ${other.id}
          on conflict do nothing
        `)

        // Cascades the other's contact_tags and duplicate_dismissals rows.
        const deleted = await tx.delete(contacts).where(eq(contacts.id, other.id)).returning({ id: contacts.id })
        if (deleted.length !== 1) throw new ActionError("One of these contacts no longer exists. Refresh and try again.")

        const mergedName = `${other.firstName} ${other.lastName}`.trim()
        await logSystemActivity(tx, ctx, {
          contactId: kept.id,
          content: `Merged ${mergedName} into this contact`,
          metadata: { mergedContactId: other.id, mergedName, fields },
        })
        return kept.id
      }),
    )

    revalidatePath("/contacts", "layout")
    revalidatePath("/data-quality")
    return { keptId }
  })
}
