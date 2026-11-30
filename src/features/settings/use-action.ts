"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import type { ActionResult } from "@/lib/action"

type RunOptions<T> = {
  /** Toast shown on success. Return null from the function form for no toast. */
  success?: string | ((data: T) => string | null)
  onSuccess?: (data: T) => void
  /** Message when the request itself fails (offline, body too large, ...). */
  transportError?: string
  /** Show failures inline (via `error` / `fieldErrors`) instead of as a toast. */
  inline?: boolean
}

/**
 * Runs a Server Action with a pending flag, a result toast and inline errors.
 * `pendingKey` tells apart several buttons sharing one runner.
 */
export function useAction() {
  const [isPending, startTransition] = useTransition()
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  function run<T>(
    action: () => Promise<ActionResult<T>>,
    options: RunOptions<T> = {},
    key = "default"
  ) {
    setError(null)
    setFieldErrors({})
    setPendingKey(key)
    startTransition(async () => {
      let result: ActionResult<T> | undefined
      try {
        result = await action()
      } catch {
        const message =
          options.transportError ?? "Couldn't reach the server. Check your connection and try again."
        if (options.inline) setError(message)
        else toast.error(message)
        return
      }
      // An action that redirects resolves to nothing.
      if (!result) return
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {})
        if (options.inline) setError(result.fieldErrors ? null : result.error)
        else toast.error(result.error)
        return
      }
      const message =
        typeof options.success === "function" ? options.success(result.data) : options.success
      if (message) toast.success(message)
      options.onSuccess?.(result.data)
    })
  }

  return {
    run,
    pending: isPending,
    /** Which `key` is running, or null. */
    pendingKey: isPending ? pendingKey : null,
    error,
    fieldErrors,
    clearErrors: () => {
      setError(null)
      setFieldErrors({})
    },
  }
}
