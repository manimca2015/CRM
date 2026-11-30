import { toNextJsHandler } from "better-auth/next-js"
import { getAuthForSite } from "@/lib/auth"
import { getTenantBySite } from "@/lib/tenant"
import { SITE_HEADER } from "@/lib/tenant-routing"

/**
 * Auth runs on whatever host the visitor is on, so a tenant signs in on its
 * own domain. Hosts that resolve to a tenant we do not know get a 404: an
 * arbitrary Host header must not be able to mint sign-in links or sessions.
 */
async function handle(request: Request) {
  const site = request.headers.get(SITE_HEADER)
  if (site && !(await getTenantBySite(site))) {
    return new Response("Not found", { status: 404 })
  }
  const auth = await getAuthForSite(site)
  if (!auth) return new Response("Not found", { status: 404 })

  const handlers = toNextJsHandler(auth)
  return request.method === "GET" ? handlers.GET(request) : handlers.POST(request)
}

export { handle as GET, handle as POST }
