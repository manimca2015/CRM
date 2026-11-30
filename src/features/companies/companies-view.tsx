import { Building2 } from "lucide-react"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { EMPTY_VALUE, NoMatches, Pagination } from "@/features/contacts/list-parts"
import { ListToolbar } from "@/features/contacts/list-toolbar"
import { toQueryString, type SearchParams } from "@/features/contacts/search"
import { requireTenantContext } from "@/lib/context"
import { formatDate } from "@/lib/format"
import { CompanyRowMenu, NewCompanyButton, type CompanyFormValues } from "./company-dialogs"
import { listCompanies, type CompanyRow } from "./queries"

const toFormValues = (row: CompanyRow): CompanyFormValues => ({
  id: row.id,
  name: row.name,
  domain: row.domain,
  industry: row.industry,
  customFields: row.customFields,
})

export async function CompaniesView({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, ctx] = await Promise.all([searchParams, requireTenantContext()])
  const list = await listCompanies(ctx, params)
  const { rows, total, q } = list
  const baseQuery = { q, per: params.per ? list.pageSize : undefined }

  return (
    <>
      <PageHeader
        title="Companies"
        description={
          q
            ? `${total.toLocaleString("en-US")} matching`
            : `${total.toLocaleString("en-US")} ${total === 1 ? "company" : "companies"}`
        }
        actions={<NewCompanyButton />}
      />
      <ListToolbar placeholder="Search name, domain or industry" />

      {rows.length === 0 ? (
        q || list.paged ? (
          <NoMatches noun="companies" clearHref="/companies" />
        ) : (
          <EmptyState
            icon={Building2}
            title="No companies yet"
            description="Add the organisations your contacts work for."
            action={<NewCompanyButton />}
          />
        )
      ) : (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Name</TableHead>
                  <TableHead>Domain</TableHead>
                  <TableHead>Industry</TableHead>
                  <TableHead className="text-right">Contacts</TableHead>
                  <TableHead>Added</TableHead>
                  <TableHead className="w-12 pr-2">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-64 truncate pl-4 font-medium">
                      <Link href={`/companies/${row.id}`} className="underline-offset-4 hover:underline">
                        {row.name}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-56 truncate">{row.domain || EMPTY_VALUE}</TableCell>
                    <TableCell className="max-w-48 truncate">{row.industry || EMPTY_VALUE}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.contactCount}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(row.createdAt)}</TableCell>
                    <TableCell className="pr-2 text-right">
                      <CompanyRowMenu company={toFormValues(row)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="space-y-3 md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="relative rounded-xl border bg-card p-4 pr-14 text-card-foreground">
                <Link
                  href={`/companies/${row.id}`}
                  className="block font-medium after:absolute after:inset-0 after:rounded-xl"
                >
                  {row.name}
                </Link>
                <p className="mt-1 truncate text-sm text-muted-foreground">
                  {[row.domain, row.industry].filter(Boolean).join(" · ") || "No details"}
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {row.contactCount} {row.contactCount === 1 ? "contact" : "contacts"}
                </p>
                <div className="absolute top-2 right-2">
                  <CompanyRowMenu company={toFormValues(row)} />
                </div>
              </li>
            ))}
          </ul>

          <Pagination
            shown={rows.length}
            total={total}
            noun={q ? "matching companies" : "companies"}
            firstHref={list.paged ? `/companies${toQueryString(baseQuery)}` : null}
            nextHref={
              list.nextCursor
                ? `/companies${toQueryString({ ...baseQuery, cursor: list.nextCursor })}`
                : null
            }
          />
        </>
      )}
    </>
  )
}
