import { describe, expect, it } from "vitest"
import { fromLocalInputValue, toLocalInputValue } from "./datetime"

describe("datetime-local conversions", () => {
  it("round-trips to the minute in whatever zone the tests run in", () => {
    const iso = "2026-11-28T15:30:00.000Z"
    const local = toLocalInputValue(iso)
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(fromLocalInputValue(local)).toBe(iso)
  })

  it("drops seconds", () => {
    expect(fromLocalInputValue(toLocalInputValue("2026-11-28T15:30:45.123Z"))).toBe(
      "2026-11-28T15:30:00.000Z"
    )
  })

  it("treats empty as no due date and garbage as invalid", () => {
    expect(toLocalInputValue(null)).toBe("")
    expect(toLocalInputValue("nope")).toBe("")
    expect(fromLocalInputValue("")).toBeNull()
    expect(fromLocalInputValue("   ")).toBeNull()
    expect(fromLocalInputValue("nope")).toBeUndefined()
  })
})
