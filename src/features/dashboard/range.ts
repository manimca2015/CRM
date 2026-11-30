// Date-range, chart-bucket and ratio math for the dashboard. Pure (no I/O, no
// clock): `now` is always passed in. All bucket math is in UTC, matching the
// SQL side (`date_trunc(unit, closed_at at time zone 'UTC')`).

export const RANGE_PRESETS = ["30d", "90d", "year", "all"] as const
export type RangePreset = (typeof RANGE_PRESETS)[number]
export const DEFAULT_RANGE: RangePreset = "90d"

export const RANGE_LABELS: Record<RangePreset, string> = {
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  year: "This year",
  all: "All time",
}

const DAY_MS = 86_400_000

type RawParam = string | string[] | undefined

export function firstParam(raw: RawParam): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw
}

export function parseRange(raw: RawParam): RangePreset {
  const value = firstParam(raw)
  return (RANGE_PRESETS as readonly string[]).includes(value ?? "")
    ? (value as RangePreset)
    : DEFAULT_RANGE
}

/** Inclusive lower bound for `closed_at`, or null for "all time". */
export function rangeStart(preset: RangePreset, now: Date): Date | null {
  switch (preset) {
    case "30d":
      return new Date(now.getTime() - 30 * DAY_MS)
    case "90d":
      return new Date(now.getTime() - 90 * DAY_MS)
    case "year":
      return new Date(Date.UTC(now.getUTCFullYear(), 0, 1))
    case "all":
      return null
  }
}

export type BucketUnit = "week" | "month" | "year"

/** Weekly bars for up to ~4 months, monthly up to ~3 years, yearly beyond. */
export function chooseBucketUnit(start: Date | null, end: Date): BucketUnit {
  if (!start) return "month"
  const days = (end.getTime() - start.getTime()) / DAY_MS
  if (days <= 120) return "week"
  if (days <= 1100) return "month"
  return "year"
}

function bucketStart(date: Date, unit: BucketUnit): Date {
  const y = date.getUTCFullYear()
  const m = date.getUTCMonth()
  if (unit === "year") return new Date(Date.UTC(y, 0, 1))
  if (unit === "month") return new Date(Date.UTC(y, m, 1))
  // ISO week: Monday is the first day (getUTCDay: Sunday = 0).
  const sinceMonday = (date.getUTCDay() + 6) % 7
  return new Date(Date.UTC(y, m, date.getUTCDate() - sinceMonday))
}

function nextBucket(date: Date, unit: BucketUnit): Date {
  const y = date.getUTCFullYear()
  const m = date.getUTCMonth()
  if (unit === "year") return new Date(Date.UTC(y + 1, 0, 1))
  if (unit === "month") return new Date(Date.UTC(y, m + 1, 1))
  return new Date(date.getTime() + 7 * DAY_MS)
}

const toKey = (date: Date) => date.toISOString().slice(0, 10)

/** `YYYY-MM-DD` of the first day of the bucket containing `date`. */
export function bucketKey(date: Date, unit: BucketUnit): string {
  return toKey(bucketStart(date, unit))
}

const MAX_BUCKETS = 120

/** Every bucket key from the one containing `start` to the one containing `end`. */
export function buildBuckets(start: Date, end: Date, unit: BucketUnit): string[] {
  const last = bucketStart(end, unit)
  let cursor = bucketStart(start, unit)
  if (cursor > last) return [toKey(last)]

  const keys: string[] = []
  while (cursor <= last) {
    keys.push(toKey(cursor))
    cursor = nextBucket(cursor, unit)
  }
  // Keep the most recent ones if a range is absurdly long.
  return keys.slice(-MAX_BUCKETS)
}

export type BucketRow = { bucket: string; total: number; count: number }

export function fillBuckets(keys: string[], rows: BucketRow[]): BucketRow[] {
  const byKey = new Map(rows.map((row) => [row.bucket, row]))
  return keys.map((bucket) => byKey.get(bucket) ?? { bucket, total: 0, count: 0 })
}

export function bucketLabel(key: string, unit: BucketUnit): string {
  const date = new Date(`${key}T00:00:00Z`)
  const options: Intl.DateTimeFormatOptions =
    unit === "year"
      ? { year: "numeric" }
      : unit === "month"
        ? { month: "short", year: "2-digit" }
        : { month: "short", day: "numeric" }
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(date)
}

/** won / (won + lost). Null when no deal closed, so the UI can show "—". */
export function winRate(won: number, lost: number): number | null {
  const closed = won + lost
  return closed > 0 ? won / closed : null
}

/** Bar length as a percentage of the largest value, clamped to 0–100. */
export function percentOf(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value <= 0) return 0
  return Math.min(100, (value / max) * 100)
}

export type CurrencyChoice = {
  /** The currency money figures are shown in: the one most deals use. */
  currency: string
  /** Other currencies present. Their amounts are left out of money totals. */
  others: string[]
  otherDeals: number
}

export function pickCurrency(rows: Array<{ currency: string; count: number }>): CurrencyChoice {
  if (rows.length === 0) return { currency: "USD", others: [], otherDeals: 0 }
  const sorted = [...rows].sort(
    (a, b) => b.count - a.count || a.currency.localeCompare(b.currency)
  )
  const [top, ...rest] = sorted
  return {
    currency: top.currency,
    others: rest.map((row) => row.currency).sort(),
    otherDeals: rest.reduce((sum, row) => sum + row.count, 0),
  }
}
