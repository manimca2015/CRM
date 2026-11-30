// Display formatting shared by server and client components. A fixed locale
// keeps server-rendered and hydrated output identical.

const LOCALE = "en-US"

export function fullName(person: { firstName: string; lastName: string }) {
  return `${person.firstName} ${person.lastName}`.trim()
}

export function formatCurrency(value: number | string, currency = "USD") {
  const amount = typeof value === "string" ? Number(value) : value
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(Number.isFinite(amount) ? amount : 0)
  } catch {
    // Unknown currency code.
    return `${currency} ${amount}`
  }
}

/** 1,234 → "1.2K", for dense dashboard figures. */
export function formatCompactCurrency(value: number | string, currency = "USD") {
  const amount = typeof value === "string" ? Number(value) : value
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(Number.isFinite(amount) ? amount : 0)
  } catch {
    return `${currency} ${amount}`
  }
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat(LOCALE).format(value)
}

export function formatPercent(fraction: number) {
  return new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 0 }).format(
    Number.isFinite(fraction) ? fraction : 0
  )
}

/** "Nov 28, 2026". Accepts a Date, ISO timestamp, or a `YYYY-MM-DD` date column. */
export function formatDate(value: Date | string | null | undefined) {
  if (!value) return ""
  // A bare date has no time zone; pin it to UTC so it never shifts a day.
  const dateOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = dateOnly ? new Date(`${value}T00:00:00Z`) : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat(LOCALE, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: dateOnly ? "UTC" : undefined,
  }).format(date)
}

export function formatDateTime(value: Date | string | null | undefined) {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat(LOCALE, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date)
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

/** "3 days ago", "in 2 hours". `now` is injectable for tests. */
export function formatRelative(value: Date | string, now: Date = new Date()) {
  const date = new Date(value)
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" })
  const steps: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ]
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  }
  return "just now"
}
