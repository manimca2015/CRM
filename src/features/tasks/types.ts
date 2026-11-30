// Task shapes passed from the server to the client list. Dates are ISO strings.

export type TaskItem = {
  id: string
  content: string
  dueDate: string | null
  completedAt: string | null
  createdAt: string
  /** Who created it. */
  userId: string | null
  assigneeId: string | null
  assigneeName: string | null
  /**
   * The linked record. `name` is null when the task is linked to a record this
   * member cannot see, in which case no link is rendered.
   */
  contact: { id: string; name: string | null } | null
  deal: { id: string; name: string | null } | null
}

export type PersonOption = { id: string; name: string }
export type RecordOption = { id: string; label: string }

export type TaskFormOptions = {
  members: PersonOption[]
  contacts: RecordOption[]
  deals: RecordOption[]
}
