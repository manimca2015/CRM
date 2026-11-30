import type { Metadata } from "next"
import { Suspense } from "react"
import {
  DashboardSkeleton,
  DashboardView,
  type DashboardSearchParams,
} from "@/features/dashboard/dashboard-view"

export const metadata: Metadata = { title: "Dashboard" }

export default function DashboardPage({ searchParams }: { searchParams: DashboardSearchParams }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardView searchParams={searchParams} />
    </Suspense>
  )
}
