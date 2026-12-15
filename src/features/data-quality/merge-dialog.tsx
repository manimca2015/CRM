"use client"

import { ArrowLeftRight, Loader2 } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useWorkspace } from "@/components/workspace-provider"
import { useAction } from "@/features/settings/use-action"
import type { ActionResult } from "@/lib/action"
import { formatDate, fullName } from "@/lib/format"
import { cn } from "@/lib/utils"
import { mergeContacts, mergePreview, type DuplicatePairWithContacts, type MergeCounts } from "./actions"
import { defaultChoices, mergedValues, mergeFields, type MergeChoice, type MergeContact, type MergeField } from "./merge"
import { defaultKeptId, displayValue, fieldLabel, mergeConfirmCopy, toDate, type DisplayLookups } from "./view-logic"

type Preview = { kept: MergeContact; other: MergeContact; counts: MergeCounts }

/** What the dialog last loaded, for which kept contact, with the member's picks. */
type Loaded = {
  keptId: string
  error: string | null
  preview: Preview | null
  choices: Record<string, MergeChoice>
}

// Dates come back from the Server Action as Date objects; accept ISO strings too.
const normalize = (contact: MergeContact): MergeContact => ({ ...contact, createdAt: toDate(contact.createdAt) })

/**
 * Merge two contacts: pick which one to keep (the older by default), then a
 * value per field, then confirm. The other contact is deleted.
 */
export function MergeDialog({
  pair,
  members,
  onOpenChange,
  onMerged,
}: {
  pair: DuplicatePairWithContacts
  members: { id: string; name: string }[]
  onOpenChange: (open: boolean) => void
  onMerged: (keptId: string, deletedId: string, keptName: string) => void
}) {
  const { tenant } = useWorkspace()
  const radioPrefix = useId()
  const [first, second] = pair.contacts
  const [keptId, setKeptId] = useState(() => defaultKeptId(pair.contacts))
  const otherId = keptId === first.id ? second.id : first.id
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [step, setStep] = useState<"choose" | "confirm">("choose")
  const merger = useAction()

  useEffect(() => {
    let cancelled = false
    const settle = (result: ActionResult<Preview> | null) => {
      if (cancelled) return
      if (!result || !result.ok) {
        setLoaded({
          keptId,
          error: result?.error ?? "Couldn't reach the server. Check your connection and try again.",
          preview: null,
          choices: {},
        })
        return
      }
      const preview = { ...result.data, kept: normalize(result.data.kept), other: normalize(result.data.other) }
      // Switching which contact is kept starts the picks over from its defaults.
      setLoaded({ keptId, error: null, preview, choices: defaultChoices(preview.kept, preview.other) })
    }
    mergePreview({ keptId, otherId }).then(settle, () => settle(null))
    return () => {
      cancelled = true
    }
  }, [keptId, otherId])

  const current = loaded?.keptId === keptId ? loaded : null
  const preview = current?.preview ?? null
  const pending = merger.pending

  const lookups: DisplayLookups = {
    companyByContact: new Map(pair.contacts.map((contact) => [contact.id, contact.companyName])),
    memberNames: new Map(members.map((member) => [member.id, member.name])),
  }

  function swap() {
    setKeptId(otherId)
    setStep("choose")
    merger.clearErrors()
  }

  function choose(field: MergeField, choice: MergeChoice) {
    setLoaded((state) => state && { ...state, choices: { ...state.choices, [field]: choice } })
  }

  function merge() {
    if (!preview || !current) return
    const { kept, other } = preview
    const choices = current.choices
    merger.run(() => mergeContacts({ keptId: kept.id, otherId: other.id, choices }), {
      inline: true,
      onSuccess: (data) => onMerged(data.keptId, other.id, fullName(mergedValues(kept, other, choices))),
    })
  }

  return (
    <Dialog open onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Merge contacts</DialogTitle>
          <DialogDescription>
            {step === "choose"
              ? "Pick the contact to keep and the value to keep for each field."
              : "Check what will happen before you merge."}
          </DialogDescription>
        </DialogHeader>

        {!current ? (
          <div aria-busy="true" aria-label="Loading contacts" className="space-y-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : current.error || !preview ? (
          <p role="alert" className="text-sm text-destructive">
            {current.error}
          </p>
        ) : step === "choose" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                Keeping <span className="font-medium">{fullName(preview.kept)}</span>, added{" "}
                {formatDate(preview.kept.createdAt)}.
              </p>
              <Button variant="outline" className="h-11 md:h-9" onClick={swap}>
                <ArrowLeftRight />
                Keep {fullName(preview.other) || "the other"} instead
              </Button>
            </div>
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th scope="col" className="w-1/4 pb-2 font-medium">
                    Field
                  </th>
                  <th scope="col" className="pb-2 font-medium">
                    Keep: {fullName(preview.kept)}
                  </th>
                  <th scope="col" className="pb-2 font-medium">
                    Delete: {fullName(preview.other)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {mergeFields(preview.kept, preview.other).map((field) => {
                  const label = fieldLabel(field, tenant.customFields.contact)
                  const name = `${radioPrefix}-${field}`
                  return (
                    <tr key={field} className="border-t align-top">
                      <th scope="row" className="py-2 pr-2 text-left font-medium">
                        {label}
                      </th>
                      {(["kept", "other"] as const).map((side) => {
                        const value = displayValue(field, side === "kept" ? preview.kept : preview.other, lookups)
                        const checked = (current.choices[field] ?? "kept") === side
                        return (
                          <td key={side} className="py-1 pr-2">
                            <label
                              className={cn(
                                "flex min-h-11 cursor-pointer items-start gap-2 rounded-md px-2 py-2 md:min-h-9",
                                checked ? "bg-primary/10" : "hover:bg-muted"
                              )}
                            >
                              <input
                                type="radio"
                                name={name}
                                className="mt-0.5 accent-primary"
                                checked={checked}
                                onChange={() => choose(field, side)}
                                aria-label={`${label}: ${value ?? "empty"}`}
                              />
                              <span className={cn("min-w-0 break-words", !value && "text-muted-foreground")}>
                                {value ?? "—"}
                              </span>
                            </label>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm">{mergeConfirmCopy(preview.counts, fullName(preview.other))}</p>
        )}

        {merger.error && (
          <p role="alert" className="text-sm text-destructive">
            {merger.error}
          </p>
        )}

        <DialogFooter>
          {step === "choose" ? (
            <>
              <Button variant="outline" className="h-11 md:h-9" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button className="h-11 md:h-9" disabled={!preview} onClick={() => setStep("confirm")}>
                Continue
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" className="h-11 md:h-9" disabled={pending} onClick={() => setStep("choose")}>
                Back
              </Button>
              <Button variant="destructive" className="h-11 md:h-9" disabled={pending || !preview} onClick={merge}>
                {pending && <Loader2 className="animate-spin" />}
                Merge contacts
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
