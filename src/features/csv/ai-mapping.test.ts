import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { suggestMapping, type MappingCaller } from "./ai-mapping"
import type { ImportTarget } from "./csv"

const targets: ImportTarget[] = [
  { key: "firstName", label: "First name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
]

const headers = ["First", "Mobile no", "Notes"]
const rows = [
  ["Ada", "555-0100", "met at expo"],
  ["Grace", "555-0101", ""],
]
const ruleColumns: Array<string | null> = ["firstName", null, null]

describe("suggestMapping", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("applies a valid suggestion for an unmapped column", async () => {
    const call: MappingCaller = vi.fn(async () => [{ column: 1, target: "phone", confidence: "high" as const }])
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result.columns).toEqual(["firstName", "phone", null])
    expect(result.suggested).toEqual([[1, "high"]])
  })

  it("ignores suggestions for rule-mapped columns and unknown targets", async () => {
    const call: MappingCaller = async () => [
      { column: 0, target: "email", confidence: "high" },
      { column: 2, target: "nonsense", confidence: "low" },
    ]
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result.columns).toEqual(ruleColumns)
    expect(result.suggested).toEqual([])
  })

  it("returns the rule mapping when the caller throws", async () => {
    const call: MappingCaller = async () => {
      throw new Error("network down")
    }
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result).toEqual({ columns: ruleColumns, suggested: [] })
  })

  it("returns the rule mapping when the caller returns null", async () => {
    const call: MappingCaller = async () => null
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result).toEqual({ columns: ruleColumns, suggested: [] })
  })

  it("gives up after 10 seconds", async () => {
    vi.useFakeTimers()
    const call: MappingCaller = () => new Promise(() => {})
    const pending = suggestMapping({ headers, rows, ruleColumns, targets }, call)
    await vi.advanceTimersByTimeAsync(10_000)
    await expect(pending).resolves.toEqual({ columns: ruleColumns, suggested: [] })
  })

  it("does not call the model when every column is mapped", async () => {
    const call = vi.fn<MappingCaller>(async () => [])
    const mapped = ["firstName", "phone", "email"]
    const result = await suggestMapping({ headers, rows, ruleColumns: mapped, targets }, call)
    expect(call).not.toHaveBeenCalled()
    expect(result).toEqual({ columns: mapped, suggested: [] })
  })

  it("sends only unmapped columns to the model, with targets in the system part", async () => {
    const call = vi.fn<MappingCaller>(async () => [])
    await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    const prompt = call.mock.calls[0][0]
    expect(prompt.system).toContain("phone: Phone")
    expect(prompt.user).toContain("1 | Mobile no | 555-0100")
    expect(prompt.user).toContain("2 | Notes |")
    expect(prompt.user).not.toContain("0 | First")
  })
})
