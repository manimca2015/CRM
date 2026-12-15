/**
 * The Postgres SQLSTATE of a database error, for logging. Drizzle wraps driver
 * errors (code on `cause`); the driver's own errors carry it directly. Never
 * returns message text: messages can include query parameters, which here are
 * CSV contents.
 */
export function dbErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined
  const { cause, code } = err as { cause?: unknown; code?: unknown }
  const causeCode =
    typeof cause === "object" && cause !== null ? (cause as { code?: unknown }).code : undefined
  if (typeof causeCode === "string") return causeCode
  return typeof code === "string" ? code : undefined
}
