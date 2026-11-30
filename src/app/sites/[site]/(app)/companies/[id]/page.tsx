import type { Metadata } from "next"
import { Suspense } from "react"
import { CompanyDetail } from "@/features/companies/company-detail"
import { DetailSkeleton } from "@/features/contacts/list-skeleton"

export const metadata: Metadata = { title: "Company" }

export default function CompanyPage({
  params,
}: {
  params: Promise<{ site: string; id: string }>
}) {
  return (
    <Suspense fallback={<DetailSkeleton label="company" />}>
      <CompanyDetail params={params} />
    </Suspense>
  )
}
