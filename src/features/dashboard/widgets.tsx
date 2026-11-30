import {
  CalendarClock,
  CheckSquare,
  History,
  KanbanSquare,
  Mail,
  MessagesSquare,
  Phone,
  StickyNote,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { requireTenantContext } from "@/lib/context"
import {
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatRelative,
} from "@/lib/format"
import { can } from "@/lib/permissions"
import { DueBadge } from "@/features/tasks/due-badge"
import { dueState } from "@/features/tasks/filters"
import { LocalDateTime } from "@/features/tasks/local-time"
import { ColumnChart, DataTable, HorizontalBars, type BarTone } from "./charts"
import {
  getDealsByStage,
  getKpis,
  getLeaderboard,
  getRecentActivity,
  getRevenueOverTime,
  getUpcomingTasks,
  type DashboardFilters,
} from "./queries"
import { RANGE_LABELS, bucketLabel, percentOf, winRate, type CurrencyChoice } from "./range"

// Each widget is its own async Server Component so the page can wrap each in
// <Suspense> and stream them independently.

type WidgetProps = { filters: DashboardFilters }

const plural = (count: number, word: string) =>
  `${formatNumber(count)} ${word}${count === 1 ? "" : "s"}`

const linkClass =
  "rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"

function Widget({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function WidgetSkeleton({ className, rows = 4 }: { className?: string; rows?: number }) {
  return (
    <Card className={className} aria-busy="true">
      <CardHeader>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-56 max-w-full" />
      </CardHeader>
      <CardContent className="grid gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </CardContent>
    </Card>
  )
}

/** States, visibly, that money totals cover one currency only. */
function CurrencyNote({ currency }: { currency: CurrencyChoice }) {
  if (currency.others.length === 0) return null
  return (
    <p className="mt-3 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
      Amounts are in <span className="font-medium text-foreground">{currency.currency}</span> only.{" "}
      {plural(currency.otherDeals, "deal")} in {currency.others.join(", ")}{" "}
      {currency.otherDeals === 1 ? "is" : "are"} left out of money totals, because different
      currencies are not added together. Deal counts and win rate include every deal.
    </p>
  )
}

// --- KPI tiles ---------------------------------------------------------------

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card size="sm">
      <CardContent>
        <p className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
        <p className="mt-1 truncate text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
          {value}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  )
}

export async function KpiTiles({ filters }: WidgetProps) {
  const ctx = await requireTenantContext()
  const kpis = await getKpis(ctx, filters)
  const code = kpis.currency.currency
  const rate = winRate(kpis.wonCount, kpis.lostCount)
  const rangeLabel = RANGE_LABELS[filters.range].toLowerCase()

  return (
    <section aria-label="Key figures">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Open pipeline"
          value={formatCompactCurrency(kpis.openValue, code)}
          hint={`${plural(kpis.openCount, "open deal")} right now`}
        />
        <Tile
          label="Weighted pipeline"
          value={formatCompactCurrency(kpis.weightedValue, code)}
          hint="Open value × probability"
        />
        <Tile
          label="Revenue won"
          value={formatCompactCurrency(kpis.wonValue, code)}
          hint={`${plural(kpis.wonCount, "deal")} won, ${rangeLabel}`}
        />
        <Tile
          label="Win rate"
          value={rate === null ? "—" : formatPercent(rate)}
          hint={
            rate === null
              ? `No deals closed, ${rangeLabel}`
              : `${formatNumber(kpis.wonCount)} won, ${formatNumber(kpis.lostCount)} lost`
          }
        />
      </div>
      <CurrencyNote currency={kpis.currency} />
    </section>
  )
}

export function KpiTilesSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading key figures">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-[6.5rem] rounded-xl" />
      ))}
    </div>
  )
}

// --- Deals by stage ----------------------------------------------------------

const STAGE_TONE: Record<"open" | "won" | "lost", BarTone> = {
  open: "primary",
  won: "chart-2",
  lost: "chart-3",
}

export async function DealsByStage({ filters, className }: WidgetProps & { className?: string }) {
  const ctx = await requireTenantContext()
  const { currency, stages } = await getDealsByStage(ctx, filters)
  const code = currency.currency
  const total = stages.reduce((sum, stage) => sum + stage.count, 0)
  const rangeLabel = RANGE_LABELS[filters.range].toLowerCase()
  // Say which stages close a deal, unless the stage name already does.
  const kindSuffix = (stage: { name: string; kind: "open" | "won" | "lost" }) =>
    stage.kind === "open" || stage.name.trim().toLowerCase() === stage.kind ? "" : ` (${stage.kind})`

  return (
    <Widget
      className={className}
      title="Deals by stage"
      description={`Open stages show the pipeline today; won and lost show deals closed ${rangeLabel}. Bars compare value in ${code}.`}
    >
      {stages.length === 0 || total === 0 ? (
        <EmptyState
          icon={KanbanSquare}
          title={stages.length === 0 ? "No pipeline stages" : "No deals yet"}
          description="Once deals are added to the pipeline, their spread across stages shows here."
          className="border-0 py-8"
          action={
            <Button variant="outline" className="h-11 md:h-9" nativeButton={false} render={<Link href="/deals" />}>
              Go to deals
            </Button>
          }
        />
      ) : (
        <>
          <HorizontalBars
            bars={stages.map((stage) => ({
              key: stage.id,
              label: (
                <>
                  {/* The stage colour is tenant data, not a theme colour. */}
                  <span
                    className="size-2.5 shrink-0 rounded-full ring-1 ring-foreground/10"
                    style={{ backgroundColor: stage.color }}
                  />
                  <span className="truncate">
                    {stage.name}
                    <span className="text-muted-foreground">{kindSuffix(stage)}</span>
                  </span>
                </>
              ),
              valueText: `${plural(stage.count, "deal")} · ${formatCompactCurrency(stage.value, code)}`,
              value: stage.value,
              tone: STAGE_TONE[stage.kind],
            }))}
          />
          <DataTable
            caption="Deals by stage"
            head={["Stage", "Deals", `Value (${code})`]}
            rows={stages.map((stage) => ({
              key: stage.id,
              cells: [
                `${stage.name}${kindSuffix(stage)}`,
                formatNumber(stage.count),
                formatCurrency(stage.value, code),
              ],
            }))}
          />
        </>
      )}
    </Widget>
  )
}

// --- Revenue over time -------------------------------------------------------

export async function RevenueOverTime({ filters, className }: WidgetProps & { className?: string }) {
  const ctx = await requireTenantContext()
  const series = await getRevenueOverTime(ctx, filters)
  const code = series.currency.currency
  const per = series.unit === "week" ? "week" : series.unit === "month" ? "month" : "year"

  return (
    <Widget
      className={className}
      title="Revenue won over time"
      description={`${formatCurrency(series.total, code)} won, ${RANGE_LABELS[filters.range].toLowerCase()}, by ${per} of close date (UTC).`}
    >
      {series.total === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No revenue in this period"
          description="Deals moved to a won stage appear here by the date they closed."
          className="border-0 py-8"
        />
      ) : (
        <>
          <ColumnChart
            columns={series.buckets.map((bucket) => ({
              key: bucket.bucket,
              label: bucketLabel(bucket.bucket, series.unit),
              valueText: bucket.total > 0 ? formatCompactCurrency(bucket.total, code) : "",
              value: bucket.total,
            }))}
          />
          <DataTable
            caption={`Revenue won per ${per}`}
            head={[`${per[0].toUpperCase()}${per.slice(1)} starting`, `Revenue (${code})`, "Deals won"]}
            rows={series.buckets.map((bucket) => ({
              key: bucket.bucket,
              cells: [
                bucketLabel(bucket.bucket, series.unit),
                formatCurrency(bucket.total, code),
                formatNumber(bucket.count),
              ],
            }))}
          />
        </>
      )}
    </Widget>
  )
}

// --- Rep leaderboard ---------------------------------------------------------

export async function Leaderboard({ filters, className }: WidgetProps & { className?: string }) {
  const ctx = await requireTenantContext()
  // Team figures: enforced here as well as where the page decides to render it.
  if (!can(ctx.role, "analytics.viewTeam")) return null

  const { currency, rows } = await getLeaderboard(ctx, filters)
  const code = currency.currency
  const max = Math.max(0, ...rows.map((row) => row.wonValue))
  const hasData = rows.some((row) => row.wonCount > 0 || row.openValue > 0)

  return (
    <Widget
      className={className}
      title="Rep leaderboard"
      description={`Revenue and deals won ${RANGE_LABELS[filters.range].toLowerCase()}, and open pipeline today, per deal owner (${code}).`}
    >
      {!hasData ? (
        <EmptyState
          icon={Trophy}
          title="Nothing to rank yet"
          description="Reps appear here once they own deals."
          className="border-0 py-8"
        />
      ) : (
        <div className="-mx-(--card-spacing) overflow-x-auto px-(--card-spacing)">
          <table className="w-full text-sm">
            <caption className="sr-only">Rep leaderboard</caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Rep
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Revenue won
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Deals won
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Open pipeline
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.userId} className="border-b last:border-0">
                  <th scope="row" className="min-w-40 py-2.5 pr-3 text-left font-normal">
                    <span className="flex items-center gap-2">
                      <span className="w-4 shrink-0 text-xs text-muted-foreground tabular-nums">
                        {index + 1}
                      </span>
                      <span className="truncate font-medium">{row.name}</span>
                      {row.userId === filters.ownerId && (
                        <span className="text-xs text-muted-foreground">(selected)</span>
                      )}
                    </span>
                    <span aria-hidden className="mt-1.5 ml-6 block h-1.5 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-chart-2"
                        style={{ width: `${percentOf(row.wonValue, max)}%` }}
                      />
                    </span>
                  </th>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                    {formatCurrency(row.wonValue, code)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(row.wonCount)}</td>
                  <td className="py-2.5 pl-3 text-right whitespace-nowrap tabular-nums">
                    {formatCurrency(row.openValue, code)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Widget>
  )
}

// --- Upcoming tasks ----------------------------------------------------------

export async function UpcomingTasks({ filters, className }: WidgetProps & { className?: string }) {
  const ctx = await requireTenantContext()
  const tasks = await getUpcomingTasks(ctx, filters.now)

  return (
    <Widget
      className={className}
      title="Your upcoming tasks"
      description="Overdue, or due in the next 7 days."
    >
      {tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="Nothing due"
          description="You have no tasks due this week."
          className="border-0 py-8"
          action={
            <Button variant="outline" className="h-11 md:h-9" nativeButton={false} render={<Link href="/tasks" />}>
              Open tasks
            </Button>
          }
        />
      ) : (
        <>
          <ul className="grid gap-3">
            {tasks.map((task) => {
              const record = task.deal
                ? { href: `/deals/${task.deal.id}`, name: task.deal.name }
                : task.contact
                  ? { href: `/contacts/${task.contact.id}`, name: task.contact.name }
                  : null
              return (
                <li key={task.id} className="border-b pb-3 last:border-0 last:pb-0">
                  <p className="text-sm font-medium break-words">{task.content}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      Due <LocalDateTime iso={task.dueDate} />
                    </span>
                    <DueBadge
                      state={dueState({ dueDate: task.dueDate, completedAt: null }, filters.now)}
                    />
                    {record && (
                      <Link href={record.href} className={linkClass}>
                        {record.name}
                      </Link>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="mt-3">
            <Link href="/tasks" className={`${linkClass} inline-flex min-h-11 items-center text-sm md:min-h-8`}>
              View all tasks
            </Link>
          </div>
        </>
      )}
    </Widget>
  )
}

// --- Recent activity ---------------------------------------------------------

const ACTIVITY: Record<string, { icon: LucideIcon; verb: string }> = {
  note: { icon: StickyNote, verb: "added a note" },
  call: { icon: Phone, verb: "logged a call" },
  email: { icon: Mail, verb: "logged an email" },
  meeting: { icon: CalendarClock, verb: "logged a meeting" },
  task: { icon: CheckSquare, verb: "added a task" },
  system: { icon: History, verb: "updated" },
}

export async function RecentActivityFeed({ filters, className }: WidgetProps & { className?: string }) {
  const ctx = await requireTenantContext()
  const items = await getRecentActivity(ctx, filters)

  return (
    <Widget className={className} title="Recent activity" description="The latest notes, calls and updates.">
      {items.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title="No activity yet"
          description="Notes, calls, emails and meetings logged on contacts and deals appear here."
          className="border-0 py-8"
        />
      ) : (
        <ul className="grid gap-4">
          {items.map((item) => {
            const kind = ACTIVITY[item.type] ?? ACTIVITY.note
            const record = item.deal
              ? { href: `/deals/${item.deal.id}`, name: item.deal.name }
              : item.contact
                ? { href: `/contacts/${item.contact.id}`, name: item.contact.name }
                : null
            return (
              <li key={item.id} className="flex gap-3">
                <span
                  aria-hidden
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
                >
                  <kind.icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <p>
                    <span className="font-medium">{item.authorName ?? "Someone"}</span>{" "}
                    <span className="text-muted-foreground">{kind.verb}</span>
                    {record && (
                      <>
                        <span className="text-muted-foreground"> on </span>
                        <Link href={record.href} className={linkClass}>
                          {record.name}
                        </Link>
                      </>
                    )}
                  </p>
                  <p className="mt-0.5 line-clamp-2 break-words text-muted-foreground">{item.content}</p>
                  <time
                    dateTime={item.createdAt.toISOString()}
                    className="mt-0.5 block text-xs text-muted-foreground"
                  >
                    {formatRelative(item.createdAt, filters.now)}
                  </time>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Widget>
  )
}
