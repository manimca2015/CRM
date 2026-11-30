import { describe, expect, it } from "vitest"
import { leavesWithoutOwner } from "./owner-rule"

describe("last owner rule", () => {
  const solo = [
    { id: "m1", role: "owner" as const },
    { id: "m2", role: "admin" as const },
  ]
  const pair = [...solo, { id: "m3", role: "owner" as const }]

  it("blocks demoting or removing the only owner", () => {
    expect(leavesWithoutOwner(solo, "m1", "admin")).toBe(true)
    expect(leavesWithoutOwner(solo, "m1", null)).toBe(true)
  })

  it("allows it when another owner remains", () => {
    expect(leavesWithoutOwner(pair, "m1", "rep")).toBe(false)
    expect(leavesWithoutOwner(pair, "m1", null)).toBe(false)
  })

  it("ignores changes to non-owners and owner-to-owner", () => {
    expect(leavesWithoutOwner(solo, "m2", null)).toBe(false)
    expect(leavesWithoutOwner(solo, "m2", "rep")).toBe(false)
    expect(leavesWithoutOwner(solo, "m1", "owner")).toBe(false)
  })

  it("allows promoting someone to owner", () => {
    expect(leavesWithoutOwner(solo, "m2", "owner")).toBe(false)
  })
})
