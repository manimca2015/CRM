"use server"

import { randomUUID } from "node:crypto"
import { and, eq, inArray, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { companies, contactTags, contacts, tags } from "@/db/schema"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { tenantContactCount } from "@/features/shared/usage"
import { getPlan, withinLimit } from "@/lib/plans"
import { TAG_LIMITS } from "@/features/tags/tags"
import { importCountry, isAiAvailable } from "@/lib/ai"
import { claudeMappingCaller, suggestMapping, type SuggestedMapping } from "./ai-mapping"
import {
  FIELD_LIMITS,
  MAX_CELL_LENGTH,
  MAX_IMPORT_ROWS,
  applySkips,
  importTargets,
  mappingProblems,
  phoneMatchKey,
  validateImportRows,
  type DuplicateFlag,
  type RowError,
} from "./csv"
import { dbErrorCode } from "./db-error"

const INSERT_CHUNK = 500
const LOOKUP_CHUNK = 1000
/** Row errors returned to the browser; the counts always cover every row. */
const MAX_REPORTED_ERRORS = 200

const importSchema = z.object({
  /** Target field for each column of `rows` (null = ignore the column). */
  columns: z.array(z.string().max(120).nullable()).min(1).max(200),
  rows: z
    .array(z.array(z.string().max(MAX_CELL_LENGTH, "A cell is too long to import.")).max(200))
    .min(1, "That file has no rows to import.")
    .max(MAX_IMPORT_ROWS, "Import up to 10,000 rows at a time."),
  /** Line of each row in the original file, for error messages. */
  lines: z.array(z.number().int().min(1).max(10_000_000)).max(MAX_IMPORT_ROWS).optional(),
  /** Match the Company column to companies by name and create the missing ones. */
  matchCompanies: z.boolean().default(false),
  /** Lines the user chose to skip as possible duplicates. */
  skipLines: z.array(z.number().int().min(1)).max(MAX_IMPORT_ROWS).default([]),
})

const suggestSchema = z.object({
  headers: z.array(z.string().max(200)).max(200),
  /** A few sample rows; the server trims them again before anything leaves. */
  rows: z.array(z.array(z.string().max(100)).max(200)).max(5),
  /** The rule-based mapping, one entry per header (same shape as importSchema.columns). */
  ruleColumns: z.array(z.string().max(120).nullable()).max(200),
})

const duplicatesSchema = z.object({
  /** Cleaned, valid rows from the import preview. */
  rows: z
    .array(
      z.object({
        line: z.number().int().min(1).max(10_000_000),
        firstName: z.string().max(FIELD_LIMITS.firstName),
        lastName: z.string().max(FIELD_LIMITS.lastName),
        phone: z.string().max(FIELD_LIMITS.phone).nullable(),
        company: z.string().max(FIELD_LIMITS.company).nullable(),
      })
    )
    .max(MAX_IMPORT_ROWS, "Import up to 10,000 rows at a time."),
})

type DuplicateMatchRow = {
  line: number
  phone_first: string | null
  phone_last: string | null
  phone_company: string | null
  name_first: string | null
  name_last: string | null
  name_company: string | null
}

export type ImportResult = {
  imported: number
  skipped: number
  companiesCreated: number
  tagsCreated: number
  errors: RowError[]
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

/**
 * Imports contacts from parsed CSV rows. The browser's preview is advisory:
 * every row is validated again here, and all writes happen in one transaction,
 * so an import either lands completely (minus the reported rows) or not at all.
 */
export async function importContacts(raw: unknown): Promise<ActionResult<ImportResult>> {
  return runTenantAction(
    { schema: importSchema, raw, permission: "records.import" },
    async (input, ctx) => {
      const defs = ctx.tenant.settings.customFields?.contact ?? []
      const problem = mappingProblems(input.columns, importTargets(defs))
      if (problem) throw new ActionError(problem)
      if (input.lines && input.lines.length !== input.rows.length) {
        throw new ActionError("The import data is inconsistent. Reload the page and try again.")
      }

      const { valid: validRows, errors } = validateImportRows({
        columns: input.columns,
        rows: input.rows,
        lines: input.lines,
        defs,
        defaultCountry: importCountry(ctx.tenant.settings),
      })
      const { kept: valid, skipped: skippedDuplicates } = applySkips(validRows, input.skipLines)
      errors.push(...skippedDuplicates)

      const result = await ctx.db(async (tx) => {
        const inTenant = eq(contacts.tenantId, ctx.tenant.id)
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`contacts:${ctx.tenant.id}`}))`)

        // Rows whose email already belongs to a contact are skipped, not duplicated.
        const emails = [...new Set(valid.flatMap((record) => (record.email ? [record.email] : [])))]
        const existingEmails = new Set<string>()
        for (const part of chunk(emails, LOOKUP_CHUNK)) {
          const found = await tx
            .select({ email: sql<string>`lower(${contacts.email})` })
            .from(contacts)
            .where(and(inTenant, inArray(sql`lower(${contacts.email})`, part)))
          for (const row of found) existingEmails.add(row.email)
        }
        const fresh = valid.filter((record) => {
          if (!record.email || !existingEmails.has(record.email)) return true
          errors.push({ line: record.line, message: `A contact with the email ${record.email} already exists.` })
          return false
        })

        // The plan limit applies to the file as a whole: nothing is imported
        // if the rows that would be added do not all fit.
        const current = await tenantContactCount(tx)
        if (!withinLimit(ctx.tenant.subscription, "contacts", current, fresh.length)) {
          const plan = getPlan(ctx.tenant.subscription)
          const room = Math.max(0, (plan.limits.contacts ?? 0) - current)
          throw new ActionError(
            `This file would add ${fresh.length.toLocaleString("en-US")} contacts, but the ${plan.name} plan has room for ${room.toLocaleString("en-US")} more (${current.toLocaleString("en-US")} of ${(plan.limits.contacts ?? 0).toLocaleString("en-US")} used). Nothing was imported. Import a smaller file or upgrade in Settings → Billing.`
          )
        }

        const companyIds = new Map<string, string>()
        let companiesCreated = 0
        if (input.matchCompanies) {
          const names = new Map<string, string>()
          for (const record of fresh) {
            if (record.company && !names.has(record.company.toLowerCase())) {
              names.set(record.company.toLowerCase(), record.company)
            }
          }
          for (const part of chunk([...names.keys()], LOOKUP_CHUNK)) {
            const found = await tx
              .select({ id: companies.id, name: sql<string>`lower(${companies.name})` })
              .from(companies)
              .where(
                and(eq(companies.tenantId, ctx.tenant.id), inArray(sql`lower(${companies.name})`, part))
              )
              .orderBy(companies.createdAt)
            // Several companies can share a name; the oldest one wins.
            for (const row of found) if (!companyIds.has(row.name)) companyIds.set(row.name, row.id)
          }
          const missing = [...names].filter(([key]) => !companyIds.has(key))
          for (const part of chunk(missing, INSERT_CHUNK)) {
            const created = await tx
              .insert(companies)
              .values(part.map(([, name]) => ({ tenantId: ctx.tenant.id, name })))
              .returning({ id: companies.id, name: companies.name })
            for (const row of created) companyIds.set(row.name.toLowerCase(), row.id)
            companiesCreated += created.length
          }
        }

        // Tags: reuse existing ones by name (any case), create the rest. Like the
        // plan limit, the tag limit applies to the whole file.
        const tagIds = new Map<string, string>()
        let tagsCreated = 0
        const tagNames = new Map<string, string>()
        for (const record of fresh) {
          for (const name of record.tags) {
            if (!tagNames.has(name.toLowerCase())) tagNames.set(name.toLowerCase(), name)
          }
        }
        if (tagNames.size > 0) {
          const existing = await tx
            .select({ id: tags.id, name: sql<string>`lower(${tags.name})` })
            .from(tags)
            .where(eq(tags.tenantId, ctx.tenant.id))
          for (const row of existing) tagIds.set(row.name, row.id)
          const missing = [...tagNames].filter(([key]) => !tagIds.has(key))
          if (existing.length + missing.length > TAG_LIMITS.perTenant) {
            throw new ActionError(
              `This file would add ${missing.length} new tags, but a workspace can have at most ${TAG_LIMITS.perTenant} (${existing.length} used). Nothing was imported. Remove unused tags in Settings → Tags or use fewer tag names.`
            )
          }
          if (missing.length > 0) {
            // The advisory lock above serialises imports; a tag created at the
            // same moment from a contact page is reused via the re-read below.
            await tx
              .insert(tags)
              .values(missing.map(([, name]) => ({ tenantId: ctx.tenant.id, name })))
              .onConflictDoNothing()
            const all = await tx
              .select({ id: tags.id, name: sql<string>`lower(${tags.name})` })
              .from(tags)
              .where(and(eq(tags.tenantId, ctx.tenant.id), inArray(sql`lower(${tags.name})`, missing.map(([key]) => key))))
            for (const row of all) tagIds.set(row.name, row.id)
            tagsCreated = missing.length
          }
        }

        for (const part of chunk(fresh, INSERT_CHUNK)) {
          // Ids are made here so each row's tags can be linked without
          // relying on the order of RETURNING.
          const ids = part.map(() => randomUUID())
          await tx.insert(contacts).values(
            part.map((record, i) => ({
              id: ids[i],
              tenantId: ctx.tenant.id,
              ownerId: ctx.user.id,
              firstName: record.firstName,
              lastName: record.lastName,
              email: record.email,
              phone: record.phone,
              companyId: record.company ? (companyIds.get(record.company.toLowerCase()) ?? null) : null,
              customFields: record.customFields,
            }))
          )
          const links = part.flatMap((record, i) =>
            record.tags.flatMap((name) => {
              const tagId = tagIds.get(name.toLowerCase())
              return tagId ? [{ tenantId: ctx.tenant.id, contactId: ids[i], tagId, createdBy: ctx.user.id }] : []
            })
          )
          for (const linkPart of chunk(links, INSERT_CHUNK)) {
            await tx.insert(contactTags).values(linkPart).onConflictDoNothing()
          }
        }

        return { imported: fresh.length, companiesCreated, tagsCreated }
      })

      errors.sort((a, b) => a.line - b.line)
      revalidatePath("/contacts")
      revalidatePath("/companies")
      return {
        ...result,
        skipped: errors.length,
        errors: errors.slice(0, MAX_REPORTED_ERRORS),
      }
    }
  )
}

function contactLabel(first: string, last: string, company: string | null): string {
  const name = `${first} ${last}`.trim()
  return company ? `${name} (${company})` : name
}

/**
 * Flags import rows that look like contacts already in the workspace: same
 * phone (last 10 digits), or a near-identical name at the same company. One
 * flag per line, a phone match beating a name match, labelled with the
 * earliest-created matching contact. Duplicates within the file itself are
 * found in the browser (`flagFileDuplicates`).
 */
export async function findImportDuplicatesAction(raw: unknown): Promise<ActionResult<DuplicateFlag[]>> {
  return runTenantAction(
    { schema: duplicatesSchema, raw, permission: "records.import" },
    async (input, ctx) => {
      if (input.rows.length === 0) return []
      const flags: DuplicateFlag[] = []
      const flagged = new Set<number>()

      await ctx.db(async (tx) => {
        for (const part of chunk(input.rows, LOOKUP_CHUNK)) {
          const lines = part.map((row) => row.line)
          const phoneKeys = part.map((row) => phoneMatchKey(row.phone))
          const names = part.map((row) => `${row.firstName} ${row.lastName}`.trim())
          const companyNames = part.map((row) => row.company?.trim() || null)

          // RLS scope is deliberate: this runs as the user, so a rep with "own"
          // visibility is only warned about contacts they can see. Naming
          // contacts they cannot open would leak data.
          // Every user value is a bound parameter (arrays bound whole via
          // sql.param). The phone expression must stay identical to
          // contacts_tenant_phone_key_idx (migration 0006) for the index to be
          // used; `%` lets contacts_full_name_trgm_idx narrow candidates before
          // the stricter similarity() check.
          const result = await tx.execute(sql`
            select r.line,
              p.first_name as phone_first, p.last_name as phone_last, p.company as phone_company,
              n.first_name as name_first, n.last_name as name_last, n.company as name_company
            from unnest(
              ${sql.param(lines)}::int[],
              ${sql.param(phoneKeys)}::text[],
              ${sql.param(names)}::text[],
              ${sql.param(companyNames)}::text[]
            ) as r(line, phone_key, full_name, company)
            left join lateral (
              select c.first_name, c.last_name, co.name as company
              from contacts c
              left join companies co on co.id = c.company_id
              where r.phone_key is not null
                and c.tenant_id = ${ctx.tenant.id}
                and right(regexp_replace(coalesce(c.phone, ''), '\\D', '', 'g'), 10) = r.phone_key
              order by c.created_at, c.id
              limit 1
            ) p on true
            left join lateral (
              select c.first_name, c.last_name, co.name as company
              from contacts c
              join companies co on co.id = c.company_id
              where r.company is not null
                and r.full_name <> ''
                and c.tenant_id = ${ctx.tenant.id}
                and co.tenant_id = ${ctx.tenant.id}
                and lower(co.name) = lower(r.company)
                and lower(c.first_name || ' ' || c.last_name) % lower(r.full_name)
                and similarity(lower(c.first_name || ' ' || c.last_name), lower(r.full_name)) >= 0.8
              order by c.created_at, c.id
              limit 1
            ) n on true
            where p.first_name is not null or n.first_name is not null
          `)

          for (const row of result.rows as DuplicateMatchRow[]) {
            const line = Number(row.line)
            if (flagged.has(line)) continue
            flagged.add(line)
            if (row.phone_first !== null) {
              flags.push({
                line,
                reason: "phone",
                match: contactLabel(row.phone_first, row.phone_last ?? "", row.phone_company),
              })
            } else if (row.name_first !== null) {
              flags.push({
                line,
                reason: "name",
                match: contactLabel(row.name_first, row.name_last ?? "", row.name_company),
              })
            }
          }
        }
      }).catch((err: unknown) => {
        // Drizzle's error message embeds the query parameters, which are CSV
        // contents. Log the SQLSTATE only and never the error itself.
        console.warn("[import-duplicates] failed", { code: dbErrorCode(err) })
        throw new ActionError("Couldn't check for duplicates.")
      })

      flags.sort((a, b) => a.line - b.line)
      return flags
    }
  )
}

/**
 * Suggests targets for the columns the rule-based mapping left unmapped.
 * Targets come from the tenant's settings, never from the browser, and every
 * AI failure returns the rule mapping unchanged.
 */
export async function suggestColumnMappingAction(raw: unknown): Promise<ActionResult<SuggestedMapping>> {
  return runTenantAction(
    { schema: suggestSchema, raw, permission: "records.import" },
    async (input, ctx) => {
      if (!isAiAvailable(ctx.tenant.settings)) {
        throw new ActionError("AI assist is off for this workspace.")
      }
      if (input.ruleColumns.length !== input.headers.length) {
        throw new ActionError("The import data is inconsistent. Reload the page and try again.")
      }
      const targets = importTargets(ctx.tenant.settings.customFields?.contact ?? [])
      return suggestMapping(
        { headers: input.headers, rows: input.rows, ruleColumns: input.ruleColumns, targets },
        claudeMappingCaller
      )
    }
  )
}
