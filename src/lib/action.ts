import "server-only"

import { unstable_rethrow } from "next/navigation"
import type { z } from "zod"
import { getTenantContext, type TenantContext } from "@/lib/context"
import { can, type Permission } from "@/lib/permissions"

// Shared plumbing for Server Actions. Every mutation: re-verifies the session
// and tenant membership (never trusts the client), checks the role, validates
// the payload with Zod, and returns a serializable result instead of throwing.

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> }

/** Throw inside an action handler to return a message that is safe to show the user. */
export class ActionError extends Error {}

export function fail(error: string, fieldErrors?: Record<string, string[]>): ActionResult<never> {
  return { ok: false, error, fieldErrors }
}

export function zodFieldErrors(error: z.ZodError) {
  const fieldErrors: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_"
    ;(fieldErrors[key] ??= []).push(issue.message)
  }
  return fieldErrors
}

/** Maps a Postgres error to a user-facing message where we know what it means. */
function describeDbError(error: unknown): string | null {
  const code = (error as { code?: string; cause?: { code?: string } })?.code
    ?? (error as { cause?: { code?: string } })?.cause?.code
  if (code === "23505") return "That already exists."
  if (code === "23503") return "That record is linked to something that no longer exists, or is still in use."
  // RLS rejected the write: the user tried to touch a record outside their scope.
  if (code === "42501") return "You don't have permission to do that."
  return null
}

/**
 * Runs a tenant-scoped mutation.
 *
 *   export async function createCompany(raw: unknown) {
 *     return runTenantAction({ schema, raw, permission: "records.assign" },
 *       async (input, ctx) => { ...; return { id } })
 *   }
 */
export async function runTenantAction<S extends z.ZodType, T>(
  options: { schema: S; raw: unknown; permission?: Permission },
  handler: (input: z.output<S>, ctx: TenantContext) => Promise<T>
): Promise<ActionResult<T>> {
  try {
    const ctx = await getTenantContext()
    if (!ctx) return fail("Your session has expired. Sign in again.")
    if (options.permission && !can(ctx.role, options.permission)) {
      return fail("You don't have permission to do that.")
    }

    const parsed = options.schema.safeParse(options.raw)
    if (!parsed.success) {
      return fail("Check the highlighted fields.", zodFieldErrors(parsed.error))
    }

    return { ok: true, data: await handler(parsed.data, ctx) }
  } catch (error) {
    // Let redirect()/notFound() propagate.
    unstable_rethrow(error)
    if (error instanceof ActionError) return fail(error.message)
    const known = describeDbError(error)
    if (known) return fail(known)
    console.error("[action]", error)
    return fail("Something went wrong. Try again.")
  }
}
