import { afterEach, describe, expect, it, vi } from "vitest"
import { runAiCall } from "./ai-call"

afterEach(() => vi.restoreAllMocks())

describe("runAiCall", () => {
  it("returns the value", async () => {
    expect(await runAiCall("t", async () => 42)).toEqual({ ok: true, value: 42 })
  })

  it("treats null as failure", async () => {
    expect(await runAiCall("t", async () => null)).toEqual({ ok: false })
  })

  it("logs only safe metadata when the call throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const err = { status: 500, error: { error: { type: "api_error" } }, message: "secret row" }
    const result = await runAiCall("t", async () => {
      throw err
    })
    expect(result).toEqual({ ok: false })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toBe("[t] failed")
    expect(warn.mock.calls[0][1]).toMatchObject({ status: 500, type: "api_error" })
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret row")
  })

  it("times out and aborts the signal", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    let seen: AbortSignal | undefined
    const result = await runAiCall(
      "t",
      (signal) => {
        seen = signal
        return new Promise<never>(() => {})
      },
      20,
    )
    expect(result).toEqual({ ok: false })
    expect(seen?.aborted).toBe(true)
    expect(warn).toHaveBeenCalledWith("[t] timed out")
  })
})
