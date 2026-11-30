import { Skeleton } from "@/components/ui/skeleton"

/** Placeholder for a list page (contacts, companies): header, toolbar, rows. */
export function ListSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={`Loading ${label}`}>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-24" />
        </div>
        <Skeleton className="h-11 w-36 md:h-9" />
      </div>
      <div className="mb-4 flex flex-col gap-2 md:flex-row">
        <Skeleton className="h-11 w-full md:h-9 md:w-72" />
        <Skeleton className="h-11 w-full md:h-9 md:w-44" />
      </div>
      <div className="hidden overflow-hidden rounded-xl border md:block">
        <Skeleton className="h-10 w-full rounded-none" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-t px-3 py-3">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-52" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
        ))}
      </div>
      <div className="space-y-3 md:hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-2 rounded-xl border p-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-4 w-32" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Placeholder for a record detail page. */
export function DetailSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={`Loading ${label}`}>
      <Skeleton className="mb-4 h-4 w-28" />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-36" />
        </div>
        <Skeleton className="h-11 w-24 md:h-9" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl lg:col-span-2" />
      </div>
    </div>
  )
}

export function SectionSkeleton() {
  return <Skeleton className="h-40 w-full rounded-xl" />
}
