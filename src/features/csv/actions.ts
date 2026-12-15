"use server"

import { and, eq, inArray, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { companies, contacts } from "@/db/schema"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { tenantContactCount } from "@/features/shared/usage"
import { getPlan, withinLimit } from "@/lib/plans"
import { isAiAvailable } from "@/lib/ai"
import { claudeMappingCaller, suggestMapping, type SuggestedMapping } from "./ai-mapping"
import {
  MAX_CELL_LENGTH,
  MAX_IMPORT_ROWS,
  importTargets,
  mappingProblems,
  validateImportRows,
  type RowError,
} from "./csv"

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
})

const suggestSchema = z.object({
  headers: z.array(z.string().max(200)).max(200),
  /** A few sample rows; the server trims them again before anything leaves. */
  rows: z.array(z.array(z.string().max(100)).max(200)).max(5),
  /** The rule-based mapping, one entry per header (same shape as importSchema.columns). */
  ruleColumns: z.array(z.string().max(120).nullable()).max(200),
})

export type ImportResult = {
  imported: number
  skipped: number
  companiesCreated: number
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

      const { valid, errors } = validateImportRows({
        columns: input.columns,
        rows: input.rows,
        lines: input.lines,
        defs,
      })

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

        for (const part of chunk(fresh, INSERT_CHUNK)) {
          await tx.insert(contacts).values(
            part.map((record) => ({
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
        }

        return { imported: fresh.length, companiesCreated }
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
