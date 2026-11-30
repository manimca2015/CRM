"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"
import { setTaskCompleted } from "@/features/tasks/actions"
import { DueBadge } from "@/features/tasks/due-badge"
import { LocalDateTime } from "@/features/tasks/local-time"
import type { TimelineEntry } from "./types"

/**
 * A task inside a timeline, with a checkbox that completes or reopens it.
 * The tick is optimistic: it flips at once and rolls back if the save fails.
 * Give it a key that includes `completedAt` so fresh server data resets it.
 */
export function TimelineTask({ entry }: { entry: TimelineEntry }) {
  const [done, setDone] = useState(Boolean(entry.completedAt))
  const [, startTransition] = useTransition()

  function toggle(completed: boolean) {
    setDone(completed)
    startTransition(async () => {
      const result = await setTaskCompleted({ id: entry.id, completed })
      if (!result.ok) {
        setDone(!completed)
        toast.error(result.error)
        return
      }
      toast.success(completed ? "Task completed" : "Task reopened")
    })
  }

  return (
    <div className="flex items-start gap-3 rounded-lg border bg-card p-3">
      <div className="flex size-6 shrink-0 items-center justify-center">
        <Checkbox
          checked={done}
          onCheckedChange={toggle}
          aria-label={`Mark "${entry.content}" as ${done ? "not done" : "done"}`}
          className="size-5 after:-inset-3"
        />
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm font-medium break-words whitespace-pre-wrap",
            done && "text-muted-foreground line-through"
          )}
        >
          {entry.content}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {entry.dueDate ? (
            <span>
              Due <LocalDateTime iso={entry.dueDate} />
            </span>
          ) : (
            <span>No due date</span>
          )}
          {entry.assigneeName && <span>Assigned to {entry.assigneeName}</span>}
          <DueBadge state={done ? "done" : entry.overdue ? "overdue" : "none"} />
        </div>
      </div>
    </div>
  )
}
