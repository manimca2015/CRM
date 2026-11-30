import "server-only"

import { and, asc, desc, eq, gte, isNotNull, isNull, lte, sql, type SQL } from "drizzle-orm"
import { cache } from "react"
import {
  activities,
  contacts,
  deals,
  pipelineStages,
  tenantMembers,
  users,
} from "@/db/schema"
import { requireTenantContext, type TenantContext } from "@/lib/context"
import { fullName } from "@/lib/format"
import {
  bucketKey,
  buildBuckets,
  chooseBucketUnit,
  fillBuckets,
  pickCurrency,
  type BucketRow,
  type BucketUnit,
  type CurrencyChoice,
  type RangePreset,
} from "./range"

// Every figure on the dashboard is aggregated in SQL, inside the member's
// RLS-scoped transaction, and filtered by tenant. Won/lost comes from
// `pipeline_stages.kind`, never from a stage's name.

export type DashboardFilters = {
  range: RangePreset
  /** Lower bound on `closed_at`; null means all time. */
  start: Date | null
  now: Date
  /**
   * Restrict deals to one owner. Set to the member themselves when they lack
   * `analytics.viewTeam`, or to the rep a manager picked; null means everyone.
   */
  ownerId: string | null
  /**
   * The rep a manager explicitly picked, or null. Narrows the activity feed to
   * that author; members without team analytics keep their RLS-scoped feed.
   */
  authorId: string | null
}

const numeric = (value: string | number | null | undefined) => Number(value ?? 0)

/** deals ⋈ stage, within the tenant. */
const stageJoin = (tenantId: string) =>
  and(eq(pipelineStages.id, deals.stageId), eq(pipelineStages.tenantId, tenantId))

function dealScope(ctx: TenantContext, filters: DashboardFilters): SQL {
  return and(
    eq(deals.tenantId, ctx.tenant.id),
    filters.ownerId ? eq(deals.ownerId, filters.ownerId) : undefined
  ) as SQL
}

/** "Closed inside the selected range". All time has no lower bound. */
function closedInRange(filters: DashboardFilters): SQL {
  return filters.start ? (gte(deals.closedAt, filters.start) as SQL) : sql`true`
}

const isOpen = sql`${pipelineStages.kind} = 'open'`
const isWon = sql`${pipelineStages.kind} = 'won'`
const isLost = sql`${pipelineStages.kind} = 'lost'`

/**
 * The currency money figures are shown in. Deals may use different currencies
 * and amounts in different currencies are never added together: totals cover
 * the currency most deals use, and the UI says which others were left out.
 * Cached per request so every widget agrees and the query runs once.
 */
export const getCurrencyChoice = cache(async (ownerId: string | null): Promise<CurrencyChoice> => {
  const ctx = await requireTenantContext()
  const rows = await ctx.db((tx) =>
    tx
      .select({ currency: deals.currency, count: sql<number>`count(*)::int` })
      .from(deals)
      .where(
        and(eq(deals.tenantId, ctx.tenant.id), ownerId ? eq(deals.ownerId, ownerId) : undefined)
      )
      .groupBy(deals.currency)
  )
  return pickCurrency(rows)
})

export type Kpis = {
  currency: CurrencyChoice
  /** Money, in `currency.currency` only. */
  openValue: number
  weightedValue: number
  wonValue: number
  /** Counts, across every currency. */
  openCount: number
  wonCount: number
  lostCount: number
  totalDeals: number
}

export async function getKpis(ctx: TenantContext, filters: DashboardFilters): Promise<Kpis> {
  const inRange = closedInRange(filters)
  const [currency, rows] = await Promise.all([
    getCurrencyChoice(filters.ownerId),
    ctx.db((tx) =>
      tx
        .select({
          currency: deals.currency,
          openValue: sql<string>`coalesce(sum(${deals.value}) filter (where ${isOpen}), 0)`,
          weightedValue: sql<string>`coalesce(sum(${deals.value} * ${deals.probability} / 100.0) filter (where ${isOpen}), 0)`,
          wonValue: sql<string>`coalesce(sum(${deals.value}) filter (where ${isWon} and ${inRange}), 0)`,
          openCount: sql<number>`(count(*) filter (where ${isOpen}))::int`,
          wonCount: sql<number>`(count(*) filter (where ${isWon} and ${inRange}))::int`,
          lostCount: sql<number>`(count(*) filter (where ${isLost} and ${inRange}))::int`,
          totalDeals: sql<number>`count(*)::int`,
        })
        .from(deals)
        .innerJoin(pipelineStages, stageJoin(ctx.tenant.id))
        .where(dealScope(ctx, filters))
        .groupBy(deals.currency)
    ),
  ])

  const money = rows.find((row) => row.currency === currency.currency)
  const sum = (key: "openCount" | "wonCount" | "lostCount" | "totalDeals") =>
    rows.reduce((total, row) => total + row[key], 0)

  return {
    currency,
    openValue: numeric(money?.openValue),
    weightedValue: numeric(money?.weightedValue),
    wonValue: numeric(money?.wonValue),
    openCount: sum("openCount"),
    wonCount: sum("wonCount"),
    lostCount: sum("lostCount"),
    totalDeals: sum("totalDeals"),
  }
}

export type StageRow = {
  id: string
  name: string
  kind: "open" | "won" | "lost"
  color: string
  count: number
  value: number
}

/**
 * Deals per stage. Open stages are the pipeline as it stands now; won and lost
 * stages count deals closed inside the selected range. Empty stages are kept.
 */
export async function getDealsByStage(
  ctx: TenantContext,
  filters: DashboardFilters
): Promise<{ currency: CurrencyChoice; stages: StageRow[] }> {
  const currency = await getCurrencyChoice(filters.ownerId)
  const counted = sql`${deals.id} is not null and (${isOpen} or ${closedInRange(filters)})`

  const rows = await ctx.db((tx) =>
    tx
      .select({
        id: pipelineStages.id,
        name: pipelineStages.name,
        kind: pipelineStages.kind,
        color: pipelineStages.color,
        count: sql<number>`(count(*) filter (where ${counted}))::int`,
        value: sql<string>`coalesce(sum(${deals.value}) filter (where ${counted} and ${deals.currency} = ${currency.currency}), 0)`,
      })
      .from(pipelineStages)
      .leftJoin(
        deals,
        and(
          eq(deals.stageId, pipelineStages.id),
          eq(deals.tenantId, ctx.tenant.id),
          filters.ownerId ? eq(deals.ownerId, filters.ownerId) : undefined
        )
      )
      .where(eq(pipelineStages.tenantId, ctx.tenant.id))
      .groupBy(pipelineStages.id)
      .orderBy(asc(pipelineStages.position))
  )

  return { currency, stages: rows.map((row) => ({ ...row, value: numeric(row.value) })) }
}

const UNIT_SQL: Record<BucketUnit, SQL> = {
  week: sql.raw("'week'"),
  month: sql.raw("'month'"),
  year: sql.raw("'year'"),
}

export type RevenueSeries = {
  currency: CurrencyChoice
  unit: BucketUnit
  buckets: BucketRow[]
  total: number
}

/** Revenue from won deals by `closed_at`, bucketed by week, month or year (UTC). */
export async function getRevenueOverTime(
  ctx: TenantContext,
  filters: DashboardFilters
): Promise<RevenueSeries> {
  const currency = await getCurrencyChoice(filters.ownerId)
  const won = and(
    dealScope(ctx, filters),
    isWon,
    isNotNull(deals.closedAt),
    eq(deals.currency, currency.currency),
    closedInRange(filters)
  )

  const { unit, rows, start } = await ctx.db(async (tx) => {
    // "All time" has no start: use the first won deal to size the buckets.
    let start = filters.start
    if (!start) {
      const [first] = await tx
        .select({ first: sql<Date | null>`min(${deals.closedAt})`.mapWith(deals.closedAt) })
        .from(deals)
        .innerJoin(pipelineStages, stageJoin(ctx.tenant.id))
        .where(won)
      start = first?.first ?? null
    }
    const unit = chooseBucketUnit(start, filters.now)
    const bucket = sql<string>`to_char(date_trunc(${UNIT_SQL[unit]}, ${deals.closedAt} at time zone 'UTC'), 'YYYY-MM-DD')`

    const rows = await tx
      .select({
        bucket,
        total: sql<string>`coalesce(sum(${deals.value}), 0)`,
        count: sql<number>`count(*)::int`,
      })
      .from(deals)
      .innerJoin(pipelineStages, stageJoin(ctx.tenant.id))
      .where(won)
      .groupBy(sql`1`)
      .orderBy(sql`1`)
    return { unit, rows, start }
  })

  const parsed = rows.map((row) => ({ ...row, total: numeric(row.total) }))
  const keys = start ? buildBuckets(start, filters.now, unit) : [bucketKey(filters.now, unit)]

  return {
    currency,
    unit,
    buckets: fillBuckets(keys, parsed),
    total: parsed.reduce((sum, row) => sum + row.total, 0),
  }
}

export type LeaderboardRow = {
  userId: string
  name: string
  wonValue: number
  wonCount: number
  openValue: number
}

/** Per-owner results. Callers must hold `analytics.viewTeam`. */
export async function getLeaderboard(
  ctx: TenantContext,
  filters: DashboardFilters
): Promise<{ currency: CurrencyChoice; rows: LeaderboardRow[] }> {
  // The leaderboard always compares the whole team, so it ignores the rep filter.
  const currency = await getCurrencyChoice(null)
  const inRange = closedInRange(filters)
  const inCurrency = sql`${deals.currency} = ${currency.currency}`
  const wonValue = sql<string>`coalesce(sum(${deals.value}) filter (where ${isWon} and ${inRange} and ${inCurrency}), 0)`

  const rows = await ctx.db((tx) =>
    tx
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        wonValue,
        wonCount: sql<number>`(count(*) filter (where ${isWon} and ${inRange}))::int`,
        openValue: sql<string>`coalesce(sum(${deals.value}) filter (where ${isOpen} and ${inCurrency}), 0)`,
      })
      .from(tenantMembers)
      .innerJoin(users, eq(users.id, tenantMembers.userId))
      .leftJoin(
        deals,
        and(eq(deals.ownerId, tenantMembers.userId), eq(deals.tenantId, ctx.tenant.id))
      )
      .leftJoin(pipelineStages, stageJoin(ctx.tenant.id))
      .where(eq(tenantMembers.tenantId, ctx.tenant.id))
      .groupBy(users.id, users.name, users.email)
      .orderBy(desc(wonValue), asc(users.name))
      .limit(25)
  )

  return {
    currency,
    rows: rows.map((row) => ({
      userId: row.userId,
      name: row.name || row.email,
      wonValue: numeric(row.wonValue),
      wonCount: row.wonCount,
      openValue: numeric(row.openValue),
    })),
  }
}

export type UpcomingTask = {
  id: string
  content: string
  dueDate: string
  contact: { id: string; name: string } | null
  deal: { id: string; name: string } | null
}

/** The signed-in member's open tasks that are overdue or due within 7 days. */
export async function getUpcomingTasks(ctx: TenantContext, now: Date): Promise<UpcomingTask[]> {
  const horizon = new Date(now.getTime() + 7 * 86_400_000)
  const rows = await ctx.db((tx) =>
    tx
      .select({
        id: activities.id,
        content: activities.content,
        dueDate: activities.dueDate,
        contactId: contacts.id,
        contactFirstName: contacts.firstName,
        contactLastName: contacts.lastName,
        dealId: deals.id,
        dealTitle: deals.title,
      })
      .from(activities)
      .leftJoin(
        contacts,
        and(eq(contacts.id, activities.contactId), eq(contacts.tenantId, ctx.tenant.id))
      )
      .leftJoin(deals, and(eq(deals.id, activities.dealId), eq(deals.tenantId, ctx.tenant.id)))
      .where(
        and(
          eq(activities.tenantId, ctx.tenant.id),
          eq(activities.type, "task"),
          eq(activities.assigneeId, ctx.user.id),
          isNull(activities.completedAt),
          lte(activities.dueDate, horizon)
        )
      )
      .orderBy(asc(activities.dueDate), asc(activities.id))
      .limit(8)
  )

  return rows.flatMap((row) =>
    row.dueDate
      ? [
          {
            id: row.id,
            content: row.content,
            dueDate: row.dueDate.toISOString(),
            contact: row.contactId
              ? {
                  id: row.contactId,
                  name: fullName({
                    firstName: row.contactFirstName ?? "",
                    lastName: row.contactLastName ?? "",
                  }),
                }
              : null,
            deal: row.dealId ? { id: row.dealId, name: row.dealTitle ?? "Deal" } : null,
          },
        ]
      : []
  )
}

export type RecentActivity = {
  id: string
  type: (typeof activities.$inferSelect)["type"]
  content: string
  createdAt: Date
  authorName: string | null
  contact: { id: string; name: string } | null
  deal: { id: string; name: string } | null
}

/** Latest activity the member can see; narrowed to one author when a rep is selected. */
export async function getRecentActivity(
  ctx: TenantContext,
  filters: DashboardFilters
): Promise<RecentActivity[]> {
  const rows = await ctx.db((tx) =>
    tx
      .select({
        id: activities.id,
        type: activities.type,
        content: activities.content,
        createdAt: activities.createdAt,
        authorName: users.name,
        authorEmail: users.email,
        contactId: contacts.id,
        contactFirstName: contacts.firstName,
        contactLastName: contacts.lastName,
        dealId: deals.id,
        dealTitle: deals.title,
      })
      .from(activities)
      .leftJoin(users, eq(users.id, activities.userId))
      .leftJoin(
        contacts,
        and(eq(contacts.id, activities.contactId), eq(contacts.tenantId, ctx.tenant.id))
      )
      .leftJoin(deals, and(eq(deals.id, activities.dealId), eq(deals.tenantId, ctx.tenant.id)))
      .where(
        and(
          eq(activities.tenantId, ctx.tenant.id),
          filters.authorId ? eq(activities.userId, filters.authorId) : undefined
        )
      )
      .orderBy(desc(activities.createdAt), desc(activities.id))
      .limit(8)
  )

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    content: row.content,
    createdAt: row.createdAt,
    authorName: row.authorName || row.authorEmail || null,
    contact: row.contactId
      ? {
          id: row.contactId,
          name: fullName({
            firstName: row.contactFirstName ?? "",
            lastName: row.contactLastName ?? "",
          }),
        }
      : null,
    deal: row.dealId ? { id: row.dealId, name: row.dealTitle ?? "Deal" } : null,
  }))
}
