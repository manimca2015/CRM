import {
  CalendarClock,
  CheckSquare,
  History,
  Mail,
  Phone,
  StickyNote,
  type LucideIcon,
} from "lucide-react"
import { TimelineTask } from "./timeline-task"
import type { ActivityKind, TimelineEntry } from "./types"

// No hooks and no server-only imports: rendered by the server timeline and by
// the client "show more" list alike.

const KIND: Record<ActivityKind, { icon: LucideIcon; verb: string; label: string }> = {
  note: { icon: StickyNote, verb: "added a note", label: "Note" },
  call: { icon: Phone, verb: "logged a call", label: "Call" },
  email: { icon: Mail, verb: "logged an email", label: "Email" },
  meeting: { icon: CalendarClock, verb: "logged a meeting", label: "Meeting" },
  task: { icon: CheckSquare, verb: "added a task", label: "Task" },
  system: { icon: History, verb: "", label: "Update" },
}

function When({ entry }: { entry: TimelineEntry }) {
  return (
    <time dateTime={entry.createdAt} title={entry.createdAt.slice(0, 16).replace("T", " ") + " UTC"}>
      {entry.relativeTime}
    </time>
  )
}

export function TimelineItem({ entry }: { entry: TimelineEntry }) {
  const kind = KIND[entry.type]
  const Icon = kind.icon
  const author = entry.authorName ?? "Someone"

  // Audit entries (stage changes and the like) are deliberately quieter.
  if (entry.type === "system") {
    return (
      <li className="relative flex gap-3 pb-5 last:pb-0">
        <span
          aria-hidden
          className="absolute top-8 bottom-0 left-4 w-px -translate-x-1/2 bg-border [li:last-child>&]:hidden"
        />
        <span className="flex size-8 shrink-0 items-center justify-center" aria-hidden>
          <span className="flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground">
            <Icon className="size-3" />
          </span>
        </span>
        <p className="min-w-0 flex-1 pt-1.5 text-xs text-muted-foreground">
          <span className="sr-only">{kind.label}: </span>
          <span className="break-words">{entry.content}</span>
          <span aria-hidden> · </span>
          <span className="whitespace-nowrap">
            {entry.authorName ? `${entry.authorName}, ` : ""}
            <When entry={entry} />
          </span>
        </p>
      </li>
    )
  }

  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      <span
        aria-hidden
        className="absolute top-8 bottom-0 left-4 w-px -translate-x-1/2 bg-border [li:last-child>&]:hidden"
      />
      <span
        aria-hidden
        className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="pt-1.5 text-sm">
          <span className="font-medium">{author}</span>{" "}
          <span className="text-muted-foreground">
            {kind.verb}
            <span aria-hidden> · </span>
            <When entry={entry} />
          </span>
        </p>
        <div className="mt-1.5">
          {entry.type === "task" ? (
            <TimelineTask key={`${entry.id}-${entry.completedAt ?? "open"}`} entry={entry} />
          ) : (
            <p className="text-sm break-words whitespace-pre-wrap text-foreground/90">
              {entry.content}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}
