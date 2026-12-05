import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense, type ReactNode } from "react"
import { brandCss, normalizeHex, readableTextOn } from "@/lib/branding"
import { getTenantBySite } from "@/lib/tenant"

// Root of every tenant (white-labeled) site. Requests arrive here through the
// rewrite in src/proxy.ts; `site` is the tenant slug or its custom domain.

type Params = Promise<{ site: string }>

async function loadTenant(params: Params) {
  const { site } = await params
  return getTenantBySite(decodeURIComponent(site))
}

/**
 * A favicon for a workspace that has not uploaded one: its initial on its
 * brand color, as an inline SVG.
 */
function monogramIcon(name: string, color: string | undefined) {
  const fill = normalizeHex(color) ?? "#4f35e8"
  // Letters and digits only, so nothing in a workspace name can break the markup.
  const letter = (name.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? "•").toUpperCase()
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<rect width="32" height="32" rx="7" fill="${fill}"/>` +
    `<text x="16" y="22.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="19" font-weight="700" fill="${readableTextOn(fill)}">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const tenant = await loadTenant(params)
  if (!tenant) return {}
  return {
    title: { default: tenant.name, template: `%s · ${tenant.name}` },
    description: `${tenant.name} workspace`,
    // Never fall back to the platform's favicon: a workspace is white-label.
    icons: { icon: tenant.branding.faviconUrl || monogramIcon(tenant.name, tenant.branding.primaryColor) },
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
