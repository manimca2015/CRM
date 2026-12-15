import { describe, expect, it } from "vitest"
import { collapsePairs, orderPair, pairKey, type DuplicatePair } from "./duplicates"

describe("orderPair", () => {
  it("puts the smaller id first", () => {
    expect(orderPair("b", "a")).toEqual(["a", "b"])
    expect(orderPair("a", "b")).toEqual(["a", "b"])
  })
})

describe("pairKey", () => {
  it("joins the ordered ids", () => {
    expect(pairKey("b", "a")).toBe("a|b")
  })
})

describe("collapsePairs", () => {
  it("keeps one row per pair with the strongest reason", () => {
    const rows: DuplicatePair[] = [
      { a: "a", b: "b", reason: "phone" },
      { a: "a", b: "b", reason: "email" },
      { a: "a", b: "b", reason: "name" },
    ]
    expect(collapsePairs(rows, new Set())).toEqual([{ a: "a", b: "b", reason: "email" }])
  })

  it("drops dismissed pairs", () => {
    const rows: DuplicatePair[] = [
      { a: "a", b: "b", reason: "email" },
      { a: "a", b: "c", reason: "phone" },
    ]
    expect(collapsePairs(rows, new Set(["a|b"]))).toEqual([{ a: "a", b: "c", reason: "phone" }])
  })

  it("caps at 100 by default", () => {
    const rows: DuplicatePair[] = Array.from({ length: 150 }, (_, i) => ({
      a: `a${String(i).padStart(3, "0")}`,
      b: "z",
      reason: "email",
    }))
    expect(collapsePairs(rows, new Set())).toHaveLength(100)
    expect(collapsePairs(rows, new Set(), 10)).toHaveLength(10)
  })

  it("orders email before phone before name, keeping input order within a reason", () => {
    const rows: DuplicatePair[] = [
      { a: "n1", b: "z", reason: "name" },
      { a: "p1", b: "z", reason: "phone" },
      { a: "e1", b: "z", reason: "email" },
      { a: "p2", b: "z", reason: "phone" },
      { a: "e2", b: "z", reason: "email" },
    ]
    expect(collapsePairs(rows, new Set()).map((row) => row.a)).toEqual(["e1", "e2", "p1", "p2", "n1"])
  })
})
