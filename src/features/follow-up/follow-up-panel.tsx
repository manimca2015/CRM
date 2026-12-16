"use client"

import { Check, Copy, ExternalLink, Info, Mail } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { logActivity } from "@/features/activities/actions"
import { useAction } from "@/features/settings/use-action"
import { NativeSelect } from "@/features/tasks/native-select"
import { draftFollowUp } from "./actions"
import { FOLLOW_UP_LIMITS, logContentFor, mailtoHref, panelView, type FollowUpDraft, type FollowUpTone } from "./follow-up"

const FAILED = "Couldn't draft an email. Try again."
const NO_HISTORY = "Not enough history to draft from."

const TONES: Array<{ value: FollowUpTone; label: string }> = [
  { value: "friendly", label: "Friendly" },
  { value: "professional", label: "Professional" },
  { value: "brief", label: "Brief" },
]

/** "Follow-up email" card: an AI draft the person edits, copies or logs. Nothing is sent. */
export function FollowUpPanel({ kind, id }: { kind: "contact" | "deal"; id: string }) {
  const headingId = useId()
  const draftAction = useAction()
  const logAction = useAction()
  const [intent, setIntent] = useState("")
  const [tone, setTone] = useState<FollowUpTone>("friendly")
  const [draft, setDraft] = useState<FollowUpDraft | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [noHistory, setNoHistory] = useState(false)
  const [logged, setLogged] = useState(false)

  const draftError =
    draftAction.error ?? (Object.keys(draftAction.fieldErrors).length > 0 ? FAILED : null)
  const busy = draftAction.pending || logAction.pending

  function runDraft() {
    draftAction.run(
      () =>
        draftFollowUp({
          kind,
          id,
          intent: intent.trim() || undefined,
          tone,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      {
        inline: true,
        onSuccess: (result) => {
          if (result.status === "no-history") {
            setNoHistory(true)
            toast.info(NO_HISTORY)
            return
          }
          setNoHistory(false)
          setDraft(result.draft)
          setTo(result.to)
          setLogged(false)
        },
      }
    )
  }

  function edit(next: Partial<FollowUpDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...next } : prev))
    setLogged(false)
  }

  async function copy(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(message)
      return true
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.")
      return false
    }
  }

  async function openInEmailApp() {
    if (!draft || !to) return
    const { href, bodyIncluded } = mailtoHref(to, draft)
    if (!bodyIncluded) await copy(draft.body, "Body copied — paste it into the email.")
    window.location.href = href
  }

  function logEmail() {
    if (!draft) return
    logAction.run(
      () =>
        logActivity({
          type: "email",
          content: logContentFor(draft),
          ...(kind === "contact" ? { contactId: id } : { dealId: id }),
        }),
      { success: "Logged as an email activity.", onSuccess: () => setLogged(true) }
    )
  }

  const ready = draft && draft.subject.trim() && draft.body.trim()
  const view = panelView({ pending: draftAction.pending, error: draftError, noHistory, hasDraft: draft !== null })

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={draftAction.pending}
      className="rounded-xl border bg-card text-card-foreground"
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <h2 id={headingId} className="flex items-center gap-1.5 text-sm font-medium">
          <Mail className="size-4 text-muted-foreground" aria-hidden /> Follow-up email
        </h2>
      </div>

      <div className="space-y-3 p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            aria-label="What's this email for?"
            placeholder="What's this email for? (optional)"
            value={intent}
            maxLength={FOLLOW_UP_LIMITS.intentChars}
            onChange={(event) => setIntent(event.target.value)}
            className="h-11 md:h-9"
          />
          <div className="flex gap-2">
            <NativeSelect
              aria-label="Tone"
              value={tone}
              onChange={(event) => setTone(event.target.value as FollowUpTone)}
              className="sm:w-36"
            >
              {TONES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
            <Button onClick={runDraft} disabled={busy} className="min-h-11 shrink-0 md:min-h-9">
              {draft ? "Draft again" : "Draft email"}
            </Button>
          </div>
        </div>

        <div aria-live="polite">
          {view.skeleton && (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          )}
          {view.notice === "error" && (
            <p role="alert" className="mb-2 text-sm text-destructive">
              {draftError}
            </p>
          )}
          {view.notice === "no-history" && (
            <p className="mb-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              {NO_HISTORY} Add a purpose above, or log a call, email or meeting on this {kind} first.
            </p>
          )}
          {view.skeleton ? null : view.showDraft && draft ? (
            <div className="space-y-2">
              <Input
                aria-label="Subject"
                value={draft.subject}
                maxLength={FOLLOW_UP_LIMITS.subjectChars}
                onChange={(event) => edit({ subject: event.target.value })}
                className="h-11 font-medium md:h-9"
              />
              <Textarea
                aria-label="Email body"
                value={draft.body}
                maxLength={FOLLOW_UP_LIMITS.bodyChars}
                onChange={(event) => edit({ body: event.target.value })}
                rows={10}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!ready}
                  onClick={() => copy(`Subject: ${draft.subject}\n\n${draft.body}`, "Email copied.")}
                  className="min-h-11 md:min-h-8"
                >
                  <Copy className="size-3.5" aria-hidden /> Copy
                </Button>
                {to && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!ready}
                    onClick={openInEmailApp}
                    className="min-h-11 md:min-h-8"
                  >
                    <ExternalLink className="size-3.5" aria-hidden /> Open in email app
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={logged ? "ghost" : "outline"}
                  disabled={!ready || logged || busy}
                  onClick={logEmail}
                  className="min-h-11 md:min-h-8"
                >
                  {logged ? (
                    <>
                      <Check className="size-3.5" aria-hidden /> Logged
                    </>
                  ) : logAction.pending ? (
                    "Logging…"
                  ) : (
                    "Log as email activity"
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Generated just now · not sent</p>
            </div>
          ) : view.notice ? null : (
            <p className="text-sm text-muted-foreground">
              Draft a follow-up email from this {kind}&apos;s history. You edit it and send it yourself.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
