// Pure host -> tenant resolution. Shared by proxy.ts, server code and tests;
// no server-only imports so it can run anywhere.

export const SITE_HEADER = "x-site"
export const TENANT_COOKIE = "tenant"

export const RESERVED_SLUGS = new Set([
  "www",
  "app",
  "api",
  "admin",
  "auth",
  "login",
  "signup",
  "sites",
  "static",
  "assets",
  "mail",
  "support",
])

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/
const HOSTNAME_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export function isValidSlug(slug: string) {
  return slug.length >= 2 && SLUG_RE.test(slug) && !RESERVED_SLUGS.has(slug)
}

export function isValidHostname(hostname: string) {
  return HOSTNAME_RE.test(hostname)
}

export function stripPort(host: string) {
  return host.trim().toLowerCase().replace(/:\d+$/, "")
}

/**
 * Reduces whatever was configured to a bare `host[:port]`. People paste full
 * URLs into this setting ("https://app.example.com/"), and a scheme or slash
 * left in would corrupt every URL and host comparison built from it.
 */
export function normalizeRootDomain(value: string | undefined | null) {
  const host = (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "") // scheme
    .replace(/[/?#].*$/, "") // path, query, fragment
    .replace(/^[^@]*@/, "") // credentials
  return host || "localhost:3000"
}

export function getRootDomain() {
  return normalizeRootDomain(process.env.NEXT_PUBLIC_ROOT_DOMAIN)
}

/** Hosts where `?tenant=slug` (remembered in a cookie) picks the tenant. */
export function allowsTenantFallback(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".vercel.app")
  )
}

export type SiteResolution =
  | { kind: "platform" }
  /** `site` is a tenant slug, or a full hostname for a custom domain. */
  | {
      kind: "tenant"
      site: string
      via: "subdomain" | "custom-domain" | "fallback"
    }

export function resolveSite(input: {
  host: string | null
  rootDomain: string
  /** Value of `?tenant=`; leave undefined when the param is absent. */
  queryTenant?: string | null
  cookieTenant?: string | null
}): SiteResolution {
  const hostname = stripPort(input.host ?? "")
  const root = stripPort(input.rootDomain)
  if (!hostname) return { kind: "platform" }

  const fallback = (): SiteResolution => {
    if (!allowsTenantFallback(hostname)) return { kind: "platform" }
    // An explicit `?tenant=` wins over the cookie. That includes an empty or
    // invalid one, which means "back to the platform site".
    const candidate =
      input.queryTenant !== undefined ? input.queryTenant : input.cookieTenant
    const slug = candidate?.trim().toLowerCase()
    return slug && isValidSlug(slug)
      ? { kind: "tenant", site: slug, via: "fallback" }
      : { kind: "platform" }
  }

  if (hostname === root || hostname === `www.${root}`) return fallback()

  if (hostname.endsWith(`.${root}`)) {
    const sub = hostname.slice(0, -(root.length + 1))
    return isValidSlug(sub)
      ? { kind: "tenant", site: sub, via: "subdomain" }
      : { kind: "platform" }
  }

  // Preview deployments (project-git-branch.vercel.app) are never custom domains.
  if (allowsTenantFallback(hostname)) return fallback()

  return isValidHostname(hostname)
    ? { kind: "tenant", site: hostname, via: "custom-domain" }
    : { kind: "platform" }
}

/** A `site` key containing a dot is a custom domain, otherwise a tenant slug. */
export function isCustomDomainSite(site: string) {
  return site.includes(".")
}

/** Absolute URL of a tenant's workspace. */
export function tenantUrl(
  tenant: {
    slug: string
    customDomain?: string | null
    domainVerified?: boolean
  },
  path = "/",
  rootDomain = getRootDomain()
) {
  const rootHostname = stripPort(rootDomain)
  const local = rootHostname === "localhost" || rootHostname === "127.0.0.1"
  const protocol = local ? "http" : "https"
  if (tenant.customDomain && tenant.domainVerified) {
    return `https://${tenant.customDomain}${path}`
  }
  // No wildcard subdomains on *.vercel.app or a bare IP: use the query fallback.
  if (rootHostname.endsWith(".vercel.app") || rootHostname === "127.0.0.1") {
    const url = new URL(`${protocol}://${rootDomain}${path}`)
    url.searchParams.set("tenant", tenant.slug)
    return url.toString()
  }
  return `${protocol}://${tenant.slug}.${rootDomain}${path}`
}
