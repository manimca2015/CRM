import type { NextRequest } from "next/server"
import { customInputValue } from "@/features/contacts/custom-fields"
import { fetchContactPage, parseContactFilters } from "@/features/contacts/queries"
import type { Cursor } from "@/features/contacts/search"
import { csvRow } from "@/features/csv/csv"
import { tagsForContacts } from "@/features/tags/queries"
import { getTenantContext } from "@/lib/context"
import { can } from "@/lib/permissions"

const BATCH = 1000

/**
 * Streams the contacts matching the current list filters (`q`, `owner`,
 * `company`, `tag`) as CSV, tags included. Read in keyset batches so memory stays flat however many
 * contacts there are. Every cell goes through `csvRow`, which neutralises
 * spreadsheet formulas.
 */
export async function GET(request: NextRequest) {
  const ctx = await getTenantContext()
  if (!ctx) return new Response("Sign in to export contacts.", { status: 401 })
  if (!can(ctx.role, "records.export")) {
    return new Response("You don't have permission to export contacts.", { status: 403 })
  }

  const filters = parseContactFilters(Object.fromEntries(request.nextUrl.searchParams))
  const defs = ctx.tenant.settings.customFields?.contact ?? []
  const encoder = new TextEncoder()
  let cursor: Cursor | null = null
  let started = false
  let done = false

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!started) {
          started = true
          // The BOM makes Excel read the file as UTF-8.
          controller.enqueue(
            encoder.encode(
              "﻿" +
                csvRow([
                  "First name",
                  "Last name",
                  "Email",
                  "Phone",
                  "Company",
                  "Owner",
                  "Created",
                  "Tags",
                  ...defs.map((def) => def.label),
                ])
            )
          )
          return
        }
        if (done) {
          controller.close()
          return
        }

        const rows = await fetchContactPage(ctx, filters, cursor, BATCH)
        if (rows.length > 0) {
          const rowTags = await tagsForContacts(ctx, rows.map((row) => row.id))
          controller.enqueue(
            encoder.encode(
              rows
                .map((row) =>
                  csvRow([
                    row.firstName,
                    row.lastName,
                    row.email,
                    row.phone,
                    row.companyName,
                    row.ownerName,
                    row.createdAt.toISOString().slice(0, 10),
                    // "; " matches what the importer splits on.
                    (rowTags.get(row.id) ?? []).map((tag) => tag.name).join("; "),
                    // Raw values (ISO dates, plain numbers) so the file re-imports cleanly.
                    ...defs.map((def) => customInputValue(row.customFields[def.key])),
                  ])
                )
                .join("")
            )
          )
          const last = rows[rows.length - 1]
          cursor = { ts: last.cursorTs, id: last.id }
        }
        if (rows.length < BATCH) {
          done = true
          controller.close()
        }
      } catch (error) {
        console.error("[contacts export]", error)
        controller.error(error)
      }
    },
  })

  const date = new Date().toISOString().slice(0, 10)
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contacts-${date}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
