"use server"

import { and, count, eq, gt, isNull, lte, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { invitations, tenantMembers, users } from "@/db/schema"
import { lockTenantRow, type TenantRow } from "@/features/settings/tenant-row"
import { ActionError, runTenantAction } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { emailConfigured, sendEmail } from "@/lib/email"
import { INVITE_TTL_MS, createInviteToken } from "@/lib/invite-token"
import {
  ROLES,
  ROLE_LABELS,
  assignableRoles,
  canManageMember,
  type MemberRole,
} from "@/lib/permissions"
import { limitMessage, withinLimit } from "@/lib/plans"
import { tenantUrl } from "@/lib/tenant-routing"
import { leavesWithoutOwner } from "./owner-rule"

// Team management. Everything here needs members.manage; what an actor may do
// to whom is further limited by assignableRoles / canManageMember.

export type InviteDelivery = {
  /** True when the invitation email was handed to the mail provider. */
  emailed: boolean
  /** The link, returned only when it could not be emailed, to copy by hand. */
  inviteUrl: string | null
  notice: string | null
}

const roleSchema = z.enum(ROLES)

const openInvite = and(isNull(invitations.acceptedAt), isNull(invitations.revokedAt))

/** Seats in use: members plus invitations that can still be accepted. */
async function seatsUsed(ctx: TenantContext, tx: Tx) {
  const [{ members }] = await tx
    .select({ members: count() })
    .from(tenantMembers)
    .where(eq(tenantMembers.tenantId, ctx.tenant.id))
  const [{ pending }] = await tx
    .select({ pending: count() })
    .from(invitations)
    .where(
      and(eq(invitations.tenantId, ctx.tenant.id), openInvite, gt(invitations.expiresAt, new Date()))
    )
  return members + pending
}

function assertSeatAvailable(tenant: TenantRow, used: number) {
  if (!withinLimit(tenant.subscription, "users", used)) {
    throw new ActionError(
      `Every seat is taken (members and pending invitations both count). ${limitMessage(tenant.subscription, "users")}`
    )
  }
}

async function deliver(
  ctx: TenantContext,
  tenant: TenantRow,
  invite: { email: string; role: MemberRole; token: string }
): Promise<InviteDelivery> {
  const inviteUrl = tenantUrl(
    { ...tenant, domainVerified: tenant.settings.domain?.verified },
    `/invite/${invite.token}`
  )

  if (!emailConfigured()) {
    return {
      emailed: false,
      inviteUrl,
      notice: "Email is not configured, so nothing was sent. Copy the link and share it yourself.",
    }
  }

  try {
    await sendEmail({
      to: invite.email,
      subject: `You're invited to ${tenant.name}`,
      tenant,
      content: {
        heading: `Join ${tenant.name}`,
        paragraphs: [
          `${ctx.user.name} invited you to join ${tenant.name} as ${ROLE_LABELS[invite.role]}.`,
        ],
        cta: { label: "Accept invitation", url: inviteUrl },
        note: "This invitation expires in 7 days. If you were not expecting it, you can ignore this email.",
      },
    })
    return { emailed: true, inviteUrl: null, notice: null }
  } catch {
    // The invitation exists; only the email failed. Do not log the link.
    console.error("[team] invitation email could not be sent")
    return {
      emailed: false,
      inviteUrl,
      notice: "The invitation was created, but the email could not be sent. Copy the link and share it yourself.",
    }
  }
}

export async function inviteMemberAction(raw: unknown) {
  return runTenantAction(
    {
      schema: z.object({
        email: z.email("Enter a valid email address.").max(254),
        role: roleSchema,
      }),
      raw:
        raw && typeof raw === "object" && "email" in raw && typeof raw.email === "string"
          ? { ...raw, email: raw.email.trim().toLowerCase() }
          : raw,
      permission: "members.manage",
    },
    async ({ email, role }, ctx): Promise<InviteDelivery> => {
      if (!assignableRoles(ctx.role).includes(role)) {
        throw new ActionError(`Your role cannot invite someone as ${ROLE_LABELS[role]}.`)
      }

      const { token, tokenHash } = createInviteToken()
      const tenant = await ctx.db(async (tx) => {
        // Locking the tenant row serializes seat checks across concurrent invites.
        const row = await lockTenantRow(ctx, tx)

        const [member] = await tx
          .select({ id: tenantMembers.id })
          .from(tenantMembers)
          .innerJoin(users, eq(users.id, tenantMembers.userId))
          .where(
            and(eq(tenantMembers.tenantId, ctx.tenant.id), eq(sql`lower(${users.email})`, email))
          )
          .limit(1)
        if (member) throw new ActionError(`${email} is already a member of this workspace.`)

        const sameEmail = and(
          eq(invitations.tenantId, ctx.tenant.id),
          eq(sql`lower(${invitations.email})`, email),
          openInvite
        )
        const [pending] = await tx
          .select({ id: invitations.id })
          .from(invitations)
          .where(and(sameEmail, gt(invitations.expiresAt, new Date())))
          .limit(1)
        if (pending) {
          throw new ActionError(
            `${email} already has a pending invitation. Resend or revoke it below.`
          )
        }

        assertSeatAvailable(row, await seatsUsed(ctx, tx))

        // Clear out expired invitations to the same address.
        await tx
          .update(invitations)
          .set({ revokedAt: new Date() })
          .where(and(sameEmail, lte(invitations.expiresAt, new Date())))

        await tx.insert(invitations).values({
          tenantId: ctx.tenant.id,
          email,
          role,
          tokenHash,
          invitedBy: ctx.user.id,
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        })
        return row
      })

      revalidatePath("/settings/team")
      return deliver(ctx, tenant, { email, role, token })
    }
  )
}

/** Issues a fresh link for an open invitation; the previous link stops working. */
export async function resendInviteAction(raw: unknown) {
  return runTenantAction(
    { schema: z.object({ id: z.uuid() }), raw, permission: "members.manage" },
    async ({ id }, ctx): Promise<InviteDelivery> => {
      const { token, tokenHash } = createInviteToken()
      const { tenant, invite } = await ctx.db(async (tx) => {
        const row = await lockTenantRow(ctx, tx)
        const [current] = await tx
          .select({
            email: invitations.email,
            role: invitations.role,
            expiresAt: invitations.expiresAt,
          })
          .from(invitations)
          .where(and(eq(invitations.id, id), eq(invitations.tenantId, ctx.tenant.id), openInvite))
          .for("update")
        if (!current) throw new ActionError("That invitation is no longer pending.")
        if (!assignableRoles(ctx.role).includes(current.role)) {
          throw new ActionError(
            `Your role cannot manage a ${ROLE_LABELS[current.role]} invitation.`
          )
        }
        // An expired invitation was not holding a seat; reviving it needs one.
        if (current.expiresAt <= new Date()) assertSeatAvailable(row, await seatsUsed(ctx, tx))

        await tx
          .update(invitations)
          .set({ tokenHash, expiresAt: new Date(Date.now() + INVITE_TTL_MS) })
          .where(and(eq(invitations.id, id), eq(invitations.tenantId, ctx.tenant.id)))
        return { tenant: row, invite: current }
      })

      revalidatePath("/settings/team")
      return deliver(ctx, tenant, { email: invite.email, role: invite.role, token })
    }
  )
}

export async function revokeInviteAction(raw: unknown) {
  return runTenantAction(
    { schema: z.object({ id: z.uuid() }), raw, permission: "members.manage" },
    async ({ id }, ctx) => {
      await ctx.db(async (tx) => {
        const target = and(
          eq(invitations.id, id),
          eq(invitations.tenantId, ctx.tenant.id),
          openInvite
        )
        const [current] = await tx
          .select({ role: invitations.role })
          .from(invitations)
          .where(target)
          .for("update")
        if (!current) throw new ActionError("That invitation is no longer pending.")
        if (!assignableRoles(ctx.role).includes(current.role)) {
          throw new ActionError(
            `Your role cannot manage a ${ROLE_LABELS[current.role]} invitation.`
          )
        }
        await tx.update(invitations).set({ revokedAt: new Date() }).where(target)
      })
      revalidatePath("/settings/team")
    }
  )
}

/**
 * The tenant's memberships, locked, plus the actor's and target's rows. Both
 * roles are read here rather than trusted from the request, so two admins
 * acting at once see each other's changes.
 */
async function lockMembers(ctx: TenantContext, tx: Tx, memberId: string) {
  const members = await tx
    .select({ id: tenantMembers.id, userId: tenantMembers.userId, role: tenantMembers.role })
    .from(tenantMembers)
    .where(eq(tenantMembers.tenantId, ctx.tenant.id))
    .for("update")
  const actor = members.find((member) => member.userId === ctx.user.id)
  if (!actor || !assignableRoles(actor.role).length) {
    throw new ActionError("You don't have permission to do that.")
  }
  const target = members.find((member) => member.id === memberId)
  if (!target) throw new ActionError("That person is no longer a member.")
  if (!canManageMember(actor.role, target.role)) {
    throw new ActionError(`Your role cannot manage a ${ROLE_LABELS[target.role]}.`)
  }
  return { members, actor, target }
}

const LAST_OWNER = "A workspace needs at least one owner. Make someone else an owner first."

export async function changeMemberRoleAction(raw: unknown) {
  return runTenantAction(
    {
      schema: z.object({ memberId: z.uuid(), role: roleSchema }),
      raw,
      permission: "members.manage",
    },
    async ({ memberId, role }, ctx) => {
      await ctx.db(async (tx) => {
        const { members, actor, target } = await lockMembers(ctx, tx, memberId)
        if (!assignableRoles(actor.role).includes(role)) {
          throw new ActionError(`Your role cannot make someone ${ROLE_LABELS[role]}.`)
        }
        if (target.role === role) return
        if (leavesWithoutOwner(members, memberId, role)) throw new ActionError(LAST_OWNER)
        await tx
          .update(tenantMembers)
          .set({ role })
          .where(and(eq(tenantMembers.id, memberId), eq(tenantMembers.tenantId, ctx.tenant.id)))
      })
      revalidatePath("/", "layout")
    }
  )
}

/** Removes the membership only. The person's account and records stay. */
export async function removeMemberAction(raw: unknown) {
  return runTenantAction(
    { schema: z.object({ memberId: z.uuid() }), raw, permission: "members.manage" },
    async ({ memberId }, ctx) => {
      const removedSelf = await ctx.db(async (tx) => {
        const { members, target } = await lockMembers(ctx, tx, memberId)
        if (leavesWithoutOwner(members, memberId, null)) throw new ActionError(LAST_OWNER)
        await tx
          .delete(tenantMembers)
          .where(and(eq(tenantMembers.id, memberId), eq(tenantMembers.tenantId, ctx.tenant.id)))
        return target.userId === ctx.user.id
      })
      revalidatePath("/", "layout")
      return { removedSelf }
    }
  )
}
