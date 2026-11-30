import "server-only"

import { and, asc, eq } from "drizzle-orm"
import { companies, contacts, deals, users } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"

/** Most cards the board loads. Beyond this a pipeline needs filtering, not a longer board. */
export const BOARD_DEAL_LIMIT = 2000

const dealColumns = {
  id: deals.id,
  title: deals.title,
  value: deals.value,
  currency: deals.currency,
  stageId: deals.stageId,
  position: deals.position,
  probability: deals.probability,
  expectedCloseDate: deals.expectedCloseDate,
  closedAt: deals.closedAt,
  createdAt: deals.createdAt,
  ownerId: deals.ownerId,
  ownerName: users.name,
  ownerEmail: users.email,
  ownerImage: users.image,
  contactId: deals.contactId,
  contactFirstName: contacts.firstName,
  contactLastName: contacts.lastName,
  companyId: deals.companyId,
  companyName: companies.name,
}

export type DealRecord = {
  id: string
  title: string
  /** Decimal string, as stored. */
  value: string
  currency: string
  stageId: string
  position: number
  probability: number
  /** `YYYY-MM-DD` */
  expectedCloseDate: string | null
  closedAt: Date | null
  createdAt: Date
  ownerId: string | null
  ownerName: string | null
  ownerImage: string | null
  contactId: string | null
  /** Null when there is no contact or this member cannot see it. */
  contactName: string | null
  companyId: string | null
  companyName: string | null
}

function baseQuery(tx: Tx, tenantId: string) {
  return tx
    .select(dealColumns)
    .from(deals)
    .leftJoin(users, eq(users.id, deals.ownerId))
    .leftJoin(contacts, and(eq(contacts.id, deals.contactId), eq(contacts.tenantId, tenantId)))
    .leftJoin(companies, and(eq(companies.id, deals.companyId), eq(companies.tenantId, tenantId)))
    .$dynamic()
}

type Row = Awaited<ReturnType<typeof baseQuery>>[number]

function toRecord(row: Row): DealRecord {
  const contactName =
    row.contactFirstName === null
      ? null
      : `${row.contactFirstName} ${row.contactLastName ?? ""}`.trim()
  return {
    id: row.id,
    title: row.title,
    value: row.value,
    currency: row.currency,
    stageId: row.stageId,
    position: row.position,
    probability: row.probability,
    expectedCloseDate: row.expectedCloseDate,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    ownerId: row.ownerId,
    ownerName: row.ownerId ? row.ownerName || row.ownerEmail : null,
    ownerImage: row.ownerImage,
    contactId: row.contactId,
    contactName,
    companyId: row.companyId,
    companyName: row.companyName,
  }
}

/**
 * Every deal this member can see, in board order. The same ordering
 * (position, created_at, id) is what `moveDeal` uses to interpret an index.
 */
export async function listBoardDeals(ctx: TenantContext): Promise<DealRecord[]> {
  const rows = await ctx.db((tx) =>
    baseQuery(tx, ctx.tenant.id)
      .where(eq(deals.tenantId, ctx.tenant.id))
      .orderBy(asc(deals.position), asc(deals.createdAt), asc(deals.id))
      .limit(BOARD_DEAL_LIMIT)
  )
  return rows.map(toRecord)
}

/** One deal, or null when it does not exist in this tenant or RLS hides it from this member. */
export async function getDeal(ctx: TenantContext, id: string): Promise<DealRecord | null> {
  const [row] = await ctx.db((tx) =>
    baseQuery(tx, ctx.tenant.id)
      .where(and(eq(deals.id, id), eq(deals.tenantId, ctx.tenant.id)))
      .limit(1)
  )
  return row ? toRecord(row) : null
}
