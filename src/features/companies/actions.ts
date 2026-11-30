"use server"

import { and, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { companies, contacts, deals, type CustomFieldDef } from "@/db/schema"
import { coerceCustomFields, mergeCustomFields } from "@/features/contacts/custom-fields"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { getTenantContext } from "@/lib/context"

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

function companySchema(defs: CustomFieldDef[]) {
  return z.object({
    name: z.string().trim().min(1, "Enter a company name.").max(200, "Use 200 characters or fewer."),
    domain: z
      .string()
      .trim()
      .toLowerCase()
      .max(300)
      .nullish()
      // People paste URLs; keep just the host.
      .transform((value) =>
        (value ?? "")
          .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
          .replace(/^www\./, "")
          .replace(/[/?#].*$/, "")
      )
      .refine((value) => value === "" || DOMAIN.test(value), "Enter a domain like acme.com.")
      .transform((value) => value || null),
    industry: z
      .string()
      .trim()
      .max(100, "Use 100 characters or fewer.")
      .nullish()
      .transform((value) => value || null),
    customFields: z
      .record(z.string(), z.unknown())
      .default({})
      .superRefine((raw, issue) => {
        for (const [key, message] of Object.entries(coerceCustomFields(defs, raw).errors)) {
          issue.addIssue({ code: "custom", message, path: [key] })
        }
      })
      .transform((raw) => coerceCustomFields(defs, raw).values),
  })
}

async function companyDefs() {
  const ctx = await getTenantContext()
  return ctx?.tenant.settings.customFields?.company ?? []
}

function revalidateCompany(id?: string) {
  revalidatePath("/companies")
  revalidatePath("/contacts")
  if (id) revalidatePath(`/companies/${id}`)
}

export async function createCompany(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction({ schema: companySchema(await companyDefs()), raw }, async (input, ctx) => {
    const [row] = await ctx.db((tx) =>
      tx
        .insert(companies)
        .values({ tenantId: ctx.tenant.id, ...input })
        .returning({ id: companies.id })
    )
    revalidateCompany()
    return { id: row.id }
  })
}

export async function updateCompany(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const defs = await companyDefs()
  const schema = companySchema(defs).extend({ id: z.uuid() })
  return runTenantAction({ schema, raw }, async (input, ctx) => {
    await ctx.db(async (tx) => {
      const [existing] = await tx
        .select({ customFields: companies.customFields })
        .from(companies)
        .where(and(eq(companies.id, input.id), eq(companies.tenantId, ctx.tenant.id)))
        .limit(1)
        .for("update")
      if (!existing) throw new ActionError("That company no longer exists.")

      await tx
        .update(companies)
        .set({
          name: input.name,
          domain: input.domain,
          industry: input.industry,
          customFields: mergeCustomFields(defs, existing.customFields, input.customFields),
          updatedAt: new Date(),
        })
        .where(and(eq(companies.id, input.id), eq(companies.tenantId, ctx.tenant.id)))
    })
    revalidateCompany(input.id)
    return { id: input.id }
  })
}

/** Deletes a company. Its contacts and deals are kept and simply lose the link. */
export async function deleteCompany(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction(
    { schema: z.object({ id: z.uuid() }), raw, permission: "records.delete" },
    async (input, ctx) => {
      const deleted = await ctx.db(async (tx) => {
        const inTenant = eq(companies.tenantId, ctx.tenant.id)
        const [existing] = await tx
          .select({ id: companies.id })
          .from(companies)
          .where(and(eq(companies.id, input.id), inTenant))
          .limit(1)
          .for("update")
        if (!existing) return false

        // Unlink explicitly: besides `ON DELETE SET NULL` there is a composite
        // (company_id, tenant_id) foreign key that would otherwise block the delete.
        await tx
          .update(contacts)
          .set({ companyId: null })
          .where(and(eq(contacts.companyId, input.id), eq(contacts.tenantId, ctx.tenant.id)))
        await tx
          .update(deals)
          .set({ companyId: null })
          .where(and(eq(deals.companyId, input.id), eq(deals.tenantId, ctx.tenant.id)))
        await tx.delete(companies).where(and(eq(companies.id, input.id), inTenant))
        return true
      })
      if (!deleted) throw new ActionError("That company no longer exists.")
      revalidateCompany(input.id)
      revalidatePath("/deals")
      return { id: input.id }
    }
  )
}
