/** Keeps each value on its own prompt line, whatever it contains. */
export function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim()
}

export type AiOutcome<T> = { ok: true; value: T } | { ok: false }

const TIMED_OUT = Symbol("timed out")

/**
 * What is safe to log about a failure: the error class, HTTP status and API
 * error type. Never the message, request body or prompt, which can echo CRM data.
 */
export function aiErrorMetadata(err: unknown): { name?: string; status?: number; type?: string } {
  if (typeof err !== "object" || err === null) return {}
  const e = err as { name?: unknown; status?: unknown; error?: unknown }
  const body = (typeof e.error === "object" && e.error !== null ? e.error : {}) as {
    type?: unknown
    error?: { type?: unknown } | null
  }
  const type = body.error?.type ?? body.type
  return {
    name: typeof e.name === "string" ? e.name : undefined,
    status: typeof e.status === "number" ? e.status : undefined,
    type: typeof type === "string" ? type : undefined,
  }
}

/**
 * Runs one AI call with a timeout. A null result, a thrown error or a timeout
 * all come back as `{ ok: false }`; the signal is aborted on timeout. Throws
 * and timeouts log one warning with safe metadata; null does not (the caller
 * that returned null is expected to have logged why).
 */
export async function runAiCall<T>(
  label: string,
  call: (signal: AbortSignal) => Promise<T | null>,
  timeoutMs = 10_000,
): Promise<AiOutcome<T>> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve(TIMED_OUT)
    }, timeoutMs)
  })

  try {
    const result = await Promise.race([call(controller.signal), timeout])
    if (result === TIMED_OUT) {
      console.warn(`[${label}] timed out`)
      return { ok: false }
    }
    if (result === null) return { ok: false }
    return { ok: true, value: result }
  } catch (err) {
    console.warn(`[${label}] failed`, aiErrorMetadata(err))
    return { ok: false }
  } finally {
    clearTimeout(timer)
  }
}
