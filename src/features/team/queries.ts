import "server-only"

import { and, asc, desc, eq, isNull } from "drizzle-orm"
import { invitations, tenantMembers, users } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import type { MemberRole } from "@/lib/permissions"

export type TeamMember = {
  /** Membership id (not the user id). */
  id: string
  userId: string
  name: string
  email: string
  role: MemberRole
  joinedAt: Date
}

export type TeamInvite = {
  id: string
  email: string
  role: MemberRole
  expiresAt: Date
  createdAt: Date
}

export async function listTeam(ctx: TenantContext) {
  return ctx.db(async (tx) => {
    const memberRows = await tx
      .select({
        id: tenantMembers.id,
        userId: users.id,
        name: users.name,
        email: users.email,
        role: tenantMembers.role,
        joinedAt: tenantMembers.createdAt,
      })
      .from(tenantMembers)
      .innerJoin(users, eq(users.id, tenantMembers.userId))
      .where(eq(tenantMembers.tenantId, ctx.tenant.id))
      .orderBy(asc(tenantMembers.createdAt))

    // Open invites, including expired ones (they can be resent or cleared).
    const invites: TeamInvite[] = await tx
      .select({
        id: invitations.id,
        email: invitations.email,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .where(
        and(
          eq(invitations.tenantId, ctx.tenant.id),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt)
        )
      )
      .orderBy(desc(invitations.createdAt))

    const members: TeamMember[] = memberRows.map((row) => ({
      ...row,
      name: row.name || row.email,
    }))
    return { members, invites }
  })
}
