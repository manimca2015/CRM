"use client"

import { Loader2, Plus, Sparkles, X } from "lucide-react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { suggestContactTags } from "@/features/data-quality/actions"
import type { TagSuggestion } from "@/features/data-quality/tag-suggest"
import { useAction } from "@/features/settings/use-action"
import { addContactTag, removeContactTag } from "./actions"
import { findTagByName, TAG_LIMITS, tagPickerChoices, type Tag } from "./tags"

const CREATE = "__create__"

const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name)

/**
 * Tags on one contact: chips with a remove button, and a picker that searches
 * the workspace's tags. Enter on a name that matches no tag creates it.
 */
export function TagEditor({
  contactId,
  tags,
  allTags,
  canSuggest = false,
}: {
  contactId: string
  tags: Tag[]
  allTags: Tag[]
  /** Shows "Suggest tags" (AI) when the workspace has AI available. */
  canSuggest?: boolean
}) {
  // Local copies so a change shows at once; re-synced when the server sends new props.
  const [current, setCurrent] = useState(tags)
  const [known, setKnown] = useState(allTags)
  const [seen, setSeen] = useState({ tags, allTags })
  if (seen.tags !== tags || seen.allTags !== allTags) {
    setSeen({ tags, allTags })
    setCurrent(tags)
    setKnown(allTags)
  }

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const { run, pendingKey, error, clearErrors } = useAction()
  const busy = pendingKey !== null
  const full = current.length >= TAG_LIMITS.perContact

  const choices = tagPickerChoices(known, new Set(current.map((tag) => tag.id)), query)
  const options = choices.options
  const name = choices.create ?? ""
  const canCreate = choices.create !== null
  // The highlighted item is what Enter picks. Typing resets it to the first
  // choice: "Create" unless the text exactly names an existing tag. Arrow keys
  // move it as usual.
  const firstChoice = canCreate ? CREATE : (options[0]?.id ?? "")
  const [picked, setPicked] = useState<string | null>(null)

  // AI suggestions: shown until added; nothing is saved without a click on "Add".
  const [suggestions, setSuggestions] = useState<TagSuggestion[] | null>(null)
  const [suggestNote, setSuggestNote] = useState<string | null>(null)
  const shown = (suggestions ?? []).filter((s) =>
    s.tagId ? !current.some((t) => t.id === s.tagId) : !findTagByName(current, s.name)
  )

  function suggest() {
    setSuggestions(null)
    setSuggestNote(null)
    run(
      () => suggestContactTags({ contactIds: [contactId] }),
      {
        inline: true,
        onSuccess: ({ results, aiFailed }) => {
          const result = results[contactId]
          if (aiFailed) setSuggestNote("Couldn't get suggestions. Try again.")
          else if (result === "no-info") {
            setSuggestNote("Not enough information on this contact to suggest tags.")
          } else if (!result || result.length === 0) {
            setSuggestNote("No tag suggestions for this contact.")
          } else setSuggestions(result)
        },
      },
      "suggest"
    )
  }

  function addSuggestion(s: TagSuggestion) {
    run(
      () => addContactTag({ contactId, ...(s.tagId ? { tagId: s.tagId } : { name: s.name }) }),
      {
        inline: true,
        onSuccess: (tag) => {
          added(tag)
          setSuggestions((list) => list?.filter((item) => item !== s) ?? null)
        },
      },
      `suggest-add:${s.name}`
    )
  }

  function added(tag: Tag) {
    setCurrent((list) => (list.some((t) => t.id === tag.id) ? list : [...list, tag].sort(byName)))
    setKnown((list) => (list.some((t) => t.id === tag.id) ? list : [...list, tag].sort(byName)))
    setQuery("")
    setPicked(null)
    setOpen(false)
  }

  function add(input: { tagId: string } | { name: string }) {
    run(() => addContactTag({ contactId, ...input }), { inline: true, onSuccess: added }, "add")
  }

  function remove(tag: Tag) {
    run(
      () => removeContactTag({ contactId, tagId: tag.id }),
      {
        inline: true,
        onSuccess: () => setCurrent((list) => list.filter((t) => t.id !== tag.id)),
      },
      `remove:${tag.id}`
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {current.length === 0 && <p className="text-sm text-muted-foreground">No tags yet.</p>}
        {current.map((tag) => (
          <Badge key={tag.id} variant="secondary" className="h-7 max-w-full gap-0.5 pr-0.5 md:h-6">
            <span className="truncate">{tag.name}</span>
            <button
              type="button"
              aria-label={`Remove tag ${tag.name}`}
              disabled={busy}
              onClick={() => remove(tag)}
              className="inline-flex size-6 items-center justify-center rounded-full outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50 md:size-5"
            >
              {pendingKey === `remove:${tag.id}` ? (
                <Loader2 aria-hidden className="size-3 animate-spin" />
              ) : (
                <X aria-hidden className="size-3" />
              )}
            </button>
          </Badge>
        ))}

        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next)
            setPicked(null)
            if (!next) setQuery("")
            else clearErrors()
          }}
        >
          <PopoverTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                className="h-9 md:h-7"
                disabled={busy || full}
              >
                {pendingKey === "add" ? <Loader2 className="animate-spin" /> : <Plus />}
                Add tag
              </Button>
            }
          />
          <PopoverContent align="start" className="w-64 p-0">
            <Command
              shouldFilter={false}
              label="Add a tag"
              value={picked ?? firstChoice}
              onValueChange={setPicked}
            >
              <CommandInput
                value={query}
                onValueChange={(value) => {
                  setQuery(value)
                  setPicked(null)
                  if (error) clearErrors()
                }}
                placeholder="Search or create a tag"
                maxLength={TAG_LIMITS.nameMax}
                aria-label="Search or create a tag"
              />
              <CommandList>
                {options.length === 0 && !canCreate && (
                  <p className="px-2 py-4 text-center text-sm text-muted-foreground">
                    {known.length === 0 ? "Type a name to create a tag." : "No other tags match."}
                  </p>
                )}
                {/* First, so it is highlighted (and Enter creates) unless the text names an existing tag. */}
                {canCreate && (
                  <CommandGroup>
                    <CommandItem
                      value={CREATE}
                      disabled={busy}
                      onSelect={() => add({ name })}
                      className="min-h-11 md:min-h-8"
                    >
                      <Plus />
                      <span className="truncate">Create “{name}”</span>
                    </CommandItem>
                  </CommandGroup>
                )}
                {options.length > 0 && (
                  <CommandGroup heading="Tags">
                    {options.map((tag) => (
                      <CommandItem
                        key={tag.id}
                        value={tag.id}
                        disabled={busy}
                        onSelect={() => add({ tagId: tag.id })}
                        className="min-h-11 md:min-h-8"
                      >
                        <span className="truncate">{tag.name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
            {open && error && (
              <p role="alert" className="border-t px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </PopoverContent>
        </Popover>

        {canSuggest && (
          <Button
            variant="ghost"
            size="sm"
            className="h-9 md:h-7"
            disabled={busy}
            onClick={suggest}
          >
            {pendingKey === "suggest" ? <Loader2 className="animate-spin" /> : <Sparkles />}
            Suggest tags
          </Button>
        )}
      </div>

      {canSuggest && shown.length > 0 && (
        <div className="space-y-1.5 rounded-md border border-dashed p-2">
          <p className="text-xs text-muted-foreground">Suggested tags. Add the ones that fit.</p>
          <ul className="space-y-1">
            {shown.map((s) => (
              <li key={s.name} className="flex items-start gap-2 text-sm">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 shrink-0 md:h-7"
                  disabled={busy || full}
                  onClick={() => addSuggestion(s)}
                  aria-label={`Add tag ${s.name}${s.tagId ? "" : " (new)"}`}
                >
                  {pendingKey === `suggest-add:${s.name}` ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Plus />
                  )}
                  <span className="max-w-40 truncate">{s.name}</span>
                  {!s.tagId && (
                    <Badge variant="outline" className="ml-0.5 h-4 px-1 text-[10px]">
                      new
                    </Badge>
                  )}
                </Button>
                <span className="pt-2 text-xs text-muted-foreground md:pt-1">{s.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {canSuggest && suggestNote && (
        <p role="status" className="text-sm text-muted-foreground">
          {suggestNote}
        </p>
      )}

      {full && (
        <p className="text-xs text-muted-foreground">
          A contact can have at most {TAG_LIMITS.perContact} tags.
        </p>
      )}
      {!open && error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
