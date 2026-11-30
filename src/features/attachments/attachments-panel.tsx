"use client"

import { Download, FileText, Loader2, Paperclip, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useRef, useState, type ChangeEvent } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { useWorkspace } from "@/components/workspace-provider"
import { confirmUpload, deleteAttachment, getDownloadUrl, requestUpload } from "./actions"
import { ACCEPT_ATTRIBUTE, baseMimeType, uploadProblem } from "./rules"

export type AttachmentItem = {
  id: string
  fileName: string
  /** Already formatted, e.g. "1.2 MB". */
  size: string
  /** Already formatted, e.g. "Nov 28, 2026". */
  uploadedOn: string
  uploadedById: string | null
  uploaderName: string | null
}

type Parent = { dealId: string } | { contactId: string }

/** PUTs straight to object storage. XHR, because fetch cannot report upload progress. */
function putFile(url: string, file: File, contentType: string, onProgress: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("PUT", url)
    xhr.setRequestHeader("Content-Type", contentType)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`))
    xhr.onerror = () => reject(new Error("network"))
    xhr.onabort = () => reject(new Error("aborted"))
    xhr.send(file)
  })
}

export function AttachmentsPanel({
  parent,
  items,
  maxBytes,
}: {
  parent: Parent
  items: AttachmentItem[]
  maxBytes: number
}) {
  const { user, can } = useWorkspace()
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [upload, setUpload] = useState<{ name: string; progress: number } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<AttachmentItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  async function uploadOne(file: File): Promise<boolean> {
    const meta = { fileName: file.name, mimeType: file.type, sizeBytes: file.size }
    const problem = uploadProblem(meta, maxBytes)
    if (problem) {
      toast.error(`${file.name}: ${problem}`)
      return false
    }

    setUpload({ name: file.name, progress: 0 })
    const requested = await requestUpload({ ...parent, ...meta })
    if (!requested.ok) {
      toast.error(requested.error)
      return false
    }

    try {
      // Must match the type the URL was signed for.
      await putFile(requested.data.url, file, baseMimeType(file.type), (progress) =>
        setUpload({ name: file.name, progress })
      )
    } catch {
      toast.error(`${file.name} couldn't be uploaded. Check your connection and try again.`)
      return false
    }

    setUpload({ name: file.name, progress: 1 })
    const confirmed = await confirmUpload({ ...parent, key: requested.data.key, fileName: file.name })
    if (!confirmed.ok) {
      toast.error(confirmed.error)
      return false
    }
    return true
  }

  async function onFilesPicked(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    // Let the same file be picked again after a failure.
    event.target.value = ""
    if (files.length === 0) return

    let attached = 0
    try {
      for (const file of files) {
        if (await uploadOne(file)) attached++
      }
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setUpload(null)
    }
    if (attached > 0) {
      toast.success(attached === 1 ? "File attached." : `${attached} files attached.`)
      router.refresh()
    }
  }

  async function download(item: AttachmentItem) {
    setBusyId(item.id)
    try {
      const result = await getDownloadUrl({ attachmentId: item.id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      // The presigned URL answers with `Content-Disposition: attachment`, so
      // the browser saves the file and this page stays where it is. No new
      // tab: nothing for a popup blocker to stop.
      window.location.assign(result.data.url)
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setBusyId(null)
    }
  }

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    try {
      const result = await deleteAttachment({ attachmentId: toDelete.id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("File deleted.")
      setToDelete(null)
      router.refresh()
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setDeleting(false)
    }
  }

  const uploading = upload !== null
  const percent = upload ? Math.round(upload.progress * 100) : 0

  return (
    <section aria-labelledby="attachments-heading" className="rounded-xl border bg-card text-card-foreground">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 id="attachments-heading" className="text-sm font-medium">
          Files{items.length > 0 && <span className="ml-1.5 text-muted-foreground">{items.length}</span>}
        </h2>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={onFilesPicked}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-8"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="animate-spin" /> : <Paperclip />}
          {uploading ? "Uploading…" : "Attach file"}
        </Button>
      </div>

      {upload && (
        <div className="border-b px-4 py-3" role="status" aria-live="polite">
          <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{upload.name}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {percent < 100 ? `${percent}%` : "Finishing…"}
            </span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={`Uploading ${upload.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-150"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      {items.length === 0 ? (
        !upload && (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No files yet. Attach quotes, contracts or anything else worth keeping with this record.
          </p>
        )
      ) : (
        <ul className="divide-y">
          {items.map((item) => {
            const mayDelete = can("records.delete") || item.uploadedById === user.id
            const busy = busyId === item.id
            return (
              <li key={item.id} className="flex items-center gap-3 px-4 py-2">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.fileName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[item.size, item.uploaderName, item.uploadedOn].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-8"
                  aria-label={`Download ${item.fileName}`}
                  disabled={busy}
                  onClick={() => download(item)}
                >
                  {busy ? <Loader2 className="animate-spin" /> : <Download />}
                </Button>
                {mayDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 text-muted-foreground hover:text-destructive md:size-8"
                    aria-label={`Delete ${item.fileName}`}
                    onClick={() => setToDelete(item)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <AlertDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setToDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete?.fileName} will be removed for everyone. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-8" disabled={deleting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 md:h-8"
              disabled={deleting}
              onClick={confirmDelete}
            >
              {deleting && <Loader2 className="animate-spin" />}
              Delete file
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
