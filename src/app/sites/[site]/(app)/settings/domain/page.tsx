import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { Button } from "@/components/ui/button"
import { DomainSettings } from "@/features/settings/domain-settings"
import { SettingsSection, SettingsSkeleton } from "@/features/settings/ui"
import { requirePermission } from "@/lib/context"
import { formatRelative } from "@/lib/format"
import { PLANS, PLAN_ORDER, getPlan, withinLimit } from "@/lib/plans"
import { tenantUrl } from "@/lib/tenant-routing"
import { vercelConfigured } from "@/lib/vercel-domains"

export const metadata: Metadata = { title: "Domain" }

export default function DomainSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <Domain />
    </Suspense>
  )
}

async function Domain() {
  const { tenant } = await requirePermission("settings.manage")
  const subdomainHost = new URL(tenantUrl({ slug: tenant.slug })).host

  // A domain that is already set stays manageable (and removable) after a downgrade.
  if (!tenant.customDomain && !withinLimit(tenant.subscription, "customDomains", 0)) {
    const current = getPlan(tenant.subscription)
    const needed = PLAN_ORDER.map((id) => PLANS[id]).find((plan) => plan.limits.customDomains > 0)
    return (
      <SettingsSection
        title="Custom domain"
        description={`Your workspace is available at ${subdomainHost}.`}
      >
        <div className="space-y-4">
          <p className="text-sm">
            Custom domains are not included in the {current.name} plan.
            {needed &&
              ` Upgrade to ${needed.name} or higher to serve the workspace from a domain you own, such as crm.yourcompany.com.`}
          </p>
          <Button
            className="h-11 w-full sm:w-auto md:h-9"
            nativeButton={false}
            render={<Link href="/settings/billing" />}
          >
            See plans
          </Button>
        </div>
      </SettingsSection>
    )
  }

  const state = tenant.settings.domain
  return (
    <DomainSettings
      domain={tenant.customDomain}
      verified={Boolean(state?.verified)}
      checkedAt={state?.checkedAt ? formatRelative(state.checkedAt) : null}
      vercelConnected={vercelConfigured()}
      subdomainHost={subdomainHost}
    />
  )
}
