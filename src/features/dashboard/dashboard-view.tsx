import { Suspense } from "react"
import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { requireTenantContext } from "@/lib/context"
import { can } from "@/lib/permissions"
import { listMemberOptions } from "@/features/shared/options"
import { DashboardFilterBar } from "./filters"
import type { DashboardFilters } from "./queries"
import { RANGE_LABELS, firstParam, parseRange, rangeStart } from "./range"
import {
  DealsByStage,
  KpiTiles,
  KpiTilesSkeleton,
  Leaderboard,
  RecentActivityFeed,
  RevenueOverTime,
  UpcomingTasks,
  WidgetSkeleton,
} from "./widgets"

export type DashboardSearchParams = Promise<Record<string, string | string[] | undefined>>

/**
 * The dashboard body. Reads the session and URL (`?range=&rep=`), so the page
 * renders it inside Suspense; each widget then streams in its own boundary.
 */
export async function DashboardView({ searchParams }: { searchParams: DashboardSearchParams }) {
  const [params, ctx] = await Promise.all([searchParams, requireTenantContext()])
  // After the request-time reads above, so reading the clock is allowed.
  const now = new Date()

  const canViewTeam = can(ctx.role, "analytics.viewTeam")
  const range = parseRange(params.range)

  // Only members with team analytics get a rep filter, and only for real members.
  const members = canViewTeam ? await listMemberOptions(ctx) : []
  const requestedRep = firstParam(params.rep)
  const rep = members.find((member) => member.id === requestedRep) ?? null

  const filters: DashboardFilters = {
    range,
    start: rangeStart(range, now),
    now,
    // Without team analytics a member only ever gets their own numbers, even
    // if the tenant lets reps see every record.
    ownerId: canViewTeam ? (rep?.id ?? null) : ctx.user.id,
    authorId: rep?.id ?? null,
  }
  // Re-show the skeletons when the filters change.
  const key = `${range}:${filters.ownerId ?? "team"}`

  const scope = !canViewTeam ? "Your numbers" : rep ? `${rep.name}'s numbers` : "Team numbers"

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${scope} · ${RANGE_LABELS[range]}`}
      />
      <DashboardFilterBar
        range={range}
        rep={rep?.id ?? null}
        reps={members.map((member) => ({ id: member.id, name: member.name }))}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-3">
          <Suspense key={key} fallback={<KpiTilesSkeleton />}>
            <KpiTiles filters={filters} />
          </Suspense>
        </div>

        <Suspense key={`stage:${key}`} fallback={<WidgetSkeleton className="lg:col-span-2" rows={6} />}>
          <DealsByStage filters={filters} className="lg:col-span-2" />
        </Suspense>
        <Suspense fallback={<WidgetSkeleton />}>
          <UpcomingTasks filters={filters} />
        </Suspense>

        <Suspense key={`revenue:${key}`} fallback={<WidgetSkeleton className="lg:col-span-2" rows={5} />}>
          <RevenueOverTime filters={filters} className="lg:col-span-2" />
        </Suspense>
        <Suspense key={`activity:${key}`} fallback={<WidgetSkeleton />}>
          <RecentActivityFeed filters={filters} />
        </Suspense>

        {canViewTeam && (
          <Suspense key={`leaderboard:${range}`} fallback={<WidgetSkeleton className="lg:col-span-3" />}>
            <Leaderboard filters={filters} className="lg:col-span-3" />
          </Suspense>
        )}
      </div>
    </>
  )
}

/** Shown while the session and filters resolve (page Suspense and loading.tsx). */
export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <PageHeader title="Dashboard" description="Loading your numbers…" />
      <Skeleton className="mb-6 h-11 w-72 max-w-full rounded-lg md:h-10" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-3">
          <KpiTilesSkeleton />
        </div>
        <WidgetSkeleton className="lg:col-span-2" rows={6} />
        <WidgetSkeleton />
        <WidgetSkeleton className="lg:col-span-2" rows={5} />
        <WidgetSkeleton />
      </div>
    </div>
  )
}
