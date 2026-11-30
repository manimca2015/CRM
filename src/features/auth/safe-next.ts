/**
 * Post-login destination from a `?next=` param. Only same-site absolute paths
 * are allowed, so the login page cannot be used as an open redirect.
 */
export function safeNext(value: string | string[] | undefined, fallback = "/dashboard") {
  const next = Array.isArray(value) ? value[0] : value
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return fallback
  }
  return next
}
