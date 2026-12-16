import "server-only"

import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense, type ReactNode } from "react"
import { PageHeader } from "@/components/page-header"
import { ActivityTimeline } from "@/features/activities/timeline"
import { Attachments } from "@/features/attachments/attachments"
import {
  listCompanyOptions,
  listContactOptions,
  listMemberOptions,
  listStageOptions,
} from "@/features/shared/options"
import { requireTenantContext, type TenantContext } from "@/lib/context"
import { formatCurrency, formatDate } from "@/lib/format"
import { FollowUpPanel } from "@/features/follow-up/follow-up-panel"
import { NextStepsPanel } from "@/features/next-steps/next-steps-panel"
import { SummaryPanel } from "@/features/summary/summary-panel"
import { isAiAvailable } from "@/lib/ai"
import { can } from "@/lib/permissions"
import { DealsBoard } from "./board"
import { DealActions } from "./deal-actions"
import { NewDealButton, type DealFormOptions } from "./deal-dialog"
import { getDeal, listBoardDeals } from "./queries"
import { PanelSkeleton } from "./skeletons"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Picker lists for the deal form, limited to what this member may see and set. */
async function loadFormOptions(ctx: TenantContext): Promise<DealFormOptions> {
  const needsMembers = can(ctx.role, "records.assign") || can(ctx.role, "records.viewAll")
  const [stages, members, contacts, companies] = await Promise.all([
    listStageOptions(ctx),
    needsMembers ? listMemberOptions(ctx) : [],
    listContactOptions(ctx),
    listCompanyOptions(ctx),
  ])
  return { stages, members, contacts, companies }
}

/** `/deals`: the pipeline board. Reads the session, so render it inside `<Suspense>`. */
export async function DealsBoardPage() {
  const ctx = await requireTenantContext()
  const [deals, options] = await Promise.all([listBoardDeals(ctx), loadFormOptions(ctx)])

  return (
    <>
      <PageHeader
        title="Deals"
        description="Drag a deal to another stage as it moves through your pipeline."
        actions={deals.length > 0 && <NewDealButton options={options} />}
      />
      <DealsBoard deals={deals} options={options} />
    </>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-sm">{children}</dd>
    </div>
  )
}

const linkClass =
  "font-medium text-primary underline-offset-4 hover:underline focus-visible:underline outline-none"

/** `/deals/[id]`. 404s for an unknown id and for a deal this member may not see. */
export async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, requireTenantContext()])
  if (!UUID_RE.test(id)) notFound()

  const [deal, options] = await Promise.all([getDeal(ctx, id), loadFormOptions(ctx)])
  if (!deal) notFound()

  const stage = options.stages.find((s) => s.id === deal.stageId)
  const closedLabel = stage?.kind === "won" ? "Won" : stage?.kind === "lost" ? "Lost" : null

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        href="/deals"
        className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground focus-visible:underline md:min-h-8"
      >
        <ArrowLeft className="size-4" aria-hidden /> Deals
      </Link>

      <PageHeader
        title={deal.title}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-foreground tabular-nums">
              {formatCurrency(deal.value, deal.currency)}
            </span>
            {stage && (
              <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs text-foreground">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: stage.color }}
                  aria-hidden
                />
                {stage.name}
              </span>
            )}
          </span>
        }
        actions={<DealActions deal={deal} options={options} />}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="deal-details-heading" className="rounded-xl border bg-card text-card-foreground">
            <h2 id="deal-details-heading" className="border-b px-4 py-3 text-sm font-medium">
              Details
            </h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-4 sm:grid-cols-3">
              <Detail label="Value">{formatCurrency(deal.value, deal.currency)}</Detail>
              <Detail label="Stage">{stage?.name ?? "—"}</Detail>
              <Detail label="Probability">{deal.probability}%</Detail>
              <Detail label="Expected close">{formatDate(deal.expectedCloseDate) || "—"}</Detail>
              <Detail label="Owner">{deal.ownerName ?? "Unassigned"}</Detail>
              <Detail label="Contact">
                {deal.contactId && deal.contactName ? (
                  <Link href={`/contacts/${deal.contactId}`} className={linkClass}>
                    {deal.contactName}
                  </Link>
                ) : deal.contactId ? (
                  <span className="text-muted-foreground">Not visible to you</span>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Company">
                {deal.companyId && deal.companyName ? (
                  <Link href={`/companies/${deal.companyId}`} className={linkClass}>
                    {deal.companyName}
                  </Link>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Created">{formatDate(deal.createdAt)}</Detail>
              {deal.closedAt && closedLabel && (
                <Detail label={closedLabel}>{formatDate(deal.closedAt)}</Detail>
              )}
            </dl>
          </section>

          {isAiAvailable(ctx.tenant.settings) && <SummaryPanel kind="deal" id={deal.id} />}
          {isAiAvailable(ctx.tenant.settings) && stage?.kind === "open" && <NextStepsPanel dealId={deal.id} />}
          {isAiAvailable(ctx.tenant.settings) && <FollowUpPanel kind="deal" id={deal.id} />}
          <Suspense fallback={<PanelSkeleton rows={4} />}>
            <ActivityTimeline dealId={deal.id} />
          </Suspense>
        </div>

        <div className="min-w-0">
          <Suspense fallback={<PanelSkeleton rows={2} />}>
            <Attachments dealId={deal.id} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
