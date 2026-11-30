import type { Metadata } from "next"
import { Suspense } from "react"
import { CompaniesView } from "@/features/companies/companies-view"
import { ListSkeleton } from "@/features/contacts/list-skeleton"
import type { SearchParams } from "@/features/contacts/search"

export const metadata: Metadata = { title: "Companies" }

export default function CompaniesPage({
  searchParams,
}: {
  params: Promise<{ site: string }>
  searchParams: Promise<SearchParams>
}) {
  return (
    <Suspense fallback={<ListSkeleton label="companies" />}>
      <CompaniesView searchParams={searchParams} />
    </Suspense>
  )
}
