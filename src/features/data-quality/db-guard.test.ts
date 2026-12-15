vi.mock("server-only", () => ({}))
vi.mock("@/lib/context", () => ({ getTenantContext: vi.fn() }))
import { afterEach, describe, expect, it, vi } from "vitest"
import { ActionError } from "@/lib/action"
import { guardDb } from "./db-guard"

afterEach(() => vi.restoreAllMocks())

describe("guardDb", () => {
  it("returns the value", async () => {
    await expect(guardDb("x", "m", async () => 5)).resolves.toBe(5)
  })

  it("passes an ActionError through unchanged", async () => {
    const original = new ActionError("original")
    await expect(guardDb("x", "m", async () => { throw original })).rejects.toBe(original)
  })

  it("turns other errors into the message and logs only the code", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const err = { cause: { code: "23505" }, message: "secret" }
    await expect(guardDb("lbl", "Nope", async () => { throw err })).rejects.toEqual(new ActionError("Nope"))
    expect(warn).toHaveBeenCalledWith("[lbl] failed", { code: "23505" })
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret")
  })
})
