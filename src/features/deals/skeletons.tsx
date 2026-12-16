import { Skeleton } from "@/components/ui/skeleton"

const CARDS_PER_COLUMN = [3, 2, 2, 1, 2]

export function BoardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading deals">
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <Skeleton className="h-8 w-28" />
          <Skeleton className="mt-2 h-4 w-56" />
        </div>
        <Skeleton className="h-11 w-28 md:h-8" />
      </div>
      <div className="-mx-4 flex gap-3 overflow-hidden px-4 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
        {CARDS_PER_COLUMN.map((cards, column) => (
          <div
            key={column}
            className="flex w-[85vw] max-w-80 shrink-0 flex-col gap-2 rounded-xl bg-muted/60 p-2 md:w-72 lg:w-auto lg:min-w-36 lg:flex-1 lg:basis-0"
          >
            <div className="px-1 pt-1 pb-2">
              <Skeleton className="h-4 w-24 bg-background" />
              <Skeleton className="mt-2 h-3 w-16 bg-background" />
            </div>
            {Array.from({ length: cards }, (_, card) => (
              <Skeleton key={card} className="h-24 w-full rounded-lg bg-background" />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function DealDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading deal" className="mx-auto max-w-5xl">
      <Skeleton className="mb-4 h-5 w-20" />
      <div className="mb-6 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="mt-2 h-4 w-40" />
        </div>
        <Skeleton className="h-11 w-20 md:h-8" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <PanelSkeleton rows={4} />
          <PanelSkeleton rows={3} />
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </div>
  )
}

export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rounded-xl border p-4" aria-busy="true">
      <Skeleton className="mb-4 h-4 w-24" />
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  )
}
