import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"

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
const csvText = [...headers, ...rows.flat()].filter((value) => value !== "")

/** Fails if any logged argument contains CSV content. */
function expectNoCsvContent(warn: MockInstance) {
  const logged = JSON.stringify(warn.mock.calls)
  for (const value of csvText) expect(logged).not.toContain(value)
}

describe("suggestMapping", () => {
  let warn: MockInstance

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("applies a valid suggestion for an unmapped column", async () => {
    const call: MappingCaller = vi.fn(async () => [{ column: 1, target: "phone", confidence: "high" as const }])
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result).toEqual({ columns: ["firstName", "phone", null], suggested: [[1, "high"]], aiFailed: false })
    expect(warn).not.toHaveBeenCalled()
  })

  it("ignores suggestions for rule-mapped columns and unknown targets", async () => {
    const call: MappingCaller = async () => [
      { column: 0, target: "email", confidence: "high" },
      { column: 2, target: "nonsense", confidence: "low" },
    ]
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result).toEqual({ columns: ruleColumns, suggested: [], aiFailed: false })
  })

  it("returns the rule mapping and flags the failure when the caller throws", async () => {
    const apiError = Object.assign(new Error("bad request echoing Mobile no 555-0100"), {
      name: "BadRequestError",
      status: 400,
      error: { type: "error", error: { type: "invalid_request_error", message: "Mobile no" } },
    })
    const call: MappingCaller = async () => {
      throw apiError
    }
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result).toEqual({ columns: ruleColumns, suggested: [], aiFailed: true })
    expect(warn).toHaveBeenCalledWith("[ai-mapping] failed", {
      name: "BadRequestError",
      status: 400,
      type: "invalid_request_error",
    })
    expectNoCsvContent(warn)
  })

  it("flags the failure when the caller returns null", async () => {
    const call: MappingCaller = async () => null
    const result = await suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(result).toEqual({ columns: ruleColumns, suggested: [], aiFailed: true })
  })

  it("gives up after 10 seconds and aborts the request", async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const call: MappingCaller = (_prompt, s) => {
      signal = s
      return new Promise(() => {})
    }
    const pending = suggestMapping({ headers, rows, ruleColumns, targets }, call)
    expect(signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(10_000)
    await expect(pending).resolves.toEqual({ columns: ruleColumns, suggested: [], aiFailed: true })
    expect(signal?.aborted).toBe(true)
    expect(warn).toHaveBeenCalledWith("[ai-mapping] timed out")
    expectNoCsvContent(warn)
  })

  it("does not call the model when every column is mapped", async () => {
    const call = vi.fn<MappingCaller>(async () => [])
    const mapped = ["firstName", "phone", "email"]
    const result = await suggestMapping({ headers, rows, ruleColumns: mapped, targets }, call)
    expect(call).not.toHaveBeenCalled()
    expect(result).toEqual({ columns: mapped, suggested: [], aiFailed: false })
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
