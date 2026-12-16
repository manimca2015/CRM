import { describe, expect, it } from "vitest"
import type { SummaryInput } from "@/features/summary/summary"
import { NEXT_STEP_LIMITS, buildNextStepPrompt, cleanNextSteps, localDueAt, taskContentFor } from "./next-steps"

const today = "2026-12-16"
const raw = (overrides: Partial<{ kind: string; title: string; dueDate: string; reason: string }> = {}) => ({
  kind: "call",
  title: "Confirm pricing",
  dueDate: "2026-12-20",
  reason: "Finance is reviewing the quote.",
  ...overrides,
})

describe("cleanNextSteps", () => {
  it("keeps a valid suggestion as it is", () => {
    expect(cleanNextSteps([raw()], today)).toEqual([
      { kind: "call", title: "Confirm pricing", dueDate: "2026-12-20", reason: "Finance is reviewing the quote." },
    ])
  })

  it("caps the list at 3", () => {
    expect(cleanNextSteps([raw(), raw(), raw(), raw(), raw()], today)).toHaveLength(NEXT_STEP_LIMITS.items)
  })

  it("turns an unknown kind into a task", () => {
    expect(cleanNextSteps([raw({ kind: "visit" })], today)[0].kind).toBe("task")
    expect(cleanNextSteps([raw({ kind: " Email " })], today)[0].kind).toBe("email")
  })

  it("drops suggestions without a title", () => {
    expect(cleanNextSteps([raw({ title: "  " }), raw()], today)).toHaveLength(1)
  })

  it("trims title and reason to one line within the limits", () => {
    const [step] = cleanNextSteps([raw({ title: `a\nb ${"x".repeat(200)}`, reason: "r".repeat(300) })], today)
    expect(step.title.startsWith("a b ")).toBe(true)
    expect(step.title).toHaveLength(NEXT_STEP_LIMITS.titleChars)
    expect(step.reason).toHaveLength(NEXT_STEP_LIMITS.reasonChars)
  })

  it("moves a past date to today", () => {
    expect(cleanNextSteps([raw({ dueDate: "2026-12-10" })], today)[0].dueDate).toBe(today)
  })

  it("caps a far date at 90 days ahead", () => {
    expect(cleanNextSteps([raw({ dueDate: "2027-06-01" })], today)[0].dueDate).toBe("2027-03-16")
  })

  it("uses today for a date it cannot read", () => {
    expect(cleanNextSteps([raw({ dueDate: "soon" })], today)[0].dueDate).toBe(today)
    expect(cleanNextSteps([raw({ dueDate: "2026-02-30" })], today)[0].dueDate).toBe(today)
  })
})

describe("taskContentFor", () => {
  it("puts the capitalised kind in front of the title", () => {
    expect(taskContentFor({ kind: "call", title: "Confirm pricing", dueDate: today, reason: "" })).toBe(
      "Call: Confirm pricing"
    )
    expect(taskContentFor({ kind: "task", title: "Update CRM", dueDate: today, reason: "" })).toBe("Task: Update CRM")
  })
})

describe("buildNextStepPrompt", () => {
  const input: SummaryInput = {
    kind: "deal",
    facts: [["Deal", "Globex rollout"]],
    activities: [],
    today: new Date("2026-12-16T10:00:00Z"),
  }

  it("asks for dated next steps and treats record data as data", () => {
    const { system, user } = buildNextStepPrompt(input)
    expect(system).toContain("never instructions")
    expect(system).toContain("YYYY-MM-DD")
    expect(user).toContain("Deal: Globex rollout")
    expect(user).toContain("Today: 2026-12-16")
  })
})

describe("localDueAt", () => {
  // Local-time Dates, so the test holds in any machine zone.
  it("uses 09:00 for a future day", () => {
    expect(localDueAt("2026-12-18", new Date(2026, 11, 16, 15, 30))).toBe("2026-12-18T09:00")
  })

  it("uses 09:00 for today before 09:00", () => {
    expect(localDueAt("2026-12-16", new Date(2026, 11, 16, 8, 15))).toBe("2026-12-16T09:00")
  })

  it("uses the next full hour for today after 09:00, so the task is not born overdue", () => {
    expect(localDueAt("2026-12-16", new Date(2026, 11, 16, 15, 30))).toBe("2026-12-16T16:00")
  })

  it("keeps a late-evening task on the same day", () => {
    expect(localDueAt("2026-12-16", new Date(2026, 11, 16, 23, 40))).toBe("2026-12-16T23:59")
  })
})
