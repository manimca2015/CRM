import { Skeleton } from "@/components/ui/skeleton"

export default function AdminLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6 md:px-6" aria-busy="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-11 w-full max-w-sm" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}
