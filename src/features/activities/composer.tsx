"use client"

import {
  CalendarClock,
  CheckSquare,
  Loader2,
  Mail,
  Phone,
  Sparkles,
  StickyNote,
  type LucideIcon,
} from "lucide-react"
import { useId, useState, useTransition, type FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useWorkspace } from "@/components/workspace-provider"
import { cn } from "@/lib/utils"
import { createTask } from "@/features/tasks/actions"
import { fromLocalInputValue } from "@/features/tasks/datetime"
import { NativeSelect } from "@/features/tasks/native-select"
import { localDueAt } from "@/features/next-steps/next-steps"
import { tidyNote } from "@/features/note-cleanup/actions"
import { NOTE_CLEANUP_LIMITS, composeNote, currentPreview, type TidyItem, type TidyResult } from "@/features/note-cleanup/note-cleanup"
import { ActionItemChecklist, TidyPreview } from "@/features/note-cleanup/tidy-preview"
import type { PersonOption } from "@/features/tasks/types"
import { logActivity } from "./actions"
import type { LoggableType, TimelineTarget } from "./types"

type ComposerType = LoggableType | "task"

const TYPES: Array<{
  value: ComposerType
  label: string
  icon: LucideIcon
  placeholder: string
  submit: string
  success: string
}> = [
  { value: "note", label: "Note", icon: StickyNote, placeholder: "Write a note…", submit: "Add note", success: "Note added" },
  { value: "call", label: "Call", icon: Phone, placeholder: "What was discussed on the call?", submit: "Log call", success: "Call logged" },
  { value: "email", label: "Email", icon: Mail, placeholder: "Summarize the email…", submit: "Log email", success: "Email logged" },
  { value: "meeting", label: "Meeting", icon: CalendarClock, placeholder: "Who attended and what was decided?", submit: "Log meeting", success: "Meeting logged" },
  { value: "task", label: "Task", icon: CheckSquare, placeholder: "What needs to be done?", submit: "Add task", success: "Task added" },
]

/** Logs a note, call, email or meeting, or adds a task, against one record. */
export function ActivityComposer({
  target,
  members,
  aiAvailable = false,
}: {
  target: TimelineTarget
  /** Assignable members. Empty unless the viewer has `records.assign`. */
  members: PersonOption[]
  /** Shows "Tidy up" for notes, calls, emails and meetings. */
  aiAvailable?: boolean
}) {
  const { user, can } = useWorkspace()
  const canAssign = can("records.assign") && members.length > 0
  const formId = useId()

  const [type, setType] = useState<ComposerType>("note")
  const [content, setContent] = useState("")
  const [due, setDue] = useState("")
  const [assigneeId, setAssigneeId] = useState(user.id)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [pending, startTransition] = useTransition()
  const [tidying, startTidy] = useTransition()
  // Tied to the text it was made from, so later typing is never overwritten.
  const [preview, setPreview] = useState<{ source: string; result: TidyResult } | null>(null)
  // Action items from an accepted tidy-up; checked ones become tasks on log.
  const [items, setItems] = useState<TidyItem[]>([])
  const [checked, setChecked] = useState<Set<number>>(new Set())

  const current = TYPES.find((option) => option.value === type) ?? TYPES[0]

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const dueDate = type === "task" ? fromLocalInputValue(due) : null
    if (dueDate === undefined) {
      setErrors({ dueDate: ["Enter a valid date and time."] })
      return
    }
    setErrors({})

    startTransition(async () => {
      const result =
        type === "task"
          ? await createTask({
              ...target,
              content,
              dueDate,
              assigneeId: canAssign ? assigneeId : undefined,
            })
          : await logActivity({ ...target, type, content })

      if (!result.ok) {
        setErrors(result.fieldErrors ?? {})
        toast.error(result.error)
        return
      }
      toast.success(current.success)
      if (type !== "task") await createCheckedTasks()
      setContent("")
      setDue("")
      setPreview(null)
      setItems([])
      setChecked(new Set())
    })
  }

  /** After a note is logged: each checked action item becomes a task for the logger. */
  async function createCheckedTasks() {
    const picked = items.filter((_, index) => checked.has(index))
    if (picked.length === 0) return
    let added = 0
    for (const item of picked) {
      const dueDate = item.dueDate ? fromLocalInputValue(localDueAt(item.dueDate, new Date())) : null
      const result = await createTask({ ...target, content: item.title, dueDate: dueDate ?? null })
      if (result.ok) added += 1
    }
    if (added === picked.length) toast.success(added === 1 ? "1 task added" : `${added} tasks added`)
    else toast.error(`Added ${added} of ${picked.length} tasks. Add the rest from the Task tab.`)
  }

  function runTidy() {
    const source = content
    startTidy(async () => {
      const result = await tidyNote({ text: source, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
      if (!result.ok) {
        toast.error(result.fieldErrors ? "Couldn't tidy this note. Try again." : result.error)
        return
      }
      setPreview({ source, result: result.data })
    })
  }

  const shownPreview = currentPreview(preview, content)

  function acceptTidied() {
    if (!shownPreview) return
    setContent(composeNote(shownPreview))
    setItems(shownPreview.actionItems)
    setChecked(new Set())
    setPreview(null)
  }

  const canTidy = aiAvailable && type !== "task" && content.trim().length >= NOTE_CLEANUP_LIMITS.minChars

  const contentError = errors.content?.[0]
  const dueError = errors.dueDate?.[0]

  return (
    <form onSubmit={onSubmit} className="rounded-xl border bg-card p-3 sm:p-4">
      <fieldset className="mb-3">
        <legend className="sr-only">Activity type</legend>
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((option) => {
            const selected = option.value === type
            return (
              <label
                key={option.value}
                className={cn(
                  "inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 md:h-8 md:px-2.5",
                  selected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <input
                  type="radio"
                  name={`${formId}-type`}
                  value={option.value}
                  checked={selected}
                  onChange={() => {
                    setType(option.value)
                    setErrors({})
                  }}
                  className="sr-only"
                />
                <option.icon className="size-4" aria-hidden />
                {option.label}
              </label>
            )
          })}
        </div>
      </fieldset>

      <div className="grid gap-1.5">
        <Label htmlFor={`${formId}-content`} className="sr-only">
          {current.label}
        </Label>
        <Textarea
          id={`${formId}-content`}
          name="content"
          required
          rows={3}
          maxLength={type === "task" ? 2000 : 5000}
          placeholder={current.placeholder}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          aria-invalid={Boolean(contentError) || undefined}
          aria-describedby={contentError ? `${formId}-content-error` : undefined}
        />
        {contentError && (
          <p id={`${formId}-content-error`} role="alert" className="text-sm text-destructive">
            {contentError}
          </p>
        )}
      </div>

      {type === "task" && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${formId}-due`}>
              Due <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id={`${formId}-due`}
              name="dueDate"
              type="datetime-local"
              className="h-11 md:h-9"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              aria-invalid={Boolean(dueError) || undefined}
              aria-describedby={dueError ? `${formId}-due-error` : undefined}
            />
            {dueError && (
              <p id={`${formId}-due-error`} role="alert" className="text-sm text-destructive">
                {dueError}
              </p>
            )}
          </div>
          {canAssign && (
            <div className="grid gap-1.5">
              <Label htmlFor={`${formId}-assignee`}>Assigned to</Label>
              <NativeSelect
                id={`${formId}-assignee`}
                name="assigneeId"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.id === user.id ? `${member.name} (me)` : member.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
        </div>
      )}

      {shownPreview && type !== "task" && (
        <TidyPreview result={shownPreview} onUse={acceptTidied} onDiscard={() => setPreview(null)} />
      )}

      {items.length > 0 && type !== "task" && (
        <ActionItemChecklist
          items={items}
          checked={checked}
          disabled={pending}
          onToggle={(index, value) =>
            setChecked((prev) => {
              const next = new Set(prev)
              if (value) next.add(index)
              else next.delete(index)
              return next
            })
          }
        />
      )}

      <div className="mt-3 flex flex-col-reverse justify-end gap-2 sm:flex-row">
        {aiAvailable && type !== "task" && (
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-full sm:w-auto md:h-9"
            onClick={runTidy}
            disabled={!canTidy || tidying || pending}
            title={canTidy ? undefined : "Type at least 20 characters to tidy up"}
          >
            {tidying ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
            {tidying ? "Tidying…" : "Tidy up"}
          </Button>
        )}
        <Button
          type="submit"
          className="h-11 w-full sm:w-auto md:h-9"
          disabled={pending || content.trim().length === 0}
        >
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {current.submit}
        </Button>
      </div>
    </form>
  )
}
