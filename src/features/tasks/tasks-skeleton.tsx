import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"

/** Placeholder for the whole tasks page while its data streams in. */
export function TasksSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading tasks">
      <PageHeader
        title="Tasks"
        description="Follow-ups and to-dos for you and your team."
        actions={<Skeleton className="h-11 w-28 md:h-9" />}
      />
      <div className="mb-4 flex gap-2">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-24 rounded-full md:h-9" />
        ))}
      </div>
      <div className="grid gap-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-xl md:h-12" />
        ))}
      </div>
    </div>
  )
}
