"use server"

import { eq } from "drizzle-orm"
import { headers } from "next/headers"
import { redirect, unstable_rethrow } from "next/navigation"
import { z } from "zod"
import { users } from "@/db/schema"
import { fail, zodFieldErrors, type ActionResult } from "@/lib/action"
import { getAuth } from "@/lib/auth"
import { getSessionUser } from "@/lib/context"
import { db } from "@/lib/db"
import { SlugTakenError, createTenantWithOwner } from "@/lib/provision"
import { expireTenantCache } from "@/lib/tenant"
import { isValidSlug, tenantUrl } from "@/lib/tenant-routing"

const workspaceSchema = z.object({
  workspaceName: z.string().trim().min(2, "Enter a workspace name.").max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlug, "Use 2–40 lowercase letters, numbers or hyphens. Some names are reserved."),
  // Only required when not already signed in.
  name: z.string().trim().max(100).optional(),
  email: z.string().trim().toLowerCase().max(254).optional(),
  password: z.string().max(128).optional(),
})

const accountSchema = z.object({
  name: z.string().trim().min(1, "Enter your name."),
  email: z.email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters."),
})

/**
 * Self-serve workspace creation on the platform site: creates the account (if
 * the visitor is not signed in), the tenant, its owner membership and default
 * pipeline, then sends them to the new workspace.
 */
export async function createWorkspaceAction(raw: unknown): Promise<ActionResult> {
  const parsed = workspaceSchema.safeParse(raw)
  if (!parsed.success) {
    return fail("Check the highlighted fields.", zodFieldErrors(parsed.error))
  }
  const input = parsed.data

  let owner: { id: string; email: string } | null = await getSessionUser()

  if (!owner) {
    const account = accountSchema.safeParse(input)
    if (!account.success) {
      return fail("Check the highlighted fields.", zodFieldErrors(account.error))
    }
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, account.data.email))
      .limit(1)
    if (existing) {
      return fail("Check the highlighted fields.", {
        email: ["An account with this email already exists. Sign in first, then create the workspace."],
      })
    }
    try {
      const created = await (await getAuth()).api.signUpEmail({
        body: account.data,
        headers: await headers(),
      })
      owner = { id: created.user.id, email: created.user.email }
    } catch (error) {
      unstable_rethrow(error)
      console.error("[signup]", error)
      return fail("We couldn't create your account. Try again.")
    }
  }

  let tenant
  try {
    tenant = await createTenantWithOwner({
      name: input.workspaceName,
      slug: input.slug,
      ownerId: owner.id,
    })
  } catch (error) {
    if (error instanceof SlugTakenError) {
      return fail("Check the highlighted fields.", { slug: [error.message] })
    }
    console.error("[signup]", error)
    return fail("We couldn't create the workspace. Try again.")
  }

  // A lookup for this slug may have been cached as "no such tenant".
  expireTenantCache([tenant.slug])
  redirect(tenantUrl(tenant, `/login?email=${encodeURIComponent(owner.email)}`))
}
