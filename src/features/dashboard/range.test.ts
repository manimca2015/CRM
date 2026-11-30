import { describe, expect, it } from "vitest"
import {
  bucketKey,
  buildBuckets,
  chooseBucketUnit,
  fillBuckets,
  parseRange,
  percentOf,
  pickCurrency,
  rangeStart,
  winRate,
} from "./range"

const now = new Date("2026-11-28T15:30:00Z")

describe("parseRange", () => {
  it("accepts the presets and falls back to the default", () => {
    expect(parseRange("30d")).toBe("30d")
    expect(parseRange("year")).toBe("year")
    expect(parseRange("all")).toBe("all")
    expect(parseRange(undefined)).toBe("90d")
    expect(parseRange("drop table")).toBe("90d")
    expect(parseRange(["30d", "all"])).toBe("30d")
  })
})

describe("rangeStart", () => {
  it("computes the start of each preset", () => {
    expect(rangeStart("30d", now)?.toISOString()).toBe("2026-10-29T15:30:00.000Z")
    expect(rangeStart("90d", now)?.toISOString()).toBe("2026-08-30T15:30:00.000Z")
    expect(rangeStart("year", now)?.toISOString()).toBe("2026-01-01T00:00:00.000Z")
    expect(rangeStart("all", now)).toBeNull()
  })
})

describe("buckets", () => {
  it("uses weeks for short spans, months for long ones, years beyond that", () => {
    expect(chooseBucketUnit(new Date("2026-10-29T00:00:00Z"), now)).toBe("week")
    expect(chooseBucketUnit(new Date("2026-08-30T00:00:00Z"), now)).toBe("week")
    expect(chooseBucketUnit(new Date("2026-01-01T00:00:00Z"), now)).toBe("month")
    expect(chooseBucketUnit(new Date("2020-01-01T00:00:00Z"), now)).toBe("year")
    expect(chooseBucketUnit(null, now)).toBe("month")
  })

  it("keys a week by its Monday (UTC), like date_trunc('week')", () => {
    // 2026-11-28 is a Saturday.
    expect(bucketKey(now, "week")).toBe("2026-11-23")
    expect(bucketKey(new Date("2026-11-23T00:00:00Z"), "week")).toBe("2026-11-23")
    expect(bucketKey(new Date("2026-11-22T23:59:59Z"), "week")).toBe("2026-11-16")
    expect(bucketKey(now, "month")).toBe("2026-11-01")
    expect(bucketKey(now, "year")).toBe("2026-01-01")
  })

  it("lists every bucket between two dates, inclusive", () => {
    expect(buildBuckets(new Date("2026-11-05T10:00:00Z"), now, "week")).toEqual([
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
    ])
    expect(buildBuckets(new Date("2026-09-15T00:00:00Z"), now, "month")).toEqual([
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
    ])
    expect(buildBuckets(new Date("2025-12-31T00:00:00Z"), now, "year")).toEqual([
      "2025-01-01",
      "2026-01-01",
    ])
  })

  it("returns one bucket when start is after end, and caps runaway ranges", () => {
    expect(buildBuckets(now, new Date("2026-01-01T00:00:00Z"), "month")).toEqual(["2026-01-01"])
    expect(buildBuckets(new Date("1900-01-01T00:00:00Z"), now, "week").length).toBeLessThanOrEqual(120)
  })

  it("fills buckets that have no rows with zero", () => {
    const filled = fillBuckets(
      ["2026-11-09", "2026-11-16", "2026-11-23"],
      [{ bucket: "2026-11-16", total: 5400, count: 1 }]
    )
    expect(filled).toEqual([
      { bucket: "2026-11-09", total: 0, count: 0 },
      { bucket: "2026-11-16", total: 5400, count: 1 },
      { bucket: "2026-11-23", total: 0, count: 0 },
    ])
  })
})

describe("winRate", () => {
  it("is won / (won + lost)", () => {
    expect(winRate(3, 1)).toBe(0.75)
    expect(winRate(0, 4)).toBe(0)
  })

  it("is null, not NaN, when nothing closed", () => {
    expect(winRate(0, 0)).toBeNull()
  })
})

describe("percentOf", () => {
  it("returns a 0–100 bar width", () => {
    expect(percentOf(50, 200)).toBe(25)
    expect(percentOf(300, 200)).toBe(100)
    expect(percentOf(-5, 200)).toBe(0)
  })

  it("survives a zero or invalid maximum", () => {
    expect(percentOf(10, 0)).toBe(0)
    expect(percentOf(0, 0)).toBe(0)
    expect(percentOf(Number.NaN, 10)).toBe(0)
  })
})

describe("pickCurrency", () => {
  it("picks the currency with the most deals and lists the rest", () => {
    expect(
      pickCurrency([
        { currency: "EUR", count: 2 },
        { currency: "USD", count: 9 },
        { currency: "GBP", count: 1 },
      ])
    ).toEqual({ currency: "USD", others: ["EUR", "GBP"], otherDeals: 3 })
  })

  it("breaks ties alphabetically so the choice is stable", () => {
    expect(
      pickCurrency([
        { currency: "USD", count: 2 },
        { currency: "EUR", count: 2 },
      ]).currency
    ).toBe("EUR")
  })

  it("defaults to USD for a tenant with no deals", () => {
    expect(pickCurrency([])).toEqual({ currency: "USD", others: [], otherDeals: 0 })
  })
})
