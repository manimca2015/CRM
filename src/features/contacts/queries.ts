import "server-only"

import { and, count, desc, eq, sql, type SQL } from "drizzle-orm"
import { companies, contactTags, contacts, deals, pipelineStages, users } from "@/db/schema"
import { buildPrefixTsquery } from "@/features/search/tsquery"
import type { TenantContext } from "@/lib/context"
import {
  clampPageSize,
  decodeCursor,
  encodeCursor,
  firstParam,
  isUuid,
  parseTagParam,
  type Cursor,
  type SearchParams,
} from "./search"

// Reads for the contacts list, detail page and CSV export. Everything runs in
// `ctx.db` (RLS: a rep only ever gets rows they own) and filters by tenant.

export type ContactFilters = {
  /** Raw search text as typed. */
  q: string
  ownerId: string | null
  companyId: string | null
  tagId: string | null
}

export function parseContactFilters(params: SearchParams): ContactFilters {
  const owner = firstParam(params.owner)
  const company = firstParam(params.company)
  return {
    q: (firstParam(params.q) ?? "").trim().slice(0, 100),
    ownerId: owner && /^[\w-]{1,100}$/.test(owner) ? owner : null,
    companyId: isUuid(company) ? company : null,
    tagId: parseTagParam(params.tag),
  }
}

export function hasContactFilters(filters: ContactFilters) {
  return Boolean(filters.q || filters.ownerId || filters.companyId || filters.tagId)
}

/** WHERE conditions shared by the list and the export, so they always agree. */
export function contactConditions(ctx: TenantContext, filters: ContactFilters): SQL[] {
  const conditions: SQL[] = [eq(contacts.tenantId, ctx.tenant.id)]
  if (filters.q) {
    const tsquery = buildPrefixTsquery(filters.q)
    // Text with nothing searchable in it (only punctuation) matches nothing.
    conditions.push(
      tsquery ? sql`${contacts.search} @@ to_tsquery('simple', ${tsquery})` : sql`false`
    )
  }
  if (filters.ownerId) conditions.push(eq(contacts.ownerId, filters.ownerId))
  if (filters.companyId) conditions.push(eq(contacts.companyId, filters.companyId))
  if (filters.tagId) {
    conditions.push(
      sql`exists (select 1 from ${contactTags} where ${contactTags.contactId} = ${contacts.id} and ${contactTags.tagId} = ${filters.tagId})`
    )
  }
  return conditions
}

/** Microsecond-exact `created_at`, so the keyset cursor never skips or repeats a row. */
export const cursorTimestamp = (column: typeof contacts.createdAt | typeof companies.createdAt) =>
  sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

export const contactColumns = {
  id: contacts.id,
  firstName: contacts.firstName,
  lastName: contacts.lastName,
  email: contacts.email,
  phone: contacts.phone,
  companyId: contacts.companyId,
  companyName: companies.name,
  ownerId: contacts.ownerId,
  ownerName: sql<string | null>`coalesce(nullif(${users.name}, ''), ${users.email})`,
  customFields: contacts.customFields,
  createdAt: contacts.createdAt,
  cursorTs: cursorTimestamp(contacts.createdAt),
}

export type ContactRow = {
  id: string
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  companyId: string | null
  companyName: string | null
  ownerId: string | null
  ownerName: string | null
  customFields: Record<string, unknown>
  createdAt: Date
  cursorTs: string
}

export async function fetchContactPage(
  ctx: TenantContext,
  filters: ContactFilters,
  cursor: Cursor | null,
  limit: number
): Promise<ContactRow[]> {
  const conditions = contactConditions(ctx, filters)
  if (cursor) {
    conditions.push(
      sql`(${contacts.createdAt}, ${contacts.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`
    )
  }
  return ctx.db((tx) =>
    tx
      .select(contactColumns)
      .from(contacts)
      .leftJoin(
        companies,
        and(eq(companies.id, contacts.companyId), eq(companies.tenantId, ctx.tenant.id))
      )
      .leftJoin(users, eq(users.id, contacts.ownerId))
      .where(and(...conditions))
      .orderBy(desc(contacts.createdAt), desc(contacts.id))
      .limit(limit)
  )
}

export type ContactList = {
  rows: ContactRow[]
  /** Contacts matching the filters, across all pages. */
  total: number
  nextCursor: string | null
  filters: ContactFilters
  pageSize: number
  /** True when this is not the first page. */
  paged: boolean
}

export async function listContacts(ctx: TenantContext, params: SearchParams): Promise<ContactList> {
  const filters = parseContactFilters(params)
  const cursor = decodeCursor(firstParam(params.cursor))
  const pageSize = clampPageSize(firstParam(params.per))

  const [page, [{ total }]] = await Promise.all([
    fetchContactPage(ctx, filters, cursor, pageSize + 1),
    ctx.db((tx) =>
      tx
        .select({ total: count() })
        .from(contacts)
        .where(and(...contactConditions(ctx, filters)))
    ),
  ])

  const rows = page.slice(0, pageSize)
  const last = rows.at(-1)
  return {
    rows,
    total,
    nextCursor: page.length > pageSize && last ? encodeCursor({ ts: last.cursorTs, id: last.id }) : null,
    filters,
    pageSize,
    paged: cursor !== null,
  }
}

/** One contact, or null when it does not exist or this member may not see it. */
export async function getContact(ctx: TenantContext, id: string): Promise<ContactRow | null> {
  if (!isUuid(id)) return null
  const [row] = await ctx.db((tx) =>
    tx
      .select(contactColumns)
      .from(contacts)
      .leftJoin(
        companies,
        and(eq(companies.id, contacts.companyId), eq(companies.tenantId, ctx.tenant.id))
      )
      .leftJoin(users, eq(users.id, contacts.ownerId))
      .where(and(eq(contacts.id, id), eq(contacts.tenantId, ctx.tenant.id)))
      .limit(1)
  )
  return row ?? null
}

export type RelatedDeal = {
  id: string
  title: string
  value: string
  currency: string
  stageName: string
  stageKind: "open" | "won" | "lost"
}

/** Deals linked to a contact or a company (most recent first, capped). */
export async function listRelatedDeals(
  ctx: TenantContext,
  by: { contactId: string } | { companyId: string }
): Promise<RelatedDeal[]> {
  const link =
    "contactId" in by ? eq(deals.contactId, by.contactId) : eq(deals.companyId, by.companyId)
  return ctx.db((tx) =>
    tx
      .select({
        id: deals.id,
        title: deals.title,
        value: deals.value,
        currency: deals.currency,
        stageName: pipelineStages.name,
        stageKind: pipelineStages.kind,
      })
      .from(deals)
      .innerJoin(
        pipelineStages,
        and(eq(pipelineStages.id, deals.stageId), eq(pipelineStages.tenantId, ctx.tenant.id))
      )
      .where(and(eq(deals.tenantId, ctx.tenant.id), link))
      .orderBy(desc(deals.createdAt), desc(deals.id))
      .limit(50)
  )
}
