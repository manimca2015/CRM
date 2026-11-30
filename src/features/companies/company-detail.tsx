import Link from "next/link"
import { notFound } from "next/navigation"
import { PageHeader } from "@/components/page-header"
import { BackLink, DealList } from "@/features/contacts/contact-detail"
import { ContactOptionsProvider, NewContactButton } from "@/features/contacts/contact-dialogs"
import { displayCustomValue } from "@/features/contacts/custom-fields"
import { DetailRow, EMPTY_VALUE, Panel } from "@/features/contacts/list-parts"
import { listRelatedDeals } from "@/features/contacts/queries"
import { listCompanyOptions, listMemberOptions } from "@/features/shared/options"
import { requireTenantContext } from "@/lib/context"
import { formatDate, fullName } from "@/lib/format"
import { CompanyDetailActions } from "./company-dialogs"
import { getCompany, listCompanyContacts } from "./queries"

export async function CompanyDetail({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, requireTenantContext()])
  const company = await getCompany(ctx, id)
  if (!company) notFound()

  const seesTeam = ctx.scope === "all"
  const [people, deals, companies, memberOptions] = await Promise.all([
    listCompanyContacts(ctx, company.id),
    listRelatedDeals(ctx, { companyId: company.id }),
    listCompanyOptions(ctx),
    seesTeam ? listMemberOptions(ctx) : [],
  ])
  const defs = ctx.tenant.settings.customFields?.company ?? []

  return (
    <ContactOptionsProvider
      companies={companies}
      members={memberOptions.map(({ id, name }) => ({ id, name }))}
    >
      <BackLink href="/companies" label="Companies" />
      <PageHeader
        title={company.name}
        description={company.industry ?? undefined}
        actions={
          <CompanyDetailActions
            company={{
              id: company.id,
              name: company.name,
              domain: company.domain,
              industry: company.industry,
              customFields: company.customFields,
            }}
          />
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Panel title="Details">
          <dl className="divide-y">
            <DetailRow label="Domain">
              {company.domain ? (
                <a
                  href={`https://${company.domain}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-4"
                >
                  {company.domain}
                </a>
              ) : (
                EMPTY_VALUE
              )}
            </DetailRow>
            <DetailRow label="Industry">{company.industry || EMPTY_VALUE}</DetailRow>
            <DetailRow label="Added">{formatDate(company.createdAt)}</DetailRow>
            {defs.map((def) => (
              <DetailRow key={def.key} label={def.label}>
                {displayCustomValue(def, company.customFields[def.key]) || EMPTY_VALUE}
              </DetailRow>
            ))}
          </dl>
        </Panel>

        <div className="space-y-4 lg:col-span-2">
          <Panel
            title={`Contacts (${company.contactCount})`}
            action={
              <NewContactButton defaultCompanyId={company.id} variant="outline" label="Add contact" />
            }
          >
            {people.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                {ctx.scope === "own"
                  ? "None of your contacts work here yet."
                  : "No contacts at this company yet."}
              </p>
            ) : (
              <ul className="divide-y">
                {people.map((person) => (
                  <li key={person.id}>
                    <Link
                      href={`/contacts/${person.id}`}
                      className="-mx-2 flex min-h-11 flex-col justify-center rounded-lg px-2 py-2 text-sm hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                    >
                      <span className="truncate font-medium">{fullName(person) || "Unnamed contact"}</span>
                      <span className="truncate text-muted-foreground">
                        {person.email || person.phone || person.ownerName || ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {company.contactCount > people.length && (
              <Link
                href={`/contacts?company=${company.id}`}
                className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4 md:min-h-8"
              >
                View all {company.contactCount} contacts
              </Link>
            )}
          </Panel>

          <Panel title={`Deals (${deals.length})`}>
            <DealList deals={deals} empty="No deals linked to this company yet." />
          </Panel>
        </div>
      </div>
    </ContactOptionsProvider>
  )
}
