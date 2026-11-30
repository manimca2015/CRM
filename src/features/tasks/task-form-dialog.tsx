"use client"

import { Loader2 } from "lucide-react"
import { useId, useState, useTransition, type FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useWorkspace } from "@/components/workspace-provider"
import { createTask, updateTask } from "./actions"
import { fromLocalInputValue, toLocalInputValue } from "./datetime"
import { NativeSelect } from "./native-select"
import type { TaskFormOptions, TaskItem } from "./types"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: TaskFormOptions
  /** Edit this task; omit to create one. */
  task?: TaskItem
}

export function TaskFormDialog({ open, onOpenChange, options, task }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{task ? "Edit task" : "New task"}</DialogTitle>
          <DialogDescription>
            {task
              ? "Change what needs doing, when, and who owns it."
              : "Add a to-do, optionally linked to a contact or deal."}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so its state starts fresh each time and
            the due date is read in the browser's time zone. */}
        <TaskForm task={task} options={options} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const NONE = "none"
/** The task is linked to a record this member cannot see: leave it alone. */
const KEEP = "keep"

function initialLink(task: TaskItem | undefined, options: TaskFormOptions) {
  if (!task) return NONE
  if (task.deal) {
    return options.deals.some((deal) => deal.id === task.deal?.id) ? `deal:${task.deal.id}` : KEEP
  }
  if (task.contact) {
    return options.contacts.some((contact) => contact.id === task.contact?.id)
      ? `contact:${task.contact.id}`
      : KEEP
  }
  return NONE
}

function parseLink(value: string) {
  const [kind, id] = value.split(":")
  if (kind === "contact" && id) return { contactId: id, dealId: null }
  if (kind === "deal" && id) return { contactId: null, dealId: id }
  return { contactId: null, dealId: null }
}

function TaskForm({
  task,
  options,
  onDone,
}: {
  task?: TaskItem
  options: TaskFormOptions
  onDone: () => void
}) {
  const { user, can } = useWorkspace()
  const canAssign = can("records.assign") && options.members.length > 0
  const formId = useId()

  const [content, setContent] = useState(task?.content ?? "")
  const [due, setDue] = useState(() => toLocalInputValue(task?.dueDate))
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? user.id)
  const [startLink] = useState(() => initialLink(task, options))
  const [link, setLink] = useState(startLink)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [pending, startTransition] = useTransition()

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const dueDate = fromLocalInputValue(due)
    if (dueDate === undefined) {
      setErrors({ dueDate: ["Enter a valid date and time."] })
      return
    }
    setErrors({})

    startTransition(async () => {
      const result = task
        ? await updateTask({
            id: task.id,
            content,
            dueDate,
            assigneeId: canAssign ? assigneeId : undefined,
            link: link === startLink ? undefined : parseLink(link),
          })
        : await createTask({
            content,
            dueDate,
            assigneeId: canAssign ? assigneeId : undefined,
            ...parseLink(link),
          })

      if (!result.ok) {
        setErrors(result.fieldErrors ?? {})
        toast.error(result.error)
        return
      }
      toast.success(task ? "Task updated" : "Task added")
      onDone()
    })
  }

  const fieldError = (name: string) =>
    errors[name]?.[0] ? (
      <p id={`${formId}-${name}-error`} role="alert" className="text-sm text-destructive">
        {errors[name][0]}
      </p>
    ) : null
  const describedBy = (name: string) =>
    errors[name]?.[0] ? `${formId}-${name}-error` : undefined

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor={`${formId}-content`}>Task</Label>
        <Textarea
          id={`${formId}-content`}
          name="content"
          required
          autoFocus
          maxLength={2000}
          rows={3}
          placeholder="Send revised proposal"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          aria-invalid={Boolean(errors.content) || undefined}
          aria-describedby={describedBy("content")}
        />
        {fieldError("content")}
      </div>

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
          aria-invalid={Boolean(errors.dueDate) || undefined}
          aria-describedby={describedBy("dueDate")}
        />
        {fieldError("dueDate")}
      </div>

      {canAssign && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${formId}-assignee`}>Assigned to</Label>
          <NativeSelect
            id={`${formId}-assignee`}
            name="assigneeId"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            aria-invalid={Boolean(errors.assigneeId) || undefined}
            aria-describedby={describedBy("assigneeId")}
          >
            {/* A former member may still be the assignee of an old task. */}
            {!options.members.some((member) => member.id === assigneeId) && (
              <option value={assigneeId}>{task?.assigneeName ?? "Unassigned"}</option>
            )}
            {options.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.id === user.id ? `${member.name} (me)` : member.name}
              </option>
            ))}
          </NativeSelect>
          {fieldError("assigneeId")}
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor={`${formId}-link`}>
          Related to <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <NativeSelect
          id={`${formId}-link`}
          name="link"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        >
          <option value={NONE}>Nothing</option>
          {startLink === KEEP && <option value={KEEP}>Keep current link</option>}
          {options.deals.length > 0 && (
            <optgroup label="Deals">
              {options.deals.map((deal) => (
                <option key={deal.id} value={`deal:${deal.id}`}>
                  {deal.label}
                </option>
              ))}
            </optgroup>
          )}
          {options.contacts.length > 0 && (
            <optgroup label="Contacts">
              {options.contacts.map((contact) => (
                <option key={contact.id} value={`contact:${contact.id}`}>
                  {contact.label}
                </option>
              ))}
            </optgroup>
          )}
        </NativeSelect>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-9"
          onClick={onDone}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" className="h-11 md:h-9" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {task ? "Save changes" : "Add task"}
        </Button>
      </DialogFooter>
    </form>
  )
}
