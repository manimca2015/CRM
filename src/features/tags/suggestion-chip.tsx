"use client"

import { Loader2, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { TagSuggestion } from "@/features/data-quality/tag-suggest"

/** One AI tag suggestion: an "Add" button (new tags marked "new") and Claude's reason. */
export function SuggestionChip({
  suggestion,
  pending,
  disabled,
  onAdd,
}: {
  suggestion: TagSuggestion
  pending: boolean
  disabled: boolean
  onAdd: () => void
}) {
  const s = suggestion
  return (
    <li className="flex items-start gap-2 text-sm">
      <Button
        variant="outline"
        size="sm"
        className="h-9 shrink-0 md:h-7"
        disabled={disabled}
        onClick={onAdd}
        aria-label={`Add tag ${s.name}${s.tagId ? "" : " (new)"}`}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Plus />}
        <span className="max-w-40 truncate">{s.name}</span>
        {!s.tagId && (
          <Badge variant="outline" className="ml-0.5 h-4 px-1 text-[10px]">
            new
          </Badge>
        )}
      </Button>
      <span className="pt-2 text-xs text-muted-foreground md:pt-1">{s.reason}</span>
    </li>
  )
}
