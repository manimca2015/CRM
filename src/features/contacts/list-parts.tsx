import { ArrowRight, SearchX } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"

// Server-rendered pieces shared by the contacts and companies lists.

/** Shown when search/filters (not an empty workspace) leave nothing to list. */
export function NoMatches({ noun, clearHref }: { noun: string; clearHref: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center">
      <SearchX aria-hidden className="mb-3 size-8 text-muted-foreground" />
      <h2 className="text-base font-medium">No {noun} match your search</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Try a different spelling or remove a filter.
      </p>
      <Button
        variant="outline"
        className="mt-5 h-11 md:h-9"
        nativeButton={false}
        render={<Link href={clearHref} />}
      >
        Clear search and filters
      </Button>
    </div>
  )
}

/** Keyset pagination: forward via the cursor, back to the start via the plain URL. */
export function Pagination({
  shown,
  total,
  noun,
  firstHref,
  nextHref,
}: {
  shown: number
  total: number
  noun: string
  /** Set when this is not the first page. */
  firstHref: string | null
  nextHref: string | null
}) {
  return (
    <nav
      aria-label="Pagination"
      className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-muted-foreground">
        Showing {shown.toLocaleString("en-US")} of {total.toLocaleString("en-US")} {noun}
      </p>
      <div className="flex gap-2">
        {firstHref && (
          <Button
            variant="outline"
            className="h-11 flex-1 sm:flex-none md:h-9"
            nativeButton={false}
            render={<Link href={firstHref} />}
          >
            Back to start
          </Button>
        )}
        {nextHref && (
          <Button
            variant="outline"
            className="h-11 flex-1 sm:flex-none md:h-9"
            nativeButton={false}
            render={<Link href={nextHref} />}
          >
            Load more <ArrowRight />
          </Button>
        )}
      </div>
    </nav>
  )
}

/** Label/value row in a detail card. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="col-span-2 min-w-0 break-words">{children}</dd>
    </div>
  )
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-xl border bg-card p-4 text-card-foreground ${className ?? ""}`}>
      <div className="mb-2 flex min-h-9 items-center justify-between gap-2">
        <h2 className="text-sm font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export const EMPTY_VALUE = <span className="text-muted-foreground">—</span>
