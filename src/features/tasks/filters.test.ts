import { describe, expect, it } from "vitest"
import { canManageTask, dueState, parseTaskFilter, taskFilterSpec, visibleTaskFilters } from "./filters"

describe("parseTaskFilter", () => {
  it("defaults to my tasks", () => {
    expect(parseTaskFilter(undefined, true)).toBe("mine")
    expect(parseTaskFilter("nonsense", true)).toBe("mine")
  })

  it("accepts the known filters", () => {
    expect(parseTaskFilter("overdue", false)).toBe("overdue")
    expect(parseTaskFilter("completed", false)).toBe("completed")
    expect(parseTaskFilter(["all", "mine"], true)).toBe("all")
  })

  it("does not let a member without records.viewAll ask for everyone's tasks", () => {
    expect(parseTaskFilter("all", false)).toBe("mine")
  })
})

describe("visibleTaskFilters", () => {
  it("hides All without records.viewAll", () => {
    expect(visibleTaskFilters(true)).toEqual(["mine", "all", "overdue", "completed"])
    expect(visibleTaskFilters(false)).toEqual(["mine", "overdue", "completed"])
  })
})

describe("taskFilterSpec", () => {
  it("mine is always my open tasks", () => {
    expect(taskFilterSpec("mine", true)).toEqual({ scope: "mine", status: "open" })
    expect(taskFilterSpec("mine", false)).toEqual({ scope: "mine", status: "open" })
  })

  it("all is everyone's open tasks", () => {
    expect(taskFilterSpec("all", true)).toEqual({ scope: "all", status: "open" })
  })

  it("overdue and completed cover the team only for members who may see it", () => {
    expect(taskFilterSpec("overdue", true)).toEqual({ scope: "all", status: "overdue" })
    expect(taskFilterSpec("overdue", false)).toEqual({ scope: "mine", status: "overdue" })
    expect(taskFilterSpec("completed", true)).toEqual({ scope: "all", status: "completed" })
    expect(taskFilterSpec("completed", false)).toEqual({ scope: "mine", status: "completed" })
  })

  it("never widens scope if handed 'all' without permission", () => {
    expect(taskFilterSpec("all", false)).toEqual({ scope: "mine", status: "open" })
  })
})

describe("canManageTask", () => {
  const task = { userId: "creator", assigneeId: "assignee" }

  it("allows the creator, the assignee and anyone who can assign", () => {
    expect(canManageTask(task, { id: "creator", canAssign: false })).toBe(true)
    expect(canManageTask(task, { id: "assignee", canAssign: false })).toBe(true)
    expect(canManageTask(task, { id: "manager", canAssign: true })).toBe(true)
  })

  it("refuses a bystander, including on an unassigned task", () => {
    expect(canManageTask(task, { id: "someone", canAssign: false })).toBe(false)
    expect(canManageTask({ userId: null, assigneeId: null }, { id: "someone", canAssign: false })).toBe(false)
  })
})

describe("dueState", () => {
  const now = new Date("2026-11-28T12:00:00Z")

  it("is done once completed, even if it was late", () => {
    expect(dueState({ dueDate: "2026-11-01T00:00:00Z", completedAt: "2026-11-02T00:00:00Z" }, now)).toBe("done")
  })

  it("is none without a due date", () => {
    expect(dueState({ dueDate: null, completedAt: null }, now)).toBe("none")
  })

  it("is overdue strictly after the due time", () => {
    expect(dueState({ dueDate: "2026-11-28T11:59:59Z", completedAt: null }, now)).toBe("overdue")
    expect(dueState({ dueDate: "2026-11-28T12:00:00Z", completedAt: null }, now)).toBe("soon")
  })

  it("is soon within 24 hours, otherwise upcoming", () => {
    expect(dueState({ dueDate: "2026-11-29T11:00:00Z", completedAt: null }, now)).toBe("soon")
    expect(dueState({ dueDate: "2026-11-30T12:00:00Z", completedAt: null }, now)).toBe("upcoming")
  })

  it("accepts Date objects and ignores unparseable dates", () => {
    expect(dueState({ dueDate: new Date("2026-11-01T00:00:00Z"), completedAt: null }, now)).toBe("overdue")
    expect(dueState({ dueDate: "not a date", completedAt: null }, now)).toBe("none")
  })
})
