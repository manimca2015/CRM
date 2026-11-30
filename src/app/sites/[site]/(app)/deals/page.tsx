import type { Metadata } from "next"
import { Suspense } from "react"
import { DealsBoardPage } from "@/features/deals/deals-page"
import { BoardSkeleton } from "@/features/deals/skeletons"

export const metadata: Metadata = { title: "Deals" }

export default function DealsPage() {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <DealsBoardPage />
    </Suspense>
  )
}
