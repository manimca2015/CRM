import { Sparkles } from "lucide-react"

export type AiOffReason = "no-key" | "tenant-off"

const COPY: Record<AiOffReason, string> = {
  "no-key": "AI suggestions aren't set up on this server.",
  "tenant-off": "AI suggestions are turned off for this workspace. An admin can turn them on in Settings → General.",
}

/** Shown instead of the AI tabs' controls when AI is unavailable for the workspace. */
export function AiOffNote({ reason }: { reason: AiOffReason }) {
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
      <Sparkles className="size-4 shrink-0" aria-hidden />
      {COPY[reason]}
    </p>
  )
}
