// URL-param and keyset-cursor helpers shared by the contacts and companies
// lists. Pure: nothing here touches the database. The search text itself is
// turned into a tsquery by `@/features/search/tsquery`.

export const DEFAULT_PAGE_SIZE = 25
export const MAX_PAGE_SIZE = 100

export type SearchParams = Record<string, string | string[] | undefined>

/** Position in a list ordered by `(created_at desc, id desc)`. */
export type Cursor = {
  /** `created_at` in UTC with microseconds, exactly as Postgres stores it. */
  ts: string
  id: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CURSOR_TS = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.\d{6}Z$/

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value)
}

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/** `?tag=` filter: a tag id, or null for anything that is not a uuid. */
export function parseTagParam(value: string | string[] | undefined): string | null {
  const tag = firstParam(value)
  return isUuid(tag) ? tag : null
}

export function clampPageSize(value: string | undefined): number {
  if (value === undefined || !/^\d+$/.test(value)) return DEFAULT_PAGE_SIZE
  return Math.min(MAX_PAGE_SIZE, Math.max(1, Number(value)))
}

export function encodeCursor(cursor: Cursor): string {
  return btoa(`${cursor.ts}|${cursor.id}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** Returns null for anything that is not a well-formed cursor; callers then start from page one. */
export function decodeCursor(value: unknown): Cursor | null {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(value)) return null
  let decoded: string
  try {
    decoded = atob(value.replace(/-/g, "+").replace(/_/g, "/"))
  } catch {
    return null
  }
  const separator = decoded.indexOf("|")
  if (separator < 0) return null
  const ts = decoded.slice(0, separator)
  const id = decoded.slice(separator + 1)
  if (!isUuid(id)) return null
  const match = CURSOR_TS.exec(ts)
  if (!match) return null
  const [, , month, day, hour, minute, second] = match.map(Number)
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null
  }
  return { ts, id }
}

/** Builds `?a=b&c=d` from the defined, non-empty entries. */
export function toQueryString(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ""
}
