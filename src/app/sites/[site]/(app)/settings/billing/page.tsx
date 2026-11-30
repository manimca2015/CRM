import type { Metadata } from "next"
import { Suspense } from "react"
import { Badge } from "@/components/ui/badge"
import { BillingPlans, type PlanCard } from "@/features/billing/billing-plans"
import { getBillingOverview } from "@/features/billing/queries"
import { hasLiveSubscription, statusDescription, statusLabel } from "@/features/billing/status"
import { SettingsSection, SettingsSkeleton } from "@/features/settings/ui"
import { requirePermission } from "@/lib/context"
import { formatBytes, formatDate, formatNumber } from "@/lib/format"
import { PLANS, PLAN_ORDER, getPlan, type Plan } from "@/lib/plans"
import { razorpayConfigured, razorpayWebhookConfigured } from "@/lib/razorpay"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Billing" }

export default function BillingSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <Billing />
    </Suspense>
  )
}

const MB = 1024 * 1024

function features({ limits }: Plan) {
  return [
    limits.users === null ? "Unlimited team members" : `${limits.users} team members`,
    limits.contacts === null ? "Unlimited contacts" : `${formatNumber(limits.contacts)} contacts`,
    limits.storageMb === null ? "Unlimited file storage" : `${formatBytes(limits.storageMb * MB)} file storage`,
    limits.customDomains === 0
      ? "Workspace subdomain"
      : `${limits.customDomains} custom domain${limits.customDomains > 1 ? "s" : ""}`,
  ]
}

function Usage({
  label,
  used,
  limit,
  format = formatNumber,
}: {
  label: string
  used: number
  /** null = unlimited */
  limit: number | null
  format?: (value: number) => string
}) {
  const over = limit !== null && used > limit
  const percent = limit === null ? 0 : limit === 0 ? (used > 0 ? 100 : 0) : Math.min(100, (used / limit) * 100)
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className={cn("tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>
          {format(used)} of {limit === null ? "unlimited" : format(limit)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full", over ? "bg-destructive" : "bg-primary")}
          style={{ width: `${percent}%` }}
        />
      </div>
      {over && (
        <p className="mt-1 text-xs text-destructive">
          Over the plan limit. Nothing is deleted, but you cannot add more.
        </p>
      )}
    </div>
  )
}

async function Billing() {
  const ctx = await requirePermission("billing.manage")
  const { subscription, usage } = await getBillingOverview(ctx)
  const plan = getPlan(subscription)
  const live = hasLiveSubscription(subscription)
  const periodEnd = live && subscription.currentPeriodEnd ? formatDate(subscription.currentPeriodEnd) : null
  const description = statusDescription(subscription.status)

  const cards: PlanCard[] = PLAN_ORDER.map((id) => ({
    id,
    name: PLANS[id].name,
    priceMonthly: PLANS[id].priceMonthly,
    description: PLANS[id].description,
    features: features(PLANS[id]),
    purchasable: Boolean(process.env[PLANS[id].razorpayPlanEnv]),
  }))

  return (
    <div className="space-y-6">
      <SettingsSection title="Current plan">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-2xl font-semibold tracking-tight">{plan.name}</p>
          <Badge variant={subscription.status === "active" ? "default" : "outline"}>
            {statusLabel(subscription.status)}
          </Badge>
        </div>
        <div className="mt-3 space-y-1 text-sm text-muted-foreground">
          {description && <p>{description}</p>}
          {periodEnd && (
            <p>
              Current period ends: <span className="text-foreground">{periodEnd}</span>
            </p>
          )}
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <Usage label="Team members" used={usage.members} limit={plan.limits.users} />
          <Usage label="Contacts" used={usage.contacts} limit={plan.limits.contacts} />
          <Usage
            label="File storage"
            used={usage.storageBytes}
            limit={plan.limits.storageMb === null ? null : plan.limits.storageMb * MB}
            format={formatBytes}
          />
          <Usage
            label="Custom domains"
            used={usage.customDomains}
            limit={plan.limits.customDomains}
          />
        </div>
      </SettingsSection>

      <BillingPlans
        plans={cards}
        currentPlan={plan.id}
        configured={razorpayConfigured()}
        webhookConfigured={razorpayWebhookConfigured()}
        refreshable={Boolean(subscription.razorpaySubscriptionId)}
        subscribed={live}
        cancellable={live}
        periodEnd={subscription.status === "active" ? periodEnd : null}
      />
    </div>
  )
}
