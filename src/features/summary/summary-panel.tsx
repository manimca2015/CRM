"use client"

import { Copy, Info, Sparkles } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useAction } from "@/features/settings/use-action"
import { summarizeRecord } from "./actions"
import type { RecordSummary } from "./summary"

const FAILED = "Couldn't summarize. Try again."
const NO_HISTORY = "Not enough history to summarize yet."

function asText(summary: RecordSummary): string {
  const parts = [`Status: ${summary.status}`]
  if (summary.lastTouch) parts.push(`Last touch: ${summary.lastTouch}`)
  if (summary.openItems.length > 0) parts.push(["Open items:", ...summary.openItems.map((i) => `- ${i}`)].join("\n"))
  if (summary.risks.length > 0) parts.push(["Risks / questions:", ...summary.risks.map((i) => `- ${i}`)].join("\n"))
  return parts.join("\n\n")
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

/** "Summarize" card for a contact or deal. The brief is shown, never saved. */
export function SummaryPanel({ kind, id }: { kind: "contact" | "deal"; id: string }) {
  const headingId = useId()
  const { run, pending, error: actionError, fieldErrors } = useAction()
  // A rejected request (bad id) has field errors and no message; still say something.
  const error = actionError ?? (Object.keys(fieldErrors).length > 0 ? FAILED : null)
  const [summary, setSummary] = useState<RecordSummary | null>(null)
  const [noHistory, setNoHistory] = useState(false)

  function summarize() {
    run(
      () => summarizeRecord({ kind, id, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      {
        inline: true,
        onSuccess: (data) => {
          if (data === "no-history") {
            setSummary(null)
            setNoHistory(true)
            toast.info(NO_HISTORY)
          } else if (!data.status) {
            setSummary(null)
            setNoHistory(false)
            toast.error(FAILED)
          } else {
            setNoHistory(false)
            setSummary(data)
          }
        },
      },
      "summarize"
    )
  }

  async function copy() {
    if (!summary) return
    try {
      await navigator.clipboard.writeText(asText(summary))
      toast.success("Summary copied.")
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.")
    }
  }

  return (
    <section aria-labelledby={headingId} aria-busy={pending} className="rounded-xl border bg-card text-card-foreground">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <h2 id={headingId} className="flex items-center gap-1.5 text-sm font-medium">
          <Sparkles className="size-4 text-muted-foreground" aria-hidden /> Summary
        </h2>
        <Button size="sm" variant="outline" onClick={summarize} disabled={pending} className="min-h-11 md:min-h-8">
          {summary ? "Summarize again" : "Summarize"}
        </Button>
      </div>

      <div className="space-y-3 p-4" aria-live="polite">
        {pending ? (
          <div className="space-y-2" aria-label="Summarizing">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        ) : noHistory ? (
          <div role="status" className="flex gap-2 rounded-lg border border-dashed p-3 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <p>
              <span className="font-medium">{NO_HISTORY}</span>{" "}
              <span className="text-muted-foreground">
                Log a call, email, meeting, note or task on this {kind}, then summarize again.
              </span>
            </p>
          </div>
        ) : summary ? (
          <>
            <p className="text-sm">{summary.status}</p>
            {summary.lastTouch && (
              <div>
                <h3 className="text-xs font-medium text-muted-foreground">Last touch</h3>
                <p className="mt-1 text-sm">{summary.lastTouch}</p>
              </div>
            )}
            <List title="Open items" items={summary.openItems} />
            <List title="Risks / questions" items={summary.risks} />
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground">Generated just now · not saved</p>
              <Button size="sm" variant="ghost" onClick={copy} className="min-h-11 md:min-h-8">
                <Copy className="size-3.5" aria-hidden /> Copy
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Get a short brief from this record&apos;s recent activity.</p>
        )}
      </div>
    </section>
  )
}
