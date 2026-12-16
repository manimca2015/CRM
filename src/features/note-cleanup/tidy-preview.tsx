"use client"

import { Sparkles } from "lucide-react"
import { useId } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { formatDate } from "@/lib/format"
import { composeNote, type TidyItem, type TidyResult } from "./note-cleanup"

/** The tidied note before the person accepts it. Nothing is saved from here. */
export function TidyPreview({
  result,
  onUse,
  onDiscard,
}: {
  result: TidyResult
  onUse: () => void
  onDiscard: () => void
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <h3 id={headingId} className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Sparkles className="size-3.5" aria-hidden /> Tidied version · not saved yet
      </h3>
      <p className="whitespace-pre-wrap text-sm">{composeNote(result)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={onUse} className="min-h-11 md:min-h-8">
          Use this
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDiscard} className="min-h-11 md:min-h-8">
          Keep mine
        </Button>
      </div>
    </section>
  )
}

/** Action items from an accepted tidy-up; checked ones become tasks when the note is logged. */
export function ActionItemChecklist({
  items,
  checked,
  onToggle,
  disabled,
}: {
  items: TidyItem[]
  checked: ReadonlySet<number>
  onToggle: (index: number, value: boolean) => void
  disabled?: boolean
}) {
  const baseId = useId()
  return (
    <fieldset className="mt-3 rounded-lg border p-3">
      <legend className="px-1 text-xs font-medium text-muted-foreground">
        Create tasks when you log this (optional)
      </legend>
      <ul className="grid gap-2">
        {items.map((item, index) => {
          const id = `${baseId}-${index}`
          return (
            <li key={index} className="flex items-start gap-2.5">
              <Checkbox
                id={id}
                checked={checked.has(index)}
                onCheckedChange={(value) => onToggle(index, value === true)}
                disabled={disabled}
                className="mt-0.5"
              />
              <label htmlFor={id} className="text-sm leading-snug">
                {item.title}
                <span className="block text-xs text-muted-foreground">
                  {item.dueDate ? `Due ${formatDate(item.dueDate)}` : "No due date"}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
