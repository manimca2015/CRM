"use client"

import { Loader2, Plus, Sparkles, Tags, Users } from "lucide-react"
import Link from "next/link"
import { useState, useTransition } from "react"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { useWorkspace } from "@/components/workspace-provider"
import { useAction } from "@/features/settings/use-action"
import { addContactTag } from "@/features/tags/actions"
import { SuggestionChip } from "@/features/tags/suggestion-chip"
import { listUntaggedContacts, suggestContactTags } from "./actions"
import { AiOffNote, type AiOffReason } from "./ai-off-note"
import type { TagSuggestion } from "./tag-suggest"
import { acceptTagSuggestion, tagRowNote, type TagResults } from "./view-logic"

type UntaggedContact = { id: string; name: string; companyName: string | null }

const SUGGEST_FAILED = "Couldn't get suggestions. Try again."

/**
 * Bulk AI tagging for up to 20 untagged contacts. Suggestions are only shown:
 * a tag is added when the person clicks "Add" or "Add all for this contact".
 */
export function TagsTab({ aiOffReason }: { aiOffReason: AiOffReason }) {
  const { tenant } = useWorkspace()
  const loader = useAction()
  const suggester = useAction()
  const adder = useAction()
  const [contacts, setContacts] = useState<UntaggedContact[] | null>(null)
  const [results, setResults] = useState<TagResults>({})
  const [added, setAdded] = useState<Record<string, number>>({})
  const [suggestFailed, setSuggestFailed] = useState(false)
  // "Add all" runs several actions in a row; this tracks the whole run.
  const [addingAll, startAddAll] = useTransition()
  const [addAllFor, setAddAllFor] = useState<string | null>(null)
  const [addAllError, setAddAllError] = useState<{ contactId: string; message: string } | null>(null)

  if (!tenant.aiAvailable) return <AiOffNote reason={aiOffReason} />

  const busy = adder.pending || addingAll

  function load() {
    loader.run(() => listUntaggedContacts(), {
      onSuccess: (list) => {
        setContacts(list)
        setResults({})
        setAdded({})
        setSuggestFailed(false)
        setAddAllError(null)
      },
    })
  }

  function suggest() {
    if (!contacts || contacts.length === 0) return
    setSuggestFailed(false)
    setAddAllError(null)
    suggester.run(
      () => suggestContactTags({ contactIds: contacts.map((c) => c.id) }),
      {
        onSuccess: ({ results: next, aiFailed }) => {
          setResults(next)
          setAdded({})
          setSuggestFailed(aiFailed)
        },
      },
    )
  }

  function accepted(contactId: string, suggestion: TagSuggestion, tag: { id: string; name: string }) {
    setResults((current) => acceptTagSuggestion(current, contactId, suggestion, tag))
    setAdded((current) => ({ ...current, [contactId]: (current[contactId] ?? 0) + 1 }))
  }

  function addOne(contactId: string, suggestion: TagSuggestion) {
    setAddAllError(null)
    adder.run(
      () =>
        addContactTag({
          contactId,
          ...(suggestion.tagId ? { tagId: suggestion.tagId } : { name: suggestion.name }),
        }),
      { inline: true, onSuccess: (tag) => accepted(contactId, suggestion, tag) },
      `${contactId}:${suggestion.name}`,
    )
  }

  /** Adds one after another (each may create a tag); stops at the first error. */
  function addAll(contactId: string) {
    const list = results[contactId]
    if (!Array.isArray(list) || list.length === 0) return
    adder.clearErrors()
    setAddAllError(null)
    setAddAllFor(contactId)
    startAddAll(async () => {
      for (const suggestion of list) {
        let result
        try {
          result = await addContactTag({
            contactId,
            ...(suggestion.tagId ? { tagId: suggestion.tagId } : { name: suggestion.name }),
          })
        } catch {
          setAddAllError({ contactId, message: "Couldn't reach the server. Check your connection and try again." })
          return
        }
        if (!result.ok) {
          setAddAllError({ contactId, message: result.error })
          return
        }
        accepted(contactId, suggestion, result.data)
      }
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Up to 20 of your newest contacts with no tags. Claude suggests tags; you add the ones that fit.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11 md:h-9" onClick={load} disabled={loader.pending || suggester.pending || busy}>
            {loader.pending ? <Loader2 className="animate-spin" /> : <Users />}
            Load untagged contacts
          </Button>
          {contacts && contacts.length > 0 && (
            <Button className="h-11 md:h-9" onClick={suggest} disabled={loader.pending || suggester.pending || busy}>
              {suggester.pending ? <Loader2 className="animate-spin" /> : <Sparkles />}
              Suggest tags
            </Button>
          )}
        </div>
      </div>

      {suggestFailed && (
        <p role="alert" className="text-sm text-destructive">
          {SUGGEST_FAILED}
        </p>
      )}
      {adder.error && (
        <p role="alert" className="text-sm text-destructive">
          {adder.error}
        </p>
      )}

      {contacts &&
        (contacts.length === 0 ? (
          <EmptyState icon={Tags} title="Every contact you can see has a tag." />
        ) : (
          <ul className="divide-y rounded-xl border" aria-label="Untagged contacts">
            {contacts.map((contact) => {
              const result = results[contact.id]
              const chips = Array.isArray(result) ? result : []
              const note = tagRowNote(result, added[contact.id] ?? 0)
              const runningAll = addingAll && addAllFor === contact.id
              return (
                <li key={contact.id} className="grid gap-3 p-4 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                  <div className="min-w-0">
                    <Link
                      href={`/contacts/${contact.id}`}
                      className="block truncate text-sm font-medium underline-offset-4 hover:underline"
                    >
                      {contact.name || "Unnamed contact"}
                    </Link>
                    <p className="truncate text-sm text-muted-foreground">{contact.companyName ?? "No company"}</p>
                  </div>
                  <div className="min-w-0 space-y-2">
                    {chips.length > 0 && (
                      <>
                        <ul className="space-y-1" aria-label={`Suggested tags for ${contact.name || "this contact"}`}>
                          {chips.map((s) => (
                            <SuggestionChip
                              key={s.name}
                              suggestion={s}
                              pending={adder.pendingKey === `${contact.id}:${s.name}`}
                              disabled={busy || suggester.pending}
                              onAdd={() => addOne(contact.id, s)}
                            />
                          ))}
                        </ul>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-9 md:h-7"
                          disabled={busy || suggester.pending}
                          onClick={() => addAll(contact.id)}
                        >
                          {runningAll ? <Loader2 className="animate-spin" /> : <Plus />}
                          Add all for this contact
                        </Button>
                      </>
                    )}
                    {note && <p className="text-sm text-muted-foreground">{note}</p>}
                    {addAllError?.contactId === contact.id && (
                      <p role="alert" className="text-sm text-destructive">
                        {addAllError.message}
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ))}
    </div>
  )
}
