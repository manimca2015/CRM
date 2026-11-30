import "server-only"

import { and, desc, eq } from "drizzle-orm"
import { attachments, users } from "@/db/schema"
import { requireTenantContext } from "@/lib/context"
import { formatBytes, formatDate } from "@/lib/format"
import { MAX_ATTACHMENT_BYTES } from "@/lib/storage"
import { AttachmentsPanel, type AttachmentItem } from "./attachments-panel"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Files attached to a deal or a contact. Async Server Component: render it
 * inside `<Suspense>` and pass exactly one of `contactId` / `dealId`.
 */
export async function Attachments(props: { contactId?: string; dealId?: string }) {
  const parentId = props.dealId ?? props.contactId
  if (!parentId || !UUID_RE.test(parentId)) return null
  const parent: { dealId: string } | { contactId: string } = props.dealId
    ? { dealId: parentId }
    : { contactId: parentId }

  const ctx = await requireTenantContext()
  const rows = await ctx.db((tx) =>
    tx
      .select({
        id: attachments.id,
        fileName: attachments.fileName,
        sizeBytes: attachments.sizeBytes,
        createdAt: attachments.createdAt,
        uploadedBy: attachments.uploadedBy,
        uploaderName: users.name,
        uploaderEmail: users.email,
      })
      .from(attachments)
      .leftJoin(users, eq(users.id, attachments.uploadedBy))
      .where(
        and(
          eq(attachments.tenantId, ctx.tenant.id),
          "dealId" in parent
            ? eq(attachments.dealId, parent.dealId)
            : eq(attachments.contactId, parent.contactId)
        )
      )
      .orderBy(desc(attachments.createdAt), desc(attachments.id))
      .limit(200)
  )

  // Formatted here so server and browser never disagree about the time zone.
  const items: AttachmentItem[] = rows.map((row) => ({
    id: row.id,
    fileName: row.fileName,
    size: formatBytes(row.sizeBytes),
    uploadedOn: formatDate(row.createdAt),
    uploadedById: row.uploadedBy,
    uploaderName: row.uploadedBy ? row.uploaderName || row.uploaderEmail : null,
  }))

  return <AttachmentsPanel parent={parent} items={items} maxBytes={MAX_ATTACHMENT_BYTES} />
}
