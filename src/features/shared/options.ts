import "server-only"

import { asc, eq } from "drizzle-orm"
import { companies, contacts, pipelineStages, tenantMembers, users } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import type { MemberRole } from "@/lib/permissions"

// Small lookup lists for pickers (owner, company, contact, stage). Shared so
// every form offers the same options. All run under the caller's RLS scope,
// so a rep's contact picker only contains contacts that rep can see.

export type MemberOption = {
  id: string
  name: string
  email: string
  image: string | null
  role: MemberRole
}

export async function listMemberOptions(ctx: TenantContext): Promise<MemberOption[]> {
  const rows = await ctx.db((tx) =>
    tx
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        image: users.image,
        role: tenantMembers.role,
      })
      .from(tenantMembers)
      .innerJoin(users, eq(users.id, tenantMembers.userId))
      .where(eq(tenantMembers.tenantId, ctx.tenant.id))
      .orderBy(asc(users.name))
  )
  return rows.map((row) => ({ ...row, name: row.name || row.email }))
}

export type CompanyOption = { id: string; name: string }

export async function listCompanyOptions(ctx: TenantContext): Promise<CompanyOption[]> {
  return ctx.db((tx) =>
    tx
      .select({ id: companies.id, name: companies.name })
      .from(companies)
      .where(eq(companies.tenantId, ctx.tenant.id))
      .orderBy(asc(companies.name))
      .limit(1000)
  )
}

export type ContactOption = {
  id: string
  firstName: string
  lastName: string
  email: string | null
  companyId: string | null
}

export async function listContactOptions(ctx: TenantContext): Promise<ContactOption[]> {
  return ctx.db((tx) =>
    tx
      .select({
        id: contacts.id,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        email: contacts.email,
        companyId: contacts.companyId,
      })
      .from(contacts)
      .where(eq(contacts.tenantId, ctx.tenant.id))
      .orderBy(asc(contacts.firstName), asc(contacts.lastName))
      .limit(1000)
  )
}

export type StageOption = {
  id: string
  name: string
  position: number
  color: string
  probability: number
  kind: "open" | "won" | "lost"
}

export async function listStageOptions(ctx: TenantContext): Promise<StageOption[]> {
  return ctx.db((tx) =>
    tx
      .select({
        id: pipelineStages.id,
        name: pipelineStages.name,
        position: pipelineStages.position,
        color: pipelineStages.color,
        probability: pipelineStages.probability,
        kind: pipelineStages.kind,
      })
      .from(pipelineStages)
      .where(eq(pipelineStages.tenantId, ctx.tenant.id))
      .orderBy(asc(pipelineStages.position))
  )
}
