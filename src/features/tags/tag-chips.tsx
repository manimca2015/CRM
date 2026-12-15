import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { Tag } from "./tags"

/** Read-only tag chips: the first `max`, then "+N" for the rest. */
export function TagChips({
  tags,
  max = 3,
  className,
}: {
  tags: Tag[]
  max?: number
  className?: string
}) {
  if (tags.length === 0) return null
  const shown = tags.slice(0, max)
  const hidden = tags.slice(max)
  return (
    <ul aria-label="Tags" className={cn("flex min-w-0 flex-wrap gap-1", className)}>
      {shown.map((tag) => (
        <li key={tag.id} className="min-w-0">
          <Badge variant="secondary" className="max-w-40">
            <span className="truncate">{tag.name}</span>
          </Badge>
        </li>
      ))}
      {hidden.length > 0 && (
        <li>
          <Badge variant="outline" title={hidden.map((tag) => tag.name).join(", ")}>
            +{hidden.length}
            <span className="sr-only"> more: {hidden.map((tag) => tag.name).join(", ")}</span>
          </Badge>
        </li>
      )}
    </ul>
  )
}
