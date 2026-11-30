import type { NextRequest } from "next/server"
import { unstable_rethrow } from "next/navigation"
import { getTenantContext } from "@/lib/context"
import { searchRecords } from "@/features/search/search"
import { normalizeSearchInput } from "@/features/search/tsquery"

const NO_STORE = { "Cache-Control": "no-store" }

/**
 * GET /api/search?q=… → `{ contacts, companies, deals }` for the command palette.
 * Answers 401 JSON (no redirect) when there is no session or membership.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext()
    if (!ctx) {
      return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
    }

    // normalizeSearchInput caps the length before anything else looks at it.
    const q = normalizeSearchInput(request.nextUrl.searchParams.get("q"))
    const results = await searchRecords(ctx, q)
    return Response.json(results, { headers: NO_STORE })
  } catch (error) {
    // notFound() for an unknown host, and prerender bail-outs, must propagate.
    unstable_rethrow(error)
    console.error("[search]", error)
    return Response.json({ error: "Search failed" }, { status: 500, headers: NO_STORE })
  }
}
