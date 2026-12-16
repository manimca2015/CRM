import "server-only"

import { and, eq } from "drizzle-orm"
import { headers } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { connection } from "next/server"
import { cache } from "react"
import { tenantMembers } from "@/db/schema"
import { getAuth } from "@/lib/auth"
import { db, withTenantDb, type Tx } from "@/lib/db"
import { can, recordScope, type MemberRole, type Permission } from "@/lib/permissions"
import { getTenantBySite, type PublicTenant } from "@/lib/tenant"
import { SITE_HEADER } from "@/lib/tenant-routing"

// The Data Access Layer entry point. Every page, Server Action and Route
// Handler that touches tenant data starts from `requireTenantContext()` (or
// `requirePermission()`), which proves: the host maps to a real tenant, the
// request has a valid session, and that user is a member of that tenant.

export type SessionUser = {
  id: string
  name: string
  email: string
  image: string | null
}

export type TenantContext = {
  tenant: PublicTenant
  user: SessionUser
  role: MemberRole
  /** Record visibility bound into the DB session: reps default to "own". */
  scope: "all" | "own"
  /** Runs queries as this user inside this tenant, under row-level security. */
  db: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>
}

/** The tenant key the proxy resolved for this request, if any. */
export const getSite = cache(async () => (await headers()).get(SITE_HEADER))

/** The tenant for this host. 404s when the host is not a tenant. */
export const getCurrentTenant = cache(async (): Promise<PublicTenant> => {
  const site = await getSite()
  const tenant = site ? await getTenantBySite(site) : null
  if (!tenant) notFound()
  return tenant
})

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await (await getAuth()).api.getSession({ headers: await headers() })
  if (!session?.user) return null
  const { id, name, email, image } = session.user
  return { id, name: name || email, email, image: image ?? null }
})

export async function getMembershipRole(
  tenantId: string,
  userId: string
): Promise<MemberRole | null> {
  const [member] = await db
    .select({ role: tenantMembers.role })
    .from(tenantMembers)
    .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, userId)))
    .limit(1)
  return member?.role ?? null
}

type ContextState =
  | { status: "ok"; ctx: TenantContext }
  | { status: "signed-out"; tenant: PublicTenant }
  | { status: "not-a-member"; tenant: PublicTenant; user: SessionUser }

const loadContext = cache(async (): Promise<ContextState> => {
  const tenant = await getCurrentTenant()
  // Wait for the real request before touching the database. Opening a fresh
  // pooled connection starts a WebSocket, whose handshake calls
  // crypto.randomBytes synchronously; during a prerender Next.js rejects that
  // as an unstable value ("blocking-prerender-random").
  await connection()
  const user = await getSessionUser()
  if (!user) return { status: "signed-out", tenant }

  const role = await getMembershipRole(tenant.id, user.id)
  if (!role) return { status: "not-a-member", tenant, user }

  const scope = recordScope(role, tenant.settings.repVisibility)
  return {
    status: "ok",
    ctx: {
      tenant,
      user,
      role,
      scope,
      db: (fn) => withTenantDb({ tenantId: tenant.id, userId: user.id, scope }, fn),
    },
  }
})

/** Context if the visitor is a signed-in member of this tenant, else null. */
export async function getTenantContext(): Promise<TenantContext | null> {
  const state = await loadContext()
  return state.status === "ok" ? state.ctx : null
}

/**
 * Context for a signed-in member of the current tenant. Redirects to the
 * tenant's login page when signed out and to /no-access for non-members.
 */
export async function requireTenantContext(): Promise<TenantContext> {
  const state = await loadContext()
  if (state.status === "signed-out") redirect("/login")
  if (state.status === "not-a-member") redirect("/no-access")
  return state.ctx
}

/** Like requireTenantContext, and 404s if the member's role lacks `permission`. */
export async function requirePermission(permission: Permission): Promise<TenantContext> {
  const ctx = await requireTenantContext()
  if (!can(ctx.role, permission)) notFound()
  return ctx
}

const superAdminEmails = () =>
  (process.env.SUPER_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)

export function isSuperAdmin(user: Pick<SessionUser, "email"> | null) {
  return Boolean(user && superAdminEmails().includes(user.email.toLowerCase()))
}
