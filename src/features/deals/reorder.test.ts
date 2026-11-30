import { describe, expect, it } from "vitest"
import { applyMove, clampIndex, planMove, positionUpdates, type Positioned } from "./reorder"

const rows = (...ids: string[]): Positioned[] => ids.map((id, position) => ({ id, position }))

describe("clampIndex", () => {
  it("keeps an index inside the range", () => {
    expect(clampIndex(2, 5)).toBe(2)
  })
  it("clamps negatives, overshoots and junk", () => {
    expect(clampIndex(-3, 5)).toBe(0)
    expect(clampIndex(99, 5)).toBe(5)
    expect(clampIndex(Number.NaN, 5)).toBe(5)
    expect(clampIndex(1.9, 5)).toBe(1)
  })
})

describe("applyMove", () => {
  const columns = { a: ["1", "2", "3"], b: ["4"], c: [] }

  it("moves a card down within its column", () => {
    expect(applyMove(columns, "1", "a", 2).a).toEqual(["2", "3", "1"])
  })
  it("moves a card up within its column", () => {
    expect(applyMove(columns, "3", "a", 0).a).toEqual(["3", "1", "2"])
  })
  it("moves a card across columns at the given index", () => {
    const next = applyMove(columns, "2", "b", 0)
    expect(next.a).toEqual(["1", "3"])
    expect(next.b).toEqual(["2", "4"])
  })
  it("moves a card into an empty column", () => {
    const next = applyMove(columns, "4", "c", 0)
    expect(next.b).toEqual([])
    expect(next.c).toEqual(["4"])
  })
  it("clamps an index that is out of range", () => {
    expect(applyMove(columns, "1", "a", 50).a).toEqual(["2", "3", "1"])
    expect(applyMove(columns, "1", "b", 50).b).toEqual(["4", "1"])
    expect(applyMove(columns, "3", "b", -4).b).toEqual(["3", "4"])
  })
  it("leaves a single-card column unchanged when the card is dropped on itself", () => {
    expect(applyMove(columns, "4", "b", 0).b).toEqual(["4"])
    expect(applyMove(columns, "4", "b", 7).b).toEqual(["4"])
  })
  it("does not mutate its input and creates an unknown target column", () => {
    const next = applyMove(columns, "1", "z", 0)
    expect(columns.a).toEqual(["1", "2", "3"])
    expect(next.z).toEqual(["1"])
    expect(next.a).toEqual(["2", "3"])
  })
})

describe("positionUpdates", () => {
  it("dense: numbers from zero and reports only rows that changed", () => {
    const current = new Map([["a", 0], ["b", 1], ["c", 2]])
    expect(positionUpdates(["a", "c", "b"], current, true)).toEqual([
      { id: "c", position: 1 },
      { id: "b", position: 2 },
    ])
  })
  it("dense: repairs gaps and duplicates", () => {
    const current = new Map([["a", 0], ["b", 0], ["c", 7]])
    expect(positionUpdates(["a", "b", "c"], current, true)).toEqual([
      { id: "b", position: 1 },
      { id: "c", position: 2 },
    ])
  })
  it("sparse: reuses the cards' own slots so hidden cards keep their place", () => {
    // A rep sees a, b, c at 2, 5, 9; other people's cards sit in between.
    const current = new Map([["a", 2], ["b", 5], ["c", 9]])
    expect(positionUpdates(["c", "a", "b"], current, false)).toEqual([
      { id: "c", position: 2 },
      { id: "a", position: 5 },
      { id: "b", position: 9 },
    ])
  })
  it("sparse: gives an inserted card a slot and keeps slots strictly increasing", () => {
    const current = new Map([["a", 3], ["b", 3]])
    expect(positionUpdates(["a", "new", "b"], current, false)).toEqual([
      { id: "new", position: 4 },
      { id: "b", position: 5 },
    ])
    expect(positionUpdates(["new"], new Map(), false)).toEqual([{ id: "new", position: 0 }])
  })
})

describe("planMove", () => {
  it("moves down within a column", () => {
    const plan = planMove({
      dealId: "1", fromStageId: "a", toStageId: "a", toIndex: 2,
      source: rows("1", "2", "3"), target: rows("1", "2", "3"), dense: true,
    })
    expect(plan).toEqual({
      index: 2,
      dealPosition: 2,
      others: [{ id: "2", position: 0 }, { id: "3", position: 1 }],
    })
  })
  it("moves up within a column", () => {
    const plan = planMove({
      dealId: "3", fromStageId: "a", toStageId: "a", toIndex: 0,
      source: rows("1", "2", "3"), target: rows("1", "2", "3"), dense: true,
    })
    expect(plan.dealPosition).toBe(0)
    expect(plan.others).toEqual([{ id: "1", position: 1 }, { id: "2", position: 2 }])
  })
  it("is a no-op when the card stays where it is", () => {
    const plan = planMove({
      dealId: "2", fromStageId: "a", toStageId: "a", toIndex: 1,
      source: rows("1", "2", "3"), target: rows("1", "2", "3"), dense: true,
    })
    expect(plan).toEqual({ index: 1, dealPosition: 1, others: [] })
  })
  it("moves across columns and closes the gap in the source", () => {
    const plan = planMove({
      dealId: "1", fromStageId: "a", toStageId: "b", toIndex: 1,
      source: rows("1", "2", "3"), target: rows("4", "5"), dense: true,
    })
    expect(plan.index).toBe(1)
    expect(plan.dealPosition).toBe(1)
    expect(plan.others).toEqual([
      { id: "2", position: 0 },
      { id: "3", position: 1 },
      { id: "5", position: 2 },
    ])
  })
  it("moves into an empty column", () => {
    const plan = planMove({
      dealId: "1", fromStageId: "a", toStageId: "c", toIndex: 0,
      source: rows("1"), target: [], dense: true,
    })
    expect(plan).toEqual({ index: 0, dealPosition: 0, others: [] })
  })
  it("clamps a stale index to the end of the target", () => {
    const across = planMove({
      dealId: "1", fromStageId: "a", toStageId: "b", toIndex: 40,
      source: rows("1", "2"), target: rows("4", "5"), dense: true,
    })
    expect(across.index).toBe(2)
    expect(across.dealPosition).toBe(2)
    const within = planMove({
      dealId: "1", fromStageId: "a", toStageId: "a", toIndex: 40,
      source: rows("1", "2"), target: rows("1", "2"), dense: true,
    })
    expect(within.index).toBe(1)
    expect(planMove({
      dealId: "1", fromStageId: "a", toStageId: "b", toIndex: -1,
      source: rows("1"), target: rows("4"), dense: true,
    }).index).toBe(0)
  })
  it("handles a single-card column", () => {
    const plan = planMove({
      dealId: "1", fromStageId: "a", toStageId: "a", toIndex: 3,
      source: rows("1"), target: rows("1"), dense: true,
    })
    expect(plan).toEqual({ index: 0, dealPosition: 0, others: [] })
  })
  it("sparse (rep view): leaves the source alone and slots into the target", () => {
    const plan = planMove({
      dealId: "1", fromStageId: "a", toStageId: "b", toIndex: 0,
      source: [{ id: "1", position: 4 }, { id: "2", position: 6 }],
      target: [{ id: "4", position: 3 }, { id: "5", position: 8 }],
      dense: false,
    })
    expect(plan.dealPosition).toBe(3)
    expect(plan.others).toEqual([{ id: "4", position: 8 }, { id: "5", position: 9 }])
  })
  it("ignores a stale copy of the card in the target rows", () => {
    const plan = planMove({
      dealId: "1", fromStageId: "a", toStageId: "b", toIndex: 0,
      source: rows("1"), target: rows("4", "1"), dense: true,
    })
    expect(plan.dealPosition).toBe(0)
    expect(plan.others).toEqual([{ id: "4", position: 1 }])
  })
})
