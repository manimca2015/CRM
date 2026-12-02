import { getSessionCookie } from "better-auth/cookies"
import { NextResponse, type NextRequest } from "next/server"
import {
  SITE_HEADER,
  TENANT_COOKIE,
  getRootDomain,
  getTenantRouting,
  isPlatformPath,
  resolveSite,
} from "@/lib/tenant-routing"

// White-label routing (Next.js 16 names this file proxy.ts; it was middleware.ts).
// Resolves the tenant from the Host header (subdomain or custom domain), or
// from `?tenant=` on localhost / *.vercel.app (and on the root domain when
// NEXT_PUBLIC_TENANT_ROUTING=query), then:
//   - forwards the result to the app in the `x-site` request header, and
//   - rewrites page requests to the internal `/sites/[site]/...` tree.
// This is string work only. Whether the tenant exists and whether the user may
// see it is decided next to the data (lib/tenant.ts).
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl

  // The internal tree is never addressable directly.
  if (pathname === "/sites" || pathname.startsWith("/sites/")) {
    return new NextResponse(null, { status: 404 })
  }

  const hasQueryTenant = searchParams.has("tenant")
  const rootDomain = getRootDomain()
  const resolved = resolveSite({
    host: request.headers.get("host"),
    rootDomain,
    queryTenant: hasQueryTenant ? searchParams.get("tenant") : undefined,
    cookieTenant: request.cookies.get(TENANT_COOKIE)?.value,
    queryRouting: getTenantRouting(rootDomain) === "query",
  })
  // A remembered `?tenant=` must not swallow the platform's own pages
  // (create a workspace, platform admin): those stay the platform's.
  const resolution =
    resolved.kind === "tenant" && resolved.via === "fallback" && isPlatformPath(pathname)
      ? ({ kind: "platform" } as const)
      : resolved

  // Never trust a client-supplied tenant header.
  const headers = new Headers(request.headers)
  headers.delete(SITE_HEADER)

  let response: NextResponse
  if (resolution.kind === "tenant") {
    headers.set(SITE_HEADER, resolution.site)
    if (pathname.startsWith("/api/")) {
      response = NextResponse.next({ request: { headers } })
    } else if (!isPublicTenantPath(pathname) && !getSessionCookie(request)) {
      // Optimistic check only (cookie presence, no database): sends signed-out
      // visitors to the tenant's login with a real redirect. The actual
      // session + membership check happens in requireTenantContext().
      const login = request.nextUrl.clone()
      login.pathname = "/login"
      login.search = ""
      if (pathname !== "/") {
        login.searchParams.set("next", pathname + request.nextUrl.search)
      }
      if (resolution.via === "fallback") login.searchParams.set("tenant", resolution.site)
      response = NextResponse.redirect(login)
    } else {
      const url = request.nextUrl.clone()
      url.pathname = `/sites/${resolution.site}${pathname === "/" ? "" : pathname}`
      response = NextResponse.rewrite(url, { request: { headers } })
    }
  } else {
    response = NextResponse.next({ request: { headers } })
  }

  if (hasQueryTenant) {
    if (resolved.kind === "tenant" && resolved.via === "fallback") {
      const site = resolved.site
      response.cookies.set(TENANT_COOKIE, site, {
        httpOnly: true,
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      })
    } else {
      response.cookies.delete(TENANT_COOKIE)
    }
  }

  return response
}

/** Tenant pages a signed-out visitor may open. */
const PUBLIC_TENANT_PATHS = ["/login", "/reset-password", "/invite", "/no-access"]

function isPublicTenantPath(pathname: string) {
  return PUBLIC_TENANT_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  )
}

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|css|js|map|txt|xml|woff2?)$).*)",
  ],
}
