"use server"

import { and, eq, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { companies, contacts, tenantMembers, type CustomFieldDef } from "@/db/schema"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { getTenantContext, type TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { can } from "@/lib/permissions"
import { tenantContactCount } from "@/features/shared/usage"
import { limitMessage, withinLimit } from "@/lib/plans"
import { coerceCustomFields, mergeCustomFields } from "./custom-fields"

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullish()
    .transform((value) => value || null)

/** Custom-field input checked against this tenant's definitions; errors land on `customFields.<key>`. */
function customFieldsSchema(defs: CustomFieldDef[]) {
  return z
    .record(z.string(), z.unknown())
    .default({})
    .superRefine((raw, issue) => {
      for (const [key, message] of Object.entries(coerceCustomFields(defs, raw).errors)) {
        issue.addIssue({ code: "custom", message, path: [key] })
      }
    })
    .transform((raw) => coerceCustomFields(defs, raw).values)
}

function contactSchema(defs: CustomFieldDef[]) {
  return z.object({
    firstName: z.string().trim().min(1, "Enter a first name.").max(100, "Use 100 characters or fewer."),
    lastName: z.string().trim().max(100, "Use 100 characters or fewer.").default(""),
    email: z
      .union([z.literal(""), z.email("Enter a valid email address.").max(254)])
      .nullish()
      .transform((value) => (value ? value.toLowerCase() : null)),
    phone: optionalText(50, "Use 50 characters or fewer."),
    companyId: z
      .union([z.literal(""), z.uuid("Choose a company from the list.")])
      .nullish()
      .transform((value) => value || null),
    /** Honoured only for members with `records.assign`. Empty = unassigned. */
    ownerId: z
      .string()
      .max(100)
      .nullish()
      .transform((value) => value || null),
    customFields: customFieldsSchema(defs),
  })
}

async function contactDefs() {
  const ctx = await getTenantContext()
  return ctx?.tenant.settings.customFields?.contact ?? []
}

/** A company id from the client is only usable once we have seen it in this tenant. */
async function assertCompanyInTenant(tx: Tx, ctx: TenantContext, companyId: string | null) {
  if (!companyId) return
  const [company] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.tenantId, ctx.tenant.id)))
    .limit(1)
  if (!company) throw new ActionError("That company no longer exists. Choose another one.")
}

async function assertMemberOfTenant(tx: Tx, ctx: TenantContext, userId: string | null) {
  if (!userId) return
  const [member] = await tx
    .select({ id: tenantMembers.id })
    .from(tenantMembers)
    .where(and(eq(tenantMembers.tenantId, ctx.tenant.id), eq(tenantMembers.userId, userId)))
    .limit(1)
  if (!member) throw new ActionError("That owner is not a member of this workspace.")
}

function revalidateContact(id?: string) {
  revalidatePath("/contacts")
  revalidatePath("/companies")
  if (id) revalidatePath(`/contacts/${id}`)
}

export async function createContact(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction({ schema: contactSchema(await contactDefs()), raw }, async (input, ctx) => {
    // Without `records.assign` a new contact always belongs to its creator.
    const ownerId = can(ctx.role, "records.assign") ? input.ownerId : ctx.user.id

    const id = await ctx.db(async (tx) => {
      // Serialises contact creation per tenant so two requests cannot both
      // pass the plan-limit check and overshoot it.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`contacts:${ctx.tenant.id}`}))`)

      const current = await tenantContactCount(tx)
      if (!withinLimit(ctx.tenant.subscription, "contacts", current, 1)) {
        throw new ActionError(limitMessage(ctx.tenant.subscription, "contacts"))
      }

      await assertCompanyInTenant(tx, ctx, input.companyId)
      await assertMemberOfTenant(tx, ctx, ownerId)

      const [row] = await tx
        .insert(contacts)
        .values({
          tenantId: ctx.tenant.id,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          companyId: input.companyId,
          ownerId,
          customFields: input.customFields,
        })
        .returning({ id: contacts.id })
      return row.id
    })

    revalidateContact()
    return { id }
  })
}

export async function updateContact(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const defs = await contactDefs()
  const schema = contactSchema(defs).extend({ id: z.uuid() })
  return runTenantAction({ schema, raw }, async (input, ctx) => {
    await ctx.db(async (tx) => {
      // RLS hides other members' contacts from a rep, so this is also the access check.
      const [existing] = await tx
        .select({ id: contacts.id, customFields: contacts.customFields })
        .from(contacts)
        .where(and(eq(contacts.id, input.id), eq(contacts.tenantId, ctx.tenant.id)))
        .limit(1)
        .for("update")
      if (!existing) throw new ActionError("That contact no longer exists.")

      await assertCompanyInTenant(tx, ctx, input.companyId)

      const canAssign = can(ctx.role, "records.assign")
      if (canAssign) await assertMemberOfTenant(tx, ctx, input.ownerId)

      await tx
        .update(contacts)
        .set({
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          companyId: input.companyId,
          customFields: mergeCustomFields(defs, existing.customFields, input.customFields),
          updatedAt: new Date(),
          // Members without `records.assign` cannot move a contact to someone else.
          ...(canAssign ? { ownerId: input.ownerId } : {}),
        })
        .where(and(eq(contacts.id, input.id), eq(contacts.tenantId, ctx.tenant.id)))
    })

    revalidateContact(input.id)
    return { id: input.id }
  })
}

export async function deleteContact(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction(
    { schema: z.object({ id: z.uuid() }), raw, permission: "records.delete" },
    async (input, ctx) => {
      const deleted = await ctx.db((tx) =>
        tx
          .delete(contacts)
          .where(and(eq(contacts.id, input.id), eq(contacts.tenantId, ctx.tenant.id)))
          .returning({ id: contacts.id })
      )
      if (deleted.length === 0) throw new ActionError("That contact no longer exists.")
      revalidateContact(input.id)
      revalidatePath("/deals")
      return { id: input.id }
    }
  )
}
