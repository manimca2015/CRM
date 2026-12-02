"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { fail, type ActionResult } from "@/lib/action"
import { getTenantBySite } from "@/lib/tenant"
import { isValidSlug, tenantUrl } from "@/lib/tenant-routing"

const schema = z.object({ workspace: z.string().trim().min(1).max(200) })

/**
 * Pulls a workspace slug out of whatever the visitor typed: the bare name
 * ("acme"), its address ("acme.yourcrm.com") or a pasted link
 * ("https://app.vercel.app/login?tenant=acme").
 */
function slugFrom(input: string) {
  const value = input.trim().toLowerCase()
  const fromQuery = /[?&]tenant=([a-z0-9-]+)/.exec(value)?.[1]
  if (fromQuery) return fromQuery
  return value
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "") // scheme
    .replace(/[/?#].*$/, "") // path, query
    .split(".")[0]
}

/**
 * "Sign in" on the platform site: sends the visitor to their own workspace's
 * login page. Workspaces live on their own address, so the platform site has
 * no login of its own for members.
 */
export async function findWorkspaceAction(raw: unknown): Promise<ActionResult> {
  const parsed = schema.safeParse(raw)
  const slug = parsed.success ? slugFrom(parsed.data.workspace) : ""
  const tenant = slug && isValidSlug(slug) ? await getTenantBySite(slug) : null
  if (!tenant) {
    return fail("We couldn't find a workspace with that name. Check the spelling, or ask your admin for the link.")
  }
  redirect(
    tenantUrl({ ...tenant, domainVerified: tenant.settings.domain?.verified }, "/login")
  )
}
