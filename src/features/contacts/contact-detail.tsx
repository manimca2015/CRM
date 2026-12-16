import { ChevronLeft } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { ActivityTimeline } from "@/features/activities/timeline"
import { Attachments } from "@/features/attachments/attachments"
import { listCompanyOptions, listMemberOptions } from "@/features/shared/options"
import { listTagOptions, tagsForContacts } from "@/features/tags/queries"
import { TagEditor } from "@/features/tags/tag-editor"
import { FollowUpPanel } from "@/features/follow-up/follow-up-panel"
import { SummaryPanel } from "@/features/summary/summary-panel"
import { isAiAvailable } from "@/lib/ai"
import { requireTenantContext } from "@/lib/context"
import { formatCurrency, formatDate, fullName } from "@/lib/format"
import { ContactDetailActions, ContactOptionsProvider } from "./contact-dialogs"
import { displayCustomValue } from "./custom-fields"
import { DetailRow, EMPTY_VALUE, Panel } from "./list-parts"
import { SectionSkeleton } from "./list-skeleton"
import { getContact, listRelatedDeals, type RelatedDeal } from "./queries"

export async function ContactDetail({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, requireTenantContext()])
  // Null for an unknown id and for a contact this member may not see (RLS).
  const contact = await getContact(ctx, id)
  if (!contact) notFound()

  const seesTeam = ctx.scope === "all"
  const [deals, companies, memberOptions, contactTags, allTags] = await Promise.all([
    listRelatedDeals(ctx, { contactId: contact.id }),
    listCompanyOptions(ctx),
    seesTeam ? listMemberOptions(ctx) : [],
    tagsForContacts(ctx, [contact.id]),
    listTagOptions(ctx),
  ])
  const defs = ctx.tenant.settings.customFields?.contact ?? []

  return (
    <ContactOptionsProvider
      companies={companies}
      members={memberOptions.map(({ id, name }) => ({ id, name }))}
    >
      <BackLink href="/contacts" label="Contacts" />
      <PageHeader
        title={fullName(contact) || "Unnamed contact"}
        description={contact.companyName ?? undefined}
        actions={
          <ContactDetailActions
            contact={{
              id: contact.id,
              firstName: contact.firstName,
              lastName: contact.lastName,
              email: contact.email,
              phone: contact.phone,
              companyId: contact.companyId,
              companyName: contact.companyName,
              ownerId: contact.ownerId,
              customFields: contact.customFields,
            }}
          />
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Panel title="Details">
            <dl className="divide-y">
              <DetailRow label="Email">
                {contact.email ? (
                  <a href={`mailto:${contact.email}`} className="underline underline-offset-4">
                    {contact.email}
                  </a>
                ) : (
                  EMPTY_VALUE
                )}
              </DetailRow>
              <DetailRow label="Phone">
                {contact.phone ? (
                  <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="underline underline-offset-4">
                    {contact.phone}
                  </a>
                ) : (
                  EMPTY_VALUE
                )}
              </DetailRow>
              <DetailRow label="Company">
                {contact.companyId && contact.companyName ? (
                  <Link href={`/companies/${contact.companyId}`} className="underline underline-offset-4">
                    {contact.companyName}
                  </Link>
                ) : (
                  EMPTY_VALUE
                )}
              </DetailRow>
              <DetailRow label="Owner">{contact.ownerName || "Unassigned"}</DetailRow>
              <DetailRow label="Added">{formatDate(contact.createdAt)}</DetailRow>
              {defs.map((def) => (
                <DetailRow key={def.key} label={def.label}>
                  {displayCustomValue(def, contact.customFields[def.key]) || EMPTY_VALUE}
                </DetailRow>
              ))}
            </dl>
          </Panel>

          <Panel title="Tags">
            <TagEditor
              contactId={contact.id}
              tags={contactTags.get(contact.id) ?? []}
              allTags={allTags}
              canSuggest={isAiAvailable(ctx.tenant.settings)}
            />
          </Panel>

          <Panel title={`Deals (${deals.length})`}>
            <DealList deals={deals} empty="No deals linked to this contact yet." />
          </Panel>
        </div>

        <div className="space-y-4 lg:col-span-2">
          {isAiAvailable(ctx.tenant.settings) && <SummaryPanel kind="contact" id={contact.id} />}
          {isAiAvailable(ctx.tenant.settings) && <FollowUpPanel kind="contact" id={contact.id} />}
          <Suspense fallback={<SectionSkeleton />}>
            <ActivityTimeline contactId={contact.id} />
          </Suspense>
          <Suspense fallback={<SectionSkeleton />}>
            <Attachments contactId={contact.id} />
          </Suspense>
        </div>
      </div>
    </ContactOptionsProvider>
  )
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:min-h-8"
    >
      <ChevronLeft aria-hidden className="size-4" /> {label}
    </Link>
  )
}

export function DealList({ deals, empty }: { deals: RelatedDeal[]; empty: string }) {
  if (deals.length === 0) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="divide-y">
      {deals.map((deal) => (
        <li key={deal.id}>
          <Link
            href={`/deals/${deal.id}`}
            className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted/50"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{deal.title}</span>
              <span className="block text-muted-foreground">
                {formatCurrency(deal.value, deal.currency)}
              </span>
            </span>
            <Badge variant={deal.stageKind === "won" ? "default" : deal.stageKind === "lost" ? "destructive" : "secondary"}>
              {deal.stageName}
            </Badge>
          </Link>
        </li>
      ))}
    </ul>
  )
}
