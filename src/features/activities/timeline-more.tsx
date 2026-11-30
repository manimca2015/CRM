"use client"

import { Loader2 } from "lucide-react"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { loadMoreActivities } from "./actions"
import { TimelineItem } from "./timeline-item"
import type { TimelineEntry, TimelineTarget } from "./types"

/**
 * Older entries, fetched a page at a time. `shownIds` are the entries the
 * server already rendered, so a row that shifted between pages (someone logged
 * an activity in the meantime) is not shown twice.
 */
export function TimelineMore({
  target,
  initialOffset,
  shownIds,
}: {
  target: TimelineTarget
  initialOffset: number
  shownIds: string[]
}) {
  const [entries, setEntries] = useState<TimelineEntry[]>([])
  const [offset, setOffset] = useState(initialOffset)
  const [hasMore, setHasMore] = useState(true)
  const [pending, startTransition] = useTransition()

  function loadMore() {
    startTransition(async () => {
      const result = await loadMoreActivities({ ...target, offset })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      const seen = new Set([...shownIds, ...entries.map((entry) => entry.id)])
      setEntries((current) => [
        ...current,
        ...result.data.entries.filter((entry) => !seen.has(entry.id)),
      ])
      setOffset((current) => current + result.data.entries.length)
      setHasMore(result.data.hasMore)
    })
  }

  return (
    <>
      {entries.length > 0 && (
        <ol className="mt-5" aria-label="Older activity">
          {entries.map((entry) => (
            <TimelineItem key={entry.id} entry={entry} />
          ))}
        </ol>
      )}
      {hasMore && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" className="h-11 md:h-9" onClick={loadMore} disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            Show more
          </Button>
        </div>
      )}
    </>
  )
}
