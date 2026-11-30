import "server-only"

import { and, count, eq, gt, isNull } from "drizzle-orm"
import { invitations, tenantMembers } from "@/db/schema"
import { db } from "@/lib/db"
import { hashInviteToken, verifyInviteToken } from "@/lib/invite-token"
import { limitMessage, withinLimit } from "@/lib/plans"
import type { PublicTenant } from "@/lib/tenant"

// Invitation lookups/acceptance. These run on the system connection because
// the invitee is, by definition, not a member of the tenant yet.

export type PendingInvite = {
  id: string
  tenantId: string
  email: string
  role: (typeof invitations.$inferSelect)["role"]
  expiresAt: Date
}

/** The open (unaccepted, unrevoked, unexpired) invite for a token, scoped to one tenant. */
export async function findPendingInvite(
  token: string,
  tenantId: string
): Promise<PendingInvite | null> {
  // Signature check first: forged tokens never reach the database.
  if (!verifyInviteToken(token)) return null

  const [invite] = await db
    .select({
      id: invitations.id,
      tenantId: invitations.tenantId,
      email: invitations.email,
      role: invitations.role,
      expiresAt: invitations.expiresAt,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.tokenHash, hashInviteToken(token)),
        eq(invitations.tenantId, tenantId),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, new Date())
      )
    )
    .limit(1)

  return invite ?? null
}

export type AcceptInviteResult =
  | { ok: true }
  | { ok: false; error: string }

/**
 * Adds `user` to the tenant with the invited role and burns the invite.
 * The invite is bound to an email address: only that account can use it.
 */
export async function acceptInvite(
  token: string,
  tenant: PublicTenant,
  user: { id: string; email: string }
): Promise<AcceptInviteResult> {
  const invite = await findPendingInvite(token, tenant.id)
  if (!invite) {
    return { ok: false, error: "This invitation is invalid, expired, or already used." }
  }
  if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
    return {
      ok: false,
      error: `This invitation was sent to ${invite.email}. Sign in with that address to accept it.`,
    }
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: tenantMembers.id })
      .from(tenantMembers)
      .where(and(eq(tenantMembers.tenantId, tenant.id), eq(tenantMembers.userId, user.id)))
      .limit(1)

    if (!existing) {
      const [{ members }] = await tx
        .select({ members: count() })
        .from(tenantMembers)
        .where(eq(tenantMembers.tenantId, tenant.id))
      if (!withinLimit(tenant.subscription, "users", members)) {
        return {
          ok: false as const,
          error: `This workspace has no free seats. ${limitMessage(tenant.subscription, "users")}`,
        }
      }
    }

    // Burn the invite before granting access. The conditional update means
    // two concurrent accepts cannot both win, and nothing has been written
    // yet if this one lost.
    const burned = await tx
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(
        and(
          eq(invitations.id, invite.id),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt)
        )
      )
      .returning({ id: invitations.id })
    if (burned.length === 0) {
      return {
        ok: false as const,
        error: "This invitation is invalid, expired, or already used.",
      }
    }

    if (!existing) {
      await tx.insert(tenantMembers).values({
        tenantId: tenant.id,
        userId: user.id,
        role: invite.role,
      })
    }
    return { ok: true as const }
  })
}
