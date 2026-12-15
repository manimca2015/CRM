import { describe, expect, it } from "vitest"
import {
  clampPageSize,
  decodeCursor,
  encodeCursor,
  firstParam,
  isUuid,
  parseTagParam,
} from "./search"

describe("cursor", () => {
  const cursor = {
    ts: "2026-11-28T10:15:30.123456Z",
    id: "3f2b8c1e-9d4a-4f6b-8a1c-2e5d7f9b0c3a",
  }

  it("round-trips", () => {
    const encoded = encodeCursor(cursor)
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(decodeCursor(encoded)).toEqual(cursor)
  })

  it("rejects anything that is not a cursor we issued", () => {
    expect(decodeCursor(undefined)).toBeNull()
    expect(decodeCursor("")).toBeNull()
    expect(decodeCursor("not base64 !!")).toBeNull()
    expect(decodeCursor(btoa("hello"))).toBeNull()
    expect(decodeCursor(btoa(`${cursor.ts}|not-a-uuid`))).toBeNull()
    expect(decodeCursor(btoa(`now(); drop table x|${cursor.id}`))).toBeNull()
    expect(decodeCursor(btoa(`2026-13-45T99:99:99.000000Z|${cursor.id}`))).toBeNull()
    expect(decodeCursor(["a", "b"])).toBeNull()
  })
})

describe("param helpers", () => {
  it("firstParam picks the first value", () => {
    expect(firstParam(undefined)).toBeUndefined()
    expect(firstParam("a")).toBe("a")
    expect(firstParam(["a", "b"])).toBe("a")
  })

  it("isUuid", () => {
    expect(isUuid("3f2b8c1e-9d4a-4f6b-8a1c-2e5d7f9b0c3a")).toBe(true)
    expect(isUuid("3f2b8c1e")).toBe(false)
    expect(isUuid(undefined)).toBe(false)
    expect(isUuid("3f2b8c1e-9d4a-4f6b-8a1c-2e5d7f9b0c3a' or 1=1")).toBe(false)
  })

  it("clampPageSize", () => {
    expect(clampPageSize(undefined)).toBe(25)
    expect(clampPageSize("abc")).toBe(25)
    expect(clampPageSize("0")).toBe(1)
    expect(clampPageSize("5")).toBe(5)
    expect(clampPageSize("5000")).toBe(100)
  })
})

describe("parseTagParam", () => {
  it("accepts a uuid and rejects anything else", () => {
    const id = "3f2b8c1e-9d4a-4f6b-8a1c-2e5d7f9b0c3a"
    expect(parseTagParam(id)).toBe(id)
    expect(parseTagParam([id, "x"])).toBe(id)
    expect(parseTagParam("nope")).toBeNull()
    expect(parseTagParam(undefined)).toBeNull()
  })
})
