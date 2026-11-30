import type { Metadata } from "next"
import { Suspense } from "react"
import { ContactsView } from "@/features/contacts/contacts-view"
import { ListSkeleton } from "@/features/contacts/list-skeleton"
import type { SearchParams } from "@/features/contacts/search"

export const metadata: Metadata = { title: "Contacts" }

export default function ContactsPage({
  searchParams,
}: {
  params: Promise<{ site: string }>
  searchParams: Promise<SearchParams>
}) {
  return (
    <Suspense fallback={<ListSkeleton label="contacts" />}>
      <ContactsView searchParams={searchParams} />
    </Suspense>
  )
}
