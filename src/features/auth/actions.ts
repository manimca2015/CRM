"use server"

import { headers } from "next/headers"
import { redirect, unstable_rethrow } from "next/navigation"
import { z } from "zod"
import { acceptInvite, findPendingInvite } from "@/features/team/invites"
import { fail, zodFieldErrors, type ActionResult } from "@/lib/action"
import { getAuth } from "@/lib/auth"
import { getCurrentTenant, getSessionUser } from "@/lib/context"

const tokenSchema = z.string().min(20).max(200)

/** Signed-in invitee joins the workspace. */
export async function acceptInviteAction(rawToken: unknown): Promise<ActionResult> {
  const token = tokenSchema.safeParse(rawToken)
  if (!token.success) return fail("This invitation link is not valid.")

  const tenant = await getCurrentTenant()
  const user = await getSessionUser()
  if (!user) return fail("Sign in to accept this invitation.")

  const result = await acceptInvite(token.data, tenant, user)
  if (!result.ok) return fail(result.error)
  redirect("/dashboard")
}

const signupSchema = z.object({
  token: tokenSchema,
  name: z.string().trim().min(1, "Enter your name.").max(100),
  password: z
    .string()
    .min(8, "Use at least 8 characters.")
    .max(128, "Use at most 128 characters."),
})

/**
 * New invitee creates their account and joins in one step. The email comes
 * from the invitation, never from the form, so an invite cannot be redeemed
 * for a different address.
 */
export async function acceptInviteWithSignupAction(raw: unknown): Promise<ActionResult> {
  const parsed = signupSchema.safeParse(raw)
  if (!parsed.success) {
    return fail("Check the highlighted fields.", zodFieldErrors(parsed.error))
  }
  const { token, name, password } = parsed.data

  const tenant = await getCurrentTenant()
  const invite = await findPendingInvite(token, tenant.id)
  if (!invite) return fail("This invitation is invalid, expired, or already used.")

  let userId: string
  try {
    const created = await (await getAuth()).api.signUpEmail({
      body: { email: invite.email, name, password },
      headers: await headers(),
    })
    userId = created.user.id
  } catch (error) {
    unstable_rethrow(error)
    // Most likely the address already has an account.
    return fail(
      `An account for ${invite.email} already exists. Sign in with it, then open this invitation again.`
    )
  }

  const result = await acceptInvite(token, tenant, { id: userId, email: invite.email })
  if (!result.ok) return fail(result.error)
  redirect("/dashboard")
}
