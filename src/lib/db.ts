import "server-only"

import { Pool } from "@neondatabase/serverless"
import type { ExtractTablesWithRelations } from "drizzle-orm"
import { drizzle, type NeonQueryResultHKT } from "drizzle-orm/neon-serverless"
import type { PgDatabase } from "drizzle-orm/pg-core"
import * as schema from "@/db/schema"

const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Add your Neon connection string to .env.")
}

// Reuse one pool across hot reloads in dev and across invocations on a warm
// serverless instance. The WebSocket driver is needed for interactive
// transactions, which is how tenant RLS context is applied (see withTenantDb).
// The pool talks to Neon's pooled (PgBouncer) endpoint, so a page that runs
// several queries in parallel is not held up waiting for a free connection.
const globalForDb = globalThis as unknown as { __crmPool?: Pool }
const pool =
  globalForDb.__crmPool ??
  new Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX) || 10,
    // Opening a connection costs several round trips; keep warm ones around.
    idleTimeoutMillis: 60_000,
  })
globalForDb.__crmPool = pool

/**
 * System connection. Runs as the database owner and BYPASSES row-level
 * security. Use only for work that has no tenant yet (auth, resolving a tenant
 * from a hostname, accepting an invite, webhooks, platform admin).
 * Everything else goes through `withTenantDb` / `ctx.db`.
 */
export const db = drizzle(pool, { schema })

export type Db = typeof db

/**
 * What a query function receives: the Drizzle query API bound to one
 * connection inside one transaction. Both `db.transaction(tx => …)` handles
 * and `withTenantDb` handles satisfy it.
 */
export type Tx = PgDatabase<
  NeonQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>

export type TenantDbScope = {
  tenantId: string
  userId: string
  /** "own" restricts contacts/deals (and what hangs off them) to the user's own. */
  scope: "all" | "own"
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Runs `fn` in a transaction as the unprivileged `crm_app` role with the
 * tenant, user and visibility scope bound for PostgreSQL row-level security.
 * Queries inside must still filter by `tenantId`: RLS is the safety net, and
 * the explicit filter is what lets the planner use the tenant indexes.
 *
 * BEGIN, the three settings and the role switch travel as ONE statement batch,
 * so the overhead on top of the caller's queries is two round trips (open,
 * COMMIT) rather than four. `set_config(..., true)` and the role are
 * transaction-local: they vanish at COMMIT/ROLLBACK, so nothing leaks to the
 * next user of the pooled connection.
 */
export async function withTenantDb<T>(
  scope: TenantDbScope,
  fn: (tx: Tx) => Promise<T>
): Promise<T> {
  // These values come from our own tenant lookup and the verified session,
  // never straight from a request. They are still validated/escaped, because
  // a multi-statement batch cannot use bind parameters.
  if (!UUID_RE.test(scope.tenantId)) throw new Error("Invalid tenant id.")
  if (scope.scope !== "all" && scope.scope !== "own") throw new Error("Invalid scope.")

  const client = await pool.connect()
  let discard = false
  try {
    await client.query(
      `BEGIN; SELECT set_config('app.tenant_id', ${client.escapeLiteral(scope.tenantId)}, true), ` +
        `set_config('app.user_id', ${client.escapeLiteral(scope.userId)}, true), ` +
        `set_config('app.scope', ${client.escapeLiteral(scope.scope)}, true), ` +
        `set_config('role', 'crm_app', true)`
    )
    const result = await fn(drizzle(client, { schema }))
    await client.query("COMMIT")
    return result
  } catch (error) {
    // A clean ROLLBACK resets the role and settings. If even that fails, the
    // connection's state is unknown: discard it rather than hand it to the
    // next request.
    await client.query("ROLLBACK").catch(() => {
      discard = true
    })
    throw error
  } finally {
    client.release(discard)
  }
}
