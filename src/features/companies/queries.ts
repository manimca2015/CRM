import "server-only"

import { and, count, desc, eq, sql, type SQL } from "drizzle-orm"
import { companies, contacts, users } from "@/db/schema"
import { cursorTimestamp } from "@/features/contacts/queries"
import {
  clampPageSize,
  decodeCursor,
  encodeCursor,
  firstParam,
  isUuid,
  type SearchParams,
} from "@/features/contacts/search"
import { buildPrefixTsquery } from "@/features/search/tsquery"
import type { TenantContext } from "@/lib/context"

export type CompanyRow = {
  id: string
  name: string
  domain: string | null
  industry: string | null
  customFields: Record<string, unknown>
  createdAt: Date
  cursorTs: string
  /** Contacts at this company that the current member can see. */
  contactCount: number
}

const companyColumns = {
  id: companies.id,
  name: companies.name,
  domain: companies.domain,
  industry: companies.industry,
  customFields: companies.customFields,
  createdAt: companies.createdAt,
  cursorTs: cursorTimestamp(companies.createdAt),
  // Runs under RLS, so a rep's count only includes their own contacts.
  // Table names are spelled out: Drizzle drops the qualifier from columns in
  // a single-table select, which would make this subquery compare contacts to itself.
  contactCount: sql<number>`(
    select count(*)::int from contacts c
    where c.company_id = companies.id and c.tenant_id = companies.tenant_id
  )`,
}

function companyConditions(ctx: TenantContext, q: string): SQL[] {
  const conditions: SQL[] = [eq(companies.tenantId, ctx.tenant.id)]
  if (q) {
    const tsquery = buildPrefixTsquery(q)
    conditions.push(
      tsquery ? sql`${companies.search} @@ to_tsquery('simple', ${tsquery})` : sql`false`
    )
  }
  return conditions
}

export type CompanyList = {
  rows: CompanyRow[]
  total: number
  nextCursor: string | null
  q: string
  pageSize: number
  paged: boolean
}

export async function listCompanies(ctx: TenantContext, params: SearchParams): Promise<CompanyList> {
  const q = (firstParam(params.q) ?? "").trim().slice(0, 100)
  const cursor = decodeCursor(firstParam(params.cursor))
  const pageSize = clampPageSize(firstParam(params.per))

  const conditions = companyConditions(ctx, q)
  const pageConditions = cursor
    ? [
        ...conditions,
        sql`(${companies.createdAt}, ${companies.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`,
      ]
    : conditions

  const [page, [{ total }]] = await Promise.all([
    ctx.db((tx) =>
      tx
        .select(companyColumns)
        .from(companies)
        .where(and(...pageConditions))
        .orderBy(desc(companies.createdAt), desc(companies.id))
        .limit(pageSize + 1)
    ),
    ctx.db((tx) =>
      tx
        .select({ total: count() })
        .from(companies)
        .where(and(...conditions))
    ),
  ])

  const rows = page.slice(0, pageSize)
  const last = rows.at(-1)
  return {
    rows,
    total,
    nextCursor: page.length > pageSize && last ? encodeCursor({ ts: last.cursorTs, id: last.id }) : null,
    q,
    pageSize,
    paged: cursor !== null,
  }
}

export async function getCompany(ctx: TenantContext, id: string): Promise<CompanyRow | null> {
  if (!isUuid(id)) return null
  const [row] = await ctx.db((tx) =>
    tx
      .select(companyColumns)
      .from(companies)
      .where(and(eq(companies.id, id), eq(companies.tenantId, ctx.tenant.id)))
      .limit(1)
  )
  return row ?? null
}

export type CompanyContact = {
  id: string
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  ownerName: string | null
}

/** Contacts at a company that the current member can see (capped). */
export async function listCompanyContacts(
  ctx: TenantContext,
  companyId: string
): Promise<CompanyContact[]> {
  return ctx.db((tx) =>
    tx
      .select({
        id: contacts.id,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        email: contacts.email,
        phone: contacts.phone,
        ownerName: sql<string | null>`coalesce(nullif(${users.name}, ''), ${users.email})`,
      })
      .from(contacts)
      .leftJoin(users, eq(users.id, contacts.ownerId))
      .where(and(eq(contacts.tenantId, ctx.tenant.id), eq(contacts.companyId, companyId)))
      .orderBy(desc(contacts.createdAt), desc(contacts.id))
      .limit(50)
  )
}
