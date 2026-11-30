// Conversions for <input type="datetime-local">, which works in the browser's
// own time zone. Run these on the client only, so the zone is the user's.

const pad = (n: number) => String(n).padStart(2, "0")

/** ISO timestamp → "YYYY-MM-DDTHH:mm" in the local zone, or "" if invalid. */
export function toLocalInputValue(value: Date | string | null | undefined): string {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )
}

/**
 * "YYYY-MM-DDTHH:mm" in the local zone → ISO (UTC) timestamp.
 * Returns null for an empty field and undefined for an unparseable one.
 */
export function fromLocalInputValue(value: string): string | null | undefined {
  if (!value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}
