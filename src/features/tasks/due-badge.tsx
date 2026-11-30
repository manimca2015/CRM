import { AlertTriangle, CheckCircle2, Clock } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { DueState } from "./filters"

/**
 * Due status as icon + words, never colour alone. Renders nothing for tasks
 * that are simply upcoming or have no due date.
 */
export function DueBadge({ state }: { state: DueState }) {
  if (state === "overdue") {
    return (
      <Badge variant="destructive">
        <AlertTriangle aria-hidden />
        Overdue
      </Badge>
    )
  }
  if (state === "soon") {
    return (
      <Badge variant="outline">
        <Clock aria-hidden />
        Due soon
      </Badge>
    )
  }
  if (state === "done") {
    return (
      <Badge variant="secondary">
        <CheckCircle2 aria-hidden />
        Done
      </Badge>
    )
  }
  return null
}
