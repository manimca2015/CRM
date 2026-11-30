// Task list filter and due-state logic. Pure: shared by the server query, the
// client list and the tests.

export const TASK_FILTERS = ["mine", "all", "overdue", "completed"] as const
export type TaskFilter = (typeof TASK_FILTERS)[number]

export const TASK_FILTER_LABELS: Record<TaskFilter, string> = {
  mine: "Mine",
  all: "All",
  overdue: "Overdue",
  completed: "Completed",
}

/** The tabs a member sees. "All" needs `records.viewAll`. */
export function visibleTaskFilters(canViewAll: boolean): TaskFilter[] {
  return TASK_FILTERS.filter((filter) => filter !== "all" || canViewAll)
}

export function parseTaskFilter(
  raw: string | string[] | undefined,
  canViewAll: boolean
): TaskFilter {
  const value = Array.isArray(raw) ? raw[0] : raw
  const filter = (TASK_FILTERS as readonly string[]).includes(value ?? "")
    ? (value as TaskFilter)
    : "mine"
  return filter === "all" && !canViewAll ? "mine" : filter
}

export type TaskFilterSpec = {
  /** "mine": assigned to the current member. "all": every task they can see. */
  scope: "mine" | "all"
  status: "open" | "overdue" | "completed"
}

/**
 * What a filter means as a query. Overdue and Completed span the team for
 * members with `records.viewAll`, and only their own tasks for everyone else.
 */
export function taskFilterSpec(filter: TaskFilter, canViewAll: boolean): TaskFilterSpec {
  const teamScope = canViewAll ? "all" : "mine"
  switch (filter) {
    case "mine":
      return { scope: "mine", status: "open" }
    case "all":
      return { scope: teamScope, status: "open" }
    case "overdue":
      return { scope: teamScope, status: "overdue" }
    case "completed":
      return { scope: teamScope, status: "completed" }
  }
}

/**
 * Who may edit or delete a task: its creator, its assignee, or anyone who can
 * assign work (`records.assign`). Completing a task is open to whoever can see it.
 */
export function canManageTask(
  task: { userId: string | null; assigneeId: string | null },
  member: { id: string; canAssign: boolean }
): boolean {
  return member.canAssign || task.userId === member.id || task.assigneeId === member.id
}

export type DueState = "done" | "overdue" | "soon" | "upcoming" | "none"

const DAY_MS = 86_400_000

export function dueState(
  task: { dueDate: Date | string | null; completedAt: Date | string | null },
  now: Date
): DueState {
  if (task.completedAt) return "done"
  if (!task.dueDate) return "none"
  const due = new Date(task.dueDate).getTime()
  if (Number.isNaN(due)) return "none"
  if (due < now.getTime()) return "overdue"
  return due - now.getTime() <= DAY_MS ? "soon" : "upcoming"
}
