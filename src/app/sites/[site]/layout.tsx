import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense, type ReactNode } from "react"
import { brandCss } from "@/lib/branding"
import { getTenantBySite } from "@/lib/tenant"

// Root of every tenant (white-labeled) site. Requests arrive here through the
// rewrite in src/proxy.ts; `site` is the tenant slug or its custom domain.

type Params = Promise<{ site: string }>

async function loadTenant(params: Params) {
  const { site } = await params
  return getTenantBySite(decodeURIComponent(site))
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const tenant = await loadTenant(params)
  if (!tenant) return {}
  return {
    title: { default: tenant.name, template: `%s · ${tenant.name}` },
    description: `${tenant.name} workspace`,
    icons: tenant.branding.faviconUrl ? { icon: tenant.branding.faviconUrl } : undefined,
  }
}

export default function SiteLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Params
}) {
  return (
    <Suspense fallback={null}>
      <TenantTheme params={params}>{children}</TenantTheme>
    </Suspense>
  )
}

/** Injects the tenant's brand colors as CSS variables over the base theme. */
async function TenantTheme({ params, children }: { params: Params; children: ReactNode }) {
  const tenant = await loadTenant(params)
  if (!tenant) notFound()
  // brandCss only ever interpolates validated #rrggbb values.
  const css = brandCss(tenant.branding)
  return (
    <>
      {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      {children}
    </>
  )
}
