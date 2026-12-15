import { Sparkles } from "lucide-react"

/** Shown instead of the AI tabs' controls when AI is unavailable for the workspace. */
export function AiOffNote() {
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
      <Sparkles className="size-4 shrink-0" aria-hidden />
      AI suggestions are off. Turn them on in Settings → General.
    </p>
  )
}
