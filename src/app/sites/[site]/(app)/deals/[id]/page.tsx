import type { Metadata } from "next"
import { Suspense } from "react"
import { DealDetailPage } from "@/features/deals/deals-page"
import { DealDetailSkeleton } from "@/features/deals/skeletons"

export const metadata: Metadata = { title: "Deal" }

type Params = Promise<{ site: string; id: string }>

export default function DealPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<DealDetailSkeleton />}>
      <DealDetailPage params={params} />
    </Suspense>
  )
}
