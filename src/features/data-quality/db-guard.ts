import { unstable_rethrow } from "next/navigation"
import { dbErrorCode } from "@/features/csv/db-error"
import { ActionError } from "@/lib/action"

/**
 * Runs database work for an action. ActionErrors and Next control-flow errors
 * pass through; anything else logs only its SQLSTATE and becomes `message`.
 */
export async function guardDb<T>(label: string, message: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    unstable_rethrow(err)
    if (err instanceof ActionError) throw err
    console.warn(`[${label}] failed`, { code: dbErrorCode(err) })
    throw new ActionError(message)
  }
}
