// Shapes shared by the timeline's server and client halves. Dates are ISO
// strings so entries can cross the server/client boundary.

export const LOGGABLE_TYPES = ["note", "call", "email", "meeting"] as const
export type LoggableType = (typeof LOGGABLE_TYPES)[number]

export type ActivityKind = LoggableType | "task" | "system"

export type TimelineTarget = { contactId: string } | { dealId: string }

export type TimelineEntry = {
  id: string
  type: ActivityKind
  content: string
  authorName: string | null
  createdAt: string
  /** "3 days ago", computed on the server at load time. */
  relativeTime: string
  // Task-only fields.
  dueDate: string | null
  completedAt: string | null
  assigneeName: string | null
  overdue: boolean
}

export type TimelinePage = { entries: TimelineEntry[]; hasMore: boolean }

export const TIMELINE_PAGE_SIZE = 50
