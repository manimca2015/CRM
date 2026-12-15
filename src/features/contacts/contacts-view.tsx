import { UsersRound } from "lucide-react"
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
import { listCompanyOptions, listMemberOptions } from "@/features/shared/options"
import { listTagOptions, tagsForContacts } from "@/features/tags/queries"
import { TagChips } from "@/features/tags/tag-chips"
import { requireTenantContext } from "@/lib/context"
import { formatDate, fullName } from "@/lib/format"
import {
  ContactOptionsProvider,
  ContactRowMenu,
  NewContactButton,
  type ContactFormValues,
} from "./contact-dialogs"
import { ContactsHeaderActions } from "./contacts-header-actions"
import { EMPTY_VALUE, NoMatches, Pagination } from "./list-parts"
import { ListToolbar, type ToolbarFilter } from "./list-toolbar"
import { hasContactFilters, listContacts, type ContactRow } from "./queries"
import { toQueryString, type SearchParams } from "./search"

const toFormValues = (row: ContactRow): ContactFormValues => ({
  id: row.id,
  firstName: row.firstName,
  lastName: row.lastName,
  email: row.email,
  phone: row.phone,
  companyId: row.companyId,
  companyName: row.companyName,
  ownerId: row.ownerId,
  customFields: row.customFields,
})

export async function ContactsView({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, ctx] = await Promise.all([searchParams, requireTenantContext()])
  // A member limited to their own records has no one else to filter by or assign to.
  const seesTeam = ctx.scope === "all"
  const [list, companies, memberOptions, allTags] = await Promise.all([
    listContacts(ctx, params),
    listCompanyOptions(ctx),
    seesTeam ? listMemberOptions(ctx) : [],
    listTagOptions(ctx),
  ])
  const members = memberOptions.map(({ id, name }) => ({ id, name }))
  const { rows, filters, total } = list
  // One query for the whole page.
  const rowTags = await tagsForContacts(ctx, rows.map((row) => row.id))

  const toolbarFilters: ToolbarFilter[] = [
    ...(seesTeam
      ? [{ name: "owner", label: "Filter by owner", allLabel: "All owners", options: members }]
      : []),
    { name: "company", label: "Filter by company", allLabel: "All companies", options: companies },
    ...(allTags.length > 0
      ? [
          {
            name: "tag",
            label: "Filter by tag",
            allLabel: "All tags",
            options: allTags.map(({ id, name }) => ({ id, name })),
          },
        ]
      : []),
  ]

  const baseQuery = {
    q: filters.q,
    owner: filters.ownerId,
    company: filters.companyId,
    tag: filters.tagId,
    per: params.per ? list.pageSize : undefined,
  }
  const filtered = hasContactFilters(filters)

  return (
    <ContactOptionsProvider companies={companies} members={members}>
      <PageHeader
        title="Contacts"
        description={
          filtered
            ? `${total.toLocaleString("en-US")} matching`
            : `${total.toLocaleString("en-US")} ${total === 1 ? "contact" : "contacts"}`
        }
        actions={<ContactsHeaderActions />}
      />
      <ListToolbar placeholder="Search name, email or phone" filters={toolbarFilters} />

      {rows.length === 0 ? (
        filtered || list.paged ? (
          <NoMatches noun="contacts" clearHref="/contacts" />
        ) : (
          <EmptyState
            icon={UsersRound}
            title="No contacts yet"
            description="Add the people you sell to, or import them from a CSV file."
            action={<NewContactButton />}
          />
        )
      ) : (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Added</TableHead>
                  <TableHead className="w-12 pr-2">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-56 truncate pl-4 font-medium">
                      <Link href={`/contacts/${row.id}`} className="underline-offset-4 hover:underline">
                        {fullName(row)}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-64 truncate">
                      {row.email ? (
                        <a href={`mailto:${row.email}`} className="underline-offset-4 hover:underline">
                          {row.email}
                        </a>
                      ) : (
                        EMPTY_VALUE
                      )}
                    </TableCell>
                    <TableCell>{row.phone || EMPTY_VALUE}</TableCell>
                    <TableCell className="max-w-48 truncate">
                      {row.companyId && row.companyName ? (
                        <Link
                          href={`/companies/${row.companyId}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {row.companyName}
                        </Link>
                      ) : (
                        EMPTY_VALUE
                      )}
                    </TableCell>
                    <TableCell className="max-w-56">
                      {rowTags.get(row.id)?.length ? (
                        <TagChips tags={rowTags.get(row.id) ?? []} max={3} />
                      ) : (
                        EMPTY_VALUE
                      )}
                    </TableCell>
                    <TableCell className="max-w-40 truncate">{row.ownerName || EMPTY_VALUE}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(row.createdAt)}</TableCell>
                    <TableCell className="pr-2 text-right">
                      <ContactRowMenu contact={toFormValues(row)} />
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
                  href={`/contacts/${row.id}`}
                  className="block font-medium after:absolute after:inset-0 after:rounded-xl"
                >
                  {fullName(row)}
                </Link>
                <p className="mt-1 truncate text-sm text-muted-foreground">
                  {row.email || row.phone || "No contact details"}
                </p>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">
                  {[row.companyName, row.ownerName].filter(Boolean).join(" · ") || "No company"}
                </p>
                <TagChips tags={rowTags.get(row.id) ?? []} max={3} className="mt-2" />
                <div className="absolute top-2 right-2">
                  <ContactRowMenu contact={toFormValues(row)} />
                </div>
              </li>
            ))}
          </ul>

          <Pagination
            shown={rows.length}
            total={total}
            noun={filtered ? "matching contacts" : "contacts"}
            firstHref={list.paged ? `/contacts${toQueryString(baseQuery)}` : null}
            nextHref={
              list.nextCursor
                ? `/contacts${toQueryString({ ...baseQuery, cursor: list.nextCursor })}`
                : null
            }
          />
        </>
      )}
    </ContactOptionsProvider>
  )
}
