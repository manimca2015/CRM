import "server-only"

import { eq } from "drizzle-orm"
import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache"
import { db } from "@/lib/db"
import {
  tenants,
  type TenantBranding,
  type TenantSettings,
  type TenantSubscription,
} from "@/db/schema"
import { isCustomDomainSite } from "@/lib/tenant-routing"

export type PublicTenant = {
  id: string
  name: string
  slug: string
  customDomain: string | null
  branding: TenantBranding
  settings: TenantSettings
  subscription: TenantSubscription
}

const siteTag = (site: string) => `tenant-site:${site.toLowerCase()}`

/**
 * Looks a tenant up by its `site` key: a slug (subdomain / ?tenant=) or a
 * custom domain hostname. Cached across requests and tagged per site, so
 * branding is not re-queried on every page view; call `expireTenantCache`
 * after changing a tenant.
 */
export async function getTenantBySite(site: string): Promise<PublicTenant | null> {
  "use cache"
  cacheTag(siteTag(site))
  cacheLife("minutes")

  const key = site.toLowerCase()
  const [row] = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      customDomain: tenants.customDomain,
      branding: tenants.branding,
      settings: tenants.settings,
      subscription: tenants.subscription,
    })
    .from(tenants)
    .where(
      isCustomDomainSite(key) ? eq(tenants.customDomain, key) : eq(tenants.slug, key)
    )
    .limit(1)

  return row ?? null
}

/**
 * Drops cached tenant lookups. Pass every site key that pointed (or will
 * point) at the tenant: its slug plus old and new custom domains.
 * `from: "action"` gives read-your-own-writes inside a Server Action;
 * Route Handlers and webhooks must use `"route"`.
 */
export function expireTenantCache(
  sites: Array<string | null | undefined>,
  from: "action" | "route" = "action"
) {
  for (const site of sites) {
    if (!site) continue
    if (from === "action") updateTag(siteTag(site))
    else revalidateTag(siteTag(site), "max")
  }
}

export const tenantSites = (tenant: { slug: string; customDomain: string | null }) => [
  tenant.slug,
  tenant.customDomain,
]
