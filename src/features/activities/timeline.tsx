import { MessagesSquare } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { requireTenantContext } from "@/lib/context"
import { can } from "@/lib/permissions"
import { isAiAvailable } from "@/lib/ai"
import { listMemberOptions } from "@/features/shared/options"
import { ActivityComposer } from "./composer"
import { listTimeline, parseTimelineTarget } from "./queries"
import { TimelineItem } from "./timeline-item"
import { TimelineMore } from "./timeline-more"
import { TIMELINE_PAGE_SIZE } from "./types"

/**
 * A contact's or deal's activity feed, newest first, with a composer on top.
 * Async Server Component: render it inside <Suspense>. Pass exactly one of
 * contactId / dealId. Renders nothing if the record is not visible to the
 * signed-in member.
 */
export async function ActivityTimeline(props: { contactId?: string; dealId?: string }) {
  const ctx = await requireTenantContext()
  const target = parseTimelineTarget(props)
  if (!target) return null

  // After the request-time read above, so the clock is allowed here.
  const now = new Date()
  const [page, members] = await Promise.all([
    listTimeline(ctx, target, { offset: 0, now }),
    can(ctx.role, "records.assign") ? listMemberOptions(ctx) : Promise.resolve([]),
  ])
  if (!page) return null

  return (
    <section aria-labelledby="activity-timeline-heading" className="grid gap-4">
      <h2 id="activity-timeline-heading" className="text-base font-medium">
        Activity
      </h2>

      <ActivityComposer
        target={target}
        members={members.map((member) => ({ id: member.id, name: member.name }))}
        aiAvailable={isAiAvailable(ctx.tenant.settings)}
      />

      {page.entries.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title="No activity yet"
          description="Log a call, email or meeting, jot down a note, or add a task. It will show up here."
          className="py-10"
        />
      ) : (
        <div>
          <ol>
            {page.entries.map((entry) => (
              <TimelineItem key={entry.id} entry={entry} />
            ))}
          </ol>
          {page.hasMore && (
            <TimelineMore
              target={target}
              initialOffset={TIMELINE_PAGE_SIZE}
              shownIds={page.entries.map((entry) => entry.id)}
            />
          )}
        </div>
      )}
    </section>
  )
}
