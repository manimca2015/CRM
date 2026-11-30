"use client"

import { ImageIcon, Loader2, Trash2, Upload } from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { formatBytes } from "@/lib/format"
import { removeBrandAssetAction, uploadBrandAssetAction } from "./actions"
import { ConfirmDialog } from "./confirm-dialog"
import { FormError, SettingsSection } from "./ui"
import { useAction } from "./use-action"

type Kind = "logo" | "favicon"

const COPY: Record<Kind, { title: string; hint: string; removed: string }> = {
  logo: {
    title: "Logo",
    hint: "Shown in the sidebar, on the sign-in page and in emails. A wide image with a transparent background works best.",
    removed: "Without a logo, the workspace name is shown instead.",
  },
  favicon: {
    title: "Favicon",
    hint: "The small icon in the browser tab. Use a square image, at least 32 × 32 pixels.",
    removed: "Without a favicon, browsers show the default icon.",
  },
}

function AssetUploader({
  kind,
  url,
  maxBytes,
  accept,
}: {
  kind: Kind
  url: string | null
  maxBytes: number
  accept: string[]
}) {
  const copy = COPY[kind]
  const inputRef = useRef<HTMLInputElement>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const { run, pendingKey, error } = useAction()

  function onFile(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = ""
    if (!file) return
    setLocalError(null)
    // Early feedback only; the server re-checks the actual bytes.
    if (file.size > maxBytes) {
      setLocalError(`That file is ${formatBytes(file.size)}. Images can be up to ${formatBytes(maxBytes)}.`)
      return
    }
    const form = new FormData()
    form.set("kind", kind)
    form.set("file", file)
    run(
      () => uploadBrandAssetAction(form),
      {
        success: `${copy.title} updated.`,
        inline: true,
        transportError:
          "The upload did not go through. The file may be larger than the server accepts; try a smaller image.",
      },
      "upload"
    )
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div className="flex h-20 w-full shrink-0 items-center justify-center rounded-lg border bg-muted/40 p-3 sm:w-40">
        {url ? (
          // Tenant-uploaded asset of unknown dimensions from object storage.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`Current ${kind}`} className="max-h-full max-w-full object-contain" />
        ) : (
          <ImageIcon className="size-6 text-muted-foreground" aria-label={`No ${kind} uploaded`} />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        <div>
          <h3 className="text-sm font-medium">{copy.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {copy.hint} PNG, JPEG, WebP, SVG or ICO, up to {formatBytes(maxBytes)}.
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={accept.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-label={`Choose a ${kind} image`}
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-9"
            disabled={pendingKey !== null}
            onClick={() => inputRef.current?.click()}
          >
            {pendingKey === "upload" ? <Loader2 className="animate-spin" /> : <Upload />}
            {url ? `Replace ${kind}` : `Upload ${kind}`}
          </Button>
          {url && (
            <Button
              type="button"
              variant="ghost"
              className="h-11 text-destructive hover:text-destructive md:h-9"
              disabled={pendingKey !== null}
              onClick={() => setConfirming(true)}
            >
              <Trash2 />
              Remove
            </Button>
          )}
        </div>
        <FormError message={localError ?? error} />
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove the ${kind}?`}
        description={`${copy.removed} The image file is deleted and cannot be restored.`}
        confirmLabel={`Remove ${kind}`}
        pending={pendingKey === "remove"}
        onConfirm={() =>
          run(
            () => removeBrandAssetAction({ kind }),
            { success: `${copy.title} removed.`, onSuccess: () => setConfirming(false) },
            "remove"
          )
        }
      />
    </div>
  )
}

export function BrandAssets({
  logoUrl,
  faviconUrl,
  maxBytes,
  accept,
}: {
  logoUrl: string | null
  faviconUrl: string | null
  maxBytes: number
  accept: string[]
}) {
  return (
    <SettingsSection title="Logo and favicon" description="Changes apply as soon as the upload finishes.">
      <div className="space-y-6">
        <AssetUploader kind="logo" url={logoUrl} maxBytes={maxBytes} accept={accept} />
        <div className="border-t" />
        <AssetUploader kind="favicon" url={faviconUrl} maxBytes={maxBytes} accept={accept} />
      </div>
    </SettingsSection>
  )
}
