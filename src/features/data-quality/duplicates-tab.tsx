"use client"

import { CheckCircle2, Copy, Loader2, Search } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useWorkspace } from "@/components/workspace-provider"
import { useAction } from "@/features/settings/use-action"
import { formatDate } from "@/lib/format"
import { dismissDuplicate, findContactDuplicates, type DuplicatePairWithContacts } from "./actions"
import { pairKey, type DupContact, type DuplicateSkips } from "./duplicates"
import { MergeDialog } from "./merge-dialog"
import { REASON_LABELS, removePair, removePairsWith, skippedNotes } from "./view-logic"

type Scan = { pairs: DuplicatePairWithContacts[]; skipped: DuplicateSkips }

/** On-demand duplicate scan with per-pair Merge and "Not a duplicate". */
export function DuplicatesTab({ members }: { members: { id: string; name: string }[] }) {
  const { can } = useWorkspace()
  const canMerge = can("records.merge")
  const scanner = useAction()
  const dismisser = useAction()
  const [scan, setScan] = useState<Scan | null>(null)
  const [merging, setMerging] = useState<DuplicatePairWithContacts | null>(null)
  const [merged, setMerged] = useState<{ keptId: string; keptName: string } | null>(null)

  function findDuplicates() {
    setMerged(null)
    scanner.run(() => findContactDuplicates(), { onSuccess: setScan })
  }

  function dismiss(pair: DuplicatePairWithContacts) {
    dismisser.run(
      () => dismissDuplicate({ a: pair.a, b: pair.b }),
      {
        success: "Marked as not a duplicate.",
        onSuccess: () =>
          setScan((current) => current && { ...current, pairs: removePair(current.pairs, pair.a, pair.b) }),
      },
      pairKey(pair.a, pair.b)
    )
  }

  function onMerged(keptId: string, deletedId: string, keptName: string) {
    setMerging(null)
    setMerged({ keptId, keptName })
    setScan((current) => current && { ...current, pairs: removePairsWith(current.pairs, deletedId) })
  }

  const notes = scan ? skippedNotes(scan.skipped) : []

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Contacts with the same email or phone, or a near-identical name at the same company.
        </p>
        <Button className="h-11 md:h-9" onClick={findDuplicates} disabled={scanner.pending}>
          {scanner.pending ? <Loader2 className="animate-spin" /> : <Search />}
          Find duplicates
        </Button>
      </div>

      {merged && (
        <p role="status" className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden />
          <span>
            Contacts merged.{" "}
            <Link href={`/contacts/${merged.keptId}`} className="font-medium underline underline-offset-4">
              View {merged.keptName || "contact"}
            </Link>
          </span>
        </p>
      )}

      {notes.length > 0 && (
        <div className="space-y-1 text-sm text-muted-foreground">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}

      {scan &&
        (scan.pairs.length === 0 ? (
          <EmptyState icon={Copy} title="No possible duplicates found." />
        ) : (
          <ul className="space-y-3" aria-label="Possible duplicates">
            {scan.pairs.map((pair) => {
              const key = pairKey(pair.a, pair.b)
              const dismissing = dismisser.pendingKey === key
              return (
                <li key={key} className="rounded-xl border p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="outline">{REASON_LABELS[pair.reason]}</Badge>
                    {canMerge && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          className="h-11 md:h-9"
                          disabled={dismissing}
                          onClick={() => dismiss(pair)}
                        >
                          {dismissing && <Loader2 className="animate-spin" />}
                          Not a duplicate
                        </Button>
                        <Button className="h-11 md:h-9" disabled={dismissing} onClick={() => setMerging(pair)}>
                          Merge
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ContactCard contact={pair.contacts[0]} />
                    <ContactCard contact={pair.contacts[1]} />
                  </div>
                </li>
              )
            })}
          </ul>
        ))}

      {merging && (
        <MergeDialog
          key={pairKey(merging.a, merging.b)}
          pair={merging}
          members={members}
          onOpenChange={(open) => !open && setMerging(null)}
          onMerged={onMerged}
        />
      )}
    </div>
  )
}

function ContactCard({ contact }: { contact: DupContact }) {
  const empty = <span className="text-muted-foreground">—</span>
  return (
    <div className="min-w-0 rounded-lg bg-muted/40 p-3 text-sm">
      <Link href={`/contacts/${contact.id}`} className="block truncate font-medium hover:underline">
        {contact.name || "Unnamed contact"}
      </Link>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-muted-foreground">
        <dt>Email</dt>
        <dd className="truncate text-foreground">{contact.email || empty}</dd>
        <dt>Phone</dt>
        <dd className="truncate text-foreground">{contact.phone || empty}</dd>
        <dt>Company</dt>
        <dd className="truncate text-foreground">{contact.companyName || empty}</dd>
        <dt>Added</dt>
        <dd className="text-foreground">{formatDate(contact.createdAt)}</dd>
      </dl>
    </div>
  )
}
