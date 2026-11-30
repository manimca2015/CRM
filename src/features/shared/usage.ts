import "server-only"

import { sql } from "drizzle-orm"
import type { Tx } from "@/lib/db"

// Tenant-wide usage for plan limits. These call SECURITY DEFINER functions
// (migration 0005) because a rep's own queries only see the rep's rows, and a
// limit checked against that partial count could be exceeded.

/** Contacts in the whole workspace, regardless of who is asking. */
export async function tenantContactCount(tx: Tx) {
  const result = await tx.execute(sql`select app_tenant_contact_count() as total`)
  return Number(result.rows[0]?.total ?? 0)
}

/** Bytes of attachments in the whole workspace, regardless of who is asking. */
export async function tenantStorageBytes(tx: Tx) {
  const result = await tx.execute(sql`select app_tenant_storage_bytes() as total`)
  return Number(result.rows[0]?.total ?? 0)
}
