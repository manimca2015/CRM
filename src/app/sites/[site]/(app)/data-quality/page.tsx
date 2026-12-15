import type { Metadata } from "next"
import { Suspense } from "react"
import {
  DataQualitySkeleton,
  DataQualityView,
  type DataQualitySearchParams,
} from "@/features/data-quality/data-quality-view"

export const metadata: Metadata = { title: "Data quality" }
// Applies to the Server Actions used on this page (AI suggestions, duplicate scan, merge).
export const maxDuration = 60

export default function DataQualityPage({ searchParams }: { searchParams: DataQualitySearchParams }) {
  return (
    <Suspense fallback={<DataQualitySkeleton />}>
      <DataQualityView searchParams={searchParams} />
    </Suspense>
  )
}
