import "server-only"

import { and, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { contacts, deals, tenantMembers } from "@/db/schema"
import { ActionError } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { can } from "@/lib/permissions"

// Checks shared by every action that attaches an activity or task to a record.
// Ids arrive from the client, so each one is looked up inside the caller's
// RLS-scoped transaction: another tenant's id, or a record a rep does not own,
// simply is not found.

export type RecordLink = { contactId: string | null; dealId: string | null }

const NOT_FOUND = "That record no longer exists, or you don't have access to it."

/**
 * Confirms the contact and/or deal is visible to this member and returns the
 * link to store. Logging against a deal also links the deal's contact (when
 * the member can see it) so the entry shows on both timelines.
 */
export async function resolveRecordLink(
  tx: Tx,
  ctx: TenantContext,
  input: { contactId?: string | null; dealId?: string | null }
): Promise<RecordLink> {
  let contactId = input.contactId ?? null
  const dealId = input.dealId ?? null
  let dealContactId: string | null = null

  if (dealId) {
    const [deal] = await tx
      .select({ id: deals.id, contactId: deals.contactId })
      .from(deals)
      .where(and(eq(deals.id, dealId), eq(deals.tenantId, ctx.tenant.id)))
      .limit(1)
    if (!deal) throw new ActionError(NOT_FOUND)
    dealContactId = deal.contactId
  }

  const explicitContact = contactId !== null
  contactId ??= dealContactId

  if (contactId) {
    const [contact] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, contactId), eq(contacts.tenantId, ctx.tenant.id)))
      .limit(1)
    if (!contact) {
      // A contact the client asked for must exist; one inferred from the deal is optional.
      if (explicitContact) throw new ActionError(NOT_FOUND)
      contactId = null
    }
  }

  return { contactId, dealId }
}

/**
 * Who a task is assigned to. Only `records.assign` may pick someone else, and
 * that person must be a member of this tenant; otherwise it is the caller.
 */
export async function resolveAssignee(
  tx: Tx,
  ctx: TenantContext,
  requested: string | null | undefined
): Promise<string> {
  if (!requested || requested === ctx.user.id || !can(ctx.role, "records.assign")) {
    return ctx.user.id
  }
  const [member] = await tx
    .select({ userId: tenantMembers.userId })
    .from(tenantMembers)
    .where(and(eq(tenantMembers.tenantId, ctx.tenant.id), eq(tenantMembers.userId, requested)))
    .limit(1)
  if (!member) throw new ActionError("That person is not a member of this workspace.")
  return member.userId
}

/** Refreshes every page that shows activities or tasks for these records. */
export function revalidateActivityPaths(...links: Array<Partial<RecordLink> | null | undefined>) {
  const paths = new Set(["/tasks", "/dashboard"])
  for (const link of links) {
    if (link?.contactId) paths.add(`/contacts/${link.contactId}`)
    if (link?.dealId) paths.add(`/deals/${link.dealId}`)
  }
  for (const path of paths) revalidatePath(path)
}
