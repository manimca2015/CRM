import "server-only"

import { and, desc, eq, sql } from "drizzle-orm"
import { companies, contacts, deals, pipelineStages } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import { formatCurrency, fullName } from "@/lib/format"
import { buildPrefixTsquery } from "./tsquery"
import { EMPTY_RESULTS, SEARCH_GROUP_LIMIT, type SearchResults } from "./types"

/**
 * Full-text search over contacts, companies and deals, inside the member's
 * RLS-scoped transaction: results never leave the tenant, and a rep only finds
 * the contacts and deals they own.
 */
export async function searchRecords(ctx: TenantContext, rawQuery: string): Promise<SearchResults> {
  const tsquery = buildPrefixTsquery(rawQuery)
  if (!tsquery) return EMPTY_RESULTS

  const tenantId = ctx.tenant.id
  // Bound as a parameter; the expression itself was rebuilt from sanitized lexemes.
  const query = sql`to_tsquery('simple', ${tsquery})`

  const [contactRows, companyRows, dealRows] = await ctx.db(async (tx) => {
    const contactRows = await tx
      .select({
        id: contacts.id,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        email: contacts.email,
        companyName: companies.name,
      })
      .from(contacts)
      .leftJoin(
        companies,
        and(eq(companies.id, contacts.companyId), eq(companies.tenantId, tenantId))
      )
      .where(and(eq(contacts.tenantId, tenantId), sql`${contacts.search} @@ ${query}`))
      .orderBy(desc(sql`ts_rank(${contacts.search}, ${query})`), desc(contacts.createdAt))
      .limit(SEARCH_GROUP_LIMIT)

    const companyRows = await tx
      .select({
        id: companies.id,
        name: companies.name,
        domain: companies.domain,
        industry: companies.industry,
      })
      .from(companies)
      .where(and(eq(companies.tenantId, tenantId), sql`${companies.search} @@ ${query}`))
      .orderBy(desc(sql`ts_rank(${companies.search}, ${query})`), desc(companies.createdAt))
      .limit(SEARCH_GROUP_LIMIT)

    const dealRows = await tx
      .select({
        id: deals.id,
        title: deals.title,
        value: deals.value,
        currency: deals.currency,
        stageName: pipelineStages.name,
      })
      .from(deals)
      .innerJoin(
        pipelineStages,
        and(eq(pipelineStages.id, deals.stageId), eq(pipelineStages.tenantId, tenantId))
      )
      .where(and(eq(deals.tenantId, tenantId), sql`${deals.search} @@ ${query}`))
      .orderBy(desc(sql`ts_rank(${deals.search}, ${query})`), desc(deals.createdAt))
      .limit(SEARCH_GROUP_LIMIT)

    return [contactRows, companyRows, dealRows] as const
  })

  const join = (...parts: Array<string | null>) => parts.filter(Boolean).join(" · ") || null

  return {
    contacts: contactRows.map((row) => ({
      id: row.id,
      title: fullName(row) || row.email || "Unnamed contact",
      subtitle: join(row.companyName, row.email),
      href: `/contacts/${row.id}`,
    })),
    companies: companyRows.map((row) => ({
      id: row.id,
      title: row.name,
      subtitle: join(row.industry, row.domain),
      href: `/companies/${row.id}`,
    })),
    deals: dealRows.map((row) => ({
      id: row.id,
      title: row.title,
      subtitle: join(row.stageName, formatCurrency(row.value, row.currency)),
      href: `/deals/${row.id}`,
    })),
  }
}
