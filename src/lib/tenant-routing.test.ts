import { describe, expect, it } from "vitest"
import {
  getTenantRouting,
  isPlatformPath,
  isValidSlug,
  normalizeRootDomain,
  resolveSite,
  tenantUrl,
} from "./tenant-routing"

const root = "yourcrm.com"

describe("resolveSite", () => {
  it("treats the root domain and www as the platform", () => {
    expect(resolveSite({ host: "yourcrm.com", rootDomain: root })).toEqual({ kind: "platform" })
    expect(resolveSite({ host: "www.yourcrm.com", rootDomain: root })).toEqual({ kind: "platform" })
  })

  it("resolves a tenant subdomain to its slug", () => {
    expect(resolveSite({ host: "acme.yourcrm.com", rootDomain: root })).toEqual({
      kind: "tenant",
      site: "acme",
      via: "subdomain",
    })
  })

  it("ignores ports and case", () => {
    expect(resolveSite({ host: "Acme.localhost:3000", rootDomain: "localhost:3000" })).toEqual({
      kind: "tenant",
      site: "acme",
      via: "subdomain",
    })
  })

  it("resolves any other hostname as a custom domain", () => {
    expect(resolveSite({ host: "crm.client.com", rootDomain: root })).toEqual({
      kind: "tenant",
      site: "crm.client.com",
      via: "custom-domain",
    })
  })

  it("does not treat reserved or nested subdomains as tenants", () => {
    expect(resolveSite({ host: "api.yourcrm.com", rootDomain: root })).toEqual({ kind: "platform" })
    expect(resolveSite({ host: "a.b.yourcrm.com", rootDomain: root })).toEqual({ kind: "platform" })
  })

  it("uses ?tenant= on *.vercel.app and localhost", () => {
    expect(
      resolveSite({ host: "myapp.vercel.app", rootDomain: "myapp.vercel.app", queryTenant: "demo-org" })
    ).toEqual({ kind: "tenant", site: "demo-org", via: "fallback" })
    expect(
      resolveSite({ host: "myapp-git-feature.vercel.app", rootDomain: "myapp.vercel.app", queryTenant: "demo-org" })
    ).toEqual({ kind: "tenant", site: "demo-org", via: "fallback" })
    expect(
      resolveSite({ host: "localhost:3000", rootDomain: "localhost:3000", cookieTenant: "demo-org" })
    ).toEqual({ kind: "tenant", site: "demo-org", via: "fallback" })
  })

  it("never honors ?tenant= on a production domain", () => {
    expect(resolveSite({ host: "yourcrm.com", rootDomain: root, queryTenant: "acme" })).toEqual({
      kind: "platform",
    })
    expect(
      resolveSite({ host: "crm.client.com", rootDomain: root, queryTenant: "acme" })
    ).toMatchObject({ site: "crm.client.com" })
  })

  it("lets an explicit empty ?tenant= override the remembered cookie", () => {
    expect(
      resolveSite({ host: "localhost:3000", rootDomain: "localhost:3000", queryTenant: "", cookieTenant: "acme" })
    ).toEqual({ kind: "platform" })
  })

  it("rejects slugs that could escape the rewrite path", () => {
    for (const bad of ["../admin", "a/b", "A_B", "-acme", "x", "acme."]) {
      expect(
        resolveSite({ host: "localhost", rootDomain: "localhost", queryTenant: bad })
      ).toEqual({ kind: "platform" })
    }
  })

  it("treats a missing or malformed host as the platform", () => {
    expect(resolveSite({ host: null, rootDomain: root })).toEqual({ kind: "platform" })
    expect(resolveSite({ host: "not a host", rootDomain: root })).toEqual({ kind: "platform" })
  })
})

describe("isValidSlug", () => {
  it("accepts lowercase alphanumerics and inner hyphens", () => {
    expect(isValidSlug("acme")).toBe(true)
    expect(isValidSlug("demo-org-2")).toBe(true)
  })
  it("rejects reserved names", () => {
    expect(isValidSlug("www")).toBe(false)
    expect(isValidSlug("admin")).toBe(false)
  })
})

describe("tenantUrl", () => {
  it("uses the subdomain by default", () => {
    expect(tenantUrl({ slug: "acme" }, "/login", "yourcrm.com")).toBe("https://acme.yourcrm.com/login")
    expect(tenantUrl({ slug: "acme" }, "/login", "localhost:3000")).toBe("http://acme.localhost:3000/login")
  })
  it("uses the query fallback on vercel.app", () => {
    expect(tenantUrl({ slug: "acme" }, "/login", "myapp.vercel.app")).toBe(
      "https://myapp.vercel.app/login?tenant=acme"
    )
  })
  it("uses a custom domain only once verified", () => {
    const tenant = { slug: "acme", customDomain: "crm.client.com" }
    expect(tenantUrl(tenant, "/", "yourcrm.com")).toBe("https://acme.yourcrm.com/")
    expect(tenantUrl({ ...tenant, domainVerified: true }, "/", "yourcrm.com")).toBe("https://crm.client.com/")
  })
})

describe("normalizeRootDomain", () => {
  it("keeps a bare host, with or without a port", () => {
    expect(normalizeRootDomain("yourcrm.com")).toBe("yourcrm.com")
    expect(normalizeRootDomain("localhost:3000")).toBe("localhost:3000")
  })

  it("strips a pasted scheme, trailing slash, path and stray whitespace", () => {
    expect(normalizeRootDomain("https://crm-fawn-omega-54.vercel.app")).toBe("crm-fawn-omega-54.vercel.app")
    expect(normalizeRootDomain(" HTTPS://YourCRM.com/ ")).toBe("yourcrm.com")
    expect(normalizeRootDomain("http://localhost:3000/login?x=1#top")).toBe("localhost:3000")
    expect(normalizeRootDomain("yourcrm.com/")).toBe("yourcrm.com")
  })

  it("falls back to localhost when unset or empty", () => {
    expect(normalizeRootDomain(undefined)).toBe("localhost:3000")
    expect(normalizeRootDomain("")).toBe("localhost:3000")
    expect(normalizeRootDomain("https://")).toBe("localhost:3000")
  })

  it("yields a workspace URL with a single scheme", () => {
    const root = normalizeRootDomain("https://crm-fawn-omega-54.vercel.app")
    expect(tenantUrl({ slug: "wezigns" }, "/login", root)).toBe(
      "https://crm-fawn-omega-54.vercel.app/login?tenant=wezigns"
    )
  })
})

describe("query routing on a production root domain", () => {
  const root = "app.wezigns.in"

  it("honors ?tenant= and the remembered cookie on the root domain when enabled", () => {
    expect(resolveSite({ host: root, rootDomain: root, queryTenant: "wezads", queryRouting: true })).toEqual({
      kind: "tenant",
      site: "wezads",
      via: "fallback",
    })
    expect(resolveSite({ host: root, rootDomain: root, cookieTenant: "wezads", queryRouting: true })).toEqual({
      kind: "tenant",
      site: "wezads",
      via: "fallback",
    })
  })

  it("stays the platform site with no tenant, or an explicit empty one", () => {
    expect(resolveSite({ host: root, rootDomain: root, queryRouting: true })).toEqual({ kind: "platform" })
    expect(
      resolveSite({ host: root, rootDomain: root, queryTenant: "", cookieTenant: "wezads", queryRouting: true })
    ).toEqual({ kind: "platform" })
  })

  it("still ignores ?tenant= on the root domain when not enabled", () => {
    expect(resolveSite({ host: root, rootDomain: root, queryTenant: "wezads" })).toEqual({ kind: "platform" })
    expect(resolveSite({ host: root, rootDomain: root, queryTenant: "wezads", queryRouting: false })).toEqual({
      kind: "platform",
    })
  })

  it("never lets ?tenant= switch workspaces on a customer's custom domain", () => {
    expect(
      resolveSite({ host: "crm.client.com", rootDomain: root, queryTenant: "wezads", queryRouting: true })
    ).toEqual({ kind: "tenant", site: "crm.client.com", via: "custom-domain" })
  })

  it("builds workspace links with ?tenant= instead of a subdomain", () => {
    expect(tenantUrl({ slug: "wezads" }, "/login?email=a%40b.c", root, "query")).toBe(
      "https://app.wezigns.in/login?email=a%40b.c&tenant=wezads"
    )
    expect(tenantUrl({ slug: "wezads" }, "/login", root, "subdomain")).toBe("https://wezads.app.wezigns.in/login")
    // A verified custom domain still wins.
    expect(
      tenantUrl({ slug: "wezads", customDomain: "crm.client.com", domainVerified: true }, "/", root, "query")
    ).toBe("https://crm.client.com/")
  })

  it("defaults to query on vercel.app and subdomain on a real domain", () => {
    const saved = process.env.NEXT_PUBLIC_TENANT_ROUTING
    delete process.env.NEXT_PUBLIC_TENANT_ROUTING
    expect(getTenantRouting("myapp.vercel.app")).toBe("query")
    expect(getTenantRouting("yourcrm.com")).toBe("subdomain")
    expect(getTenantRouting("localhost:3000")).toBe("subdomain")
    process.env.NEXT_PUBLIC_TENANT_ROUTING = " Query "
    expect(getTenantRouting("yourcrm.com")).toBe("query")
    process.env.NEXT_PUBLIC_TENANT_ROUTING = "nonsense"
    expect(getTenantRouting("yourcrm.com")).toBe("subdomain")
    if (saved === undefined) delete process.env.NEXT_PUBLIC_TENANT_ROUTING
    else process.env.NEXT_PUBLIC_TENANT_ROUTING = saved
  })

  it("keeps the platform's own pages out of a remembered workspace", () => {
    for (const path of ["/signup", "/signin", "/admin", "/admin/tenants", "/privacy", "/terms"]) expect(isPlatformPath(path)).toBe(true)
    for (const path of ["/", "/login", "/dashboard", "/signupx", "/administrator"]) expect(isPlatformPath(path)).toBe(false)
  })
})
