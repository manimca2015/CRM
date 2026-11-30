"use client"

import { CheckSquare, KanbanSquare, Loader2, Pencil, Trash2, UserRound } from "lucide-react"
import Link from "next/link"
import { useOptimistic, useState, useTransition } from "react"
import { toast } from "sonner"
import { EmptyState } from "@/components/empty-state"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useWorkspace } from "@/components/workspace-provider"
import { cn } from "@/lib/utils"
import { deleteTask, setTaskCompleted } from "./actions"
import { DueBadge } from "./due-badge"
import { canManageTask, dueState, type TaskFilter } from "./filters"
import { LocalDateTime } from "./local-time"
import { NewTaskButton } from "./new-task-button"
import { TaskFormDialog } from "./task-form-dialog"
import type { TaskFormOptions, TaskItem } from "./types"

const EMPTY: Record<TaskFilter, { title: string; description: string }> = {
  mine: {
    title: "You're all caught up",
    description: "Tasks assigned to you show up here. Add one to keep a follow-up from slipping.",
  },
  all: {
    title: "No open tasks",
    description: "Nobody on the team has an open task right now.",
  },
  overdue: {
    title: "Nothing overdue",
    description: "Every task with a due date is still on time.",
  },
  completed: {
    title: "No completed tasks yet",
    description: "Tasks you tick off are kept here.",
  },
}

type Props = {
  tasks: TaskItem[]
  filter: TaskFilter
  /** Server time of this render (ISO), so overdue is computed consistently. */
  now: string
  options: TaskFormOptions
}

export function TaskList({ tasks, filter, now, options }: Props) {
  const { user, can } = useWorkspace()
  const member = { id: user.id, canAssign: can("records.assign") }
  const nowDate = new Date(now)

  const [optimisticTasks, applyOptimistic] = useOptimistic(
    tasks,
    (state, change: { id: string; completed: boolean }) =>
      state.map((task) =>
        task.id === change.id ? { ...task, completedAt: change.completed ? now : null } : task
      )
  )
  const [, startToggle] = useTransition()
  const [editing, setEditing] = useState<TaskItem | null>(null)
  // Kept separate from `editing` so the dialog keeps its content while it closes.
  const [editOpen, setEditOpen] = useState(false)
  const openEditor = (task: TaskItem) => {
    setEditing(task)
    setEditOpen(true)
  }
  const [deleting, setDeleting] = useState<TaskItem | null>(null)
  const [deletePending, startDelete] = useTransition()

  function toggle(task: TaskItem, completed: boolean) {
    startToggle(async () => {
      applyOptimistic({ id: task.id, completed })
      const result = await setTaskCompleted({ id: task.id, completed })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(completed ? "Task completed" : "Task reopened", {
        action: { label: "Undo", onClick: () => toggle(task, !completed) },
      })
    })
  }

  function confirmDelete() {
    if (!deleting) return
    const task = deleting
    startDelete(async () => {
      const result = await deleteTask({ id: task.id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Task deleted")
      setDeleting(null)
    })
  }

  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={CheckSquare}
        title={EMPTY[filter].title}
        description={EMPTY[filter].description}
        action={
          filter === "mine" || filter === "all" ? (
            <NewTaskButton options={options} variant="outline" />
          ) : undefined
        }
      />
    )
  }

  const rows = optimisticTasks.map((task) => {
    const done = Boolean(task.completedAt)
    return {
      task,
      done,
      state: dueState(task, nowDate),
      manageable: canManageTask(task, member),
      checkbox: (
        <Checkbox
          checked={done}
          onCheckedChange={(checked) => toggle(task, checked)}
          aria-label={`Mark "${task.content}" as ${done ? "not done" : "done"}`}
          // 20px box with a 44px hit area.
          className="size-5 after:-inset-3"
        />
      ),
    }
  })

  return (
    <>
      {/* Cards below md */}
      <ul className="grid gap-3 md:hidden">
        {rows.map(({ task, done, state, manageable, checkbox }) => (
          <li
            key={task.id}
            className="flex gap-3 rounded-xl bg-card p-3 text-card-foreground ring-1 ring-foreground/10"
          >
            <div className="flex size-11 shrink-0 items-center justify-center">{checkbox}</div>
            <div className="min-w-0 flex-1 py-1">
              <p className={cn("text-sm font-medium break-words", done && "text-muted-foreground line-through")}>
                {task.content}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <DueLine task={task} />
                <DueBadge state={state} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <RecordLinks task={task} />
                {task.assigneeName && (
                  <span className="inline-flex items-center gap-1">
                    <UserRound className="size-3.5" aria-hidden />
                    <span className="sr-only">Assigned to </span>
                    {task.assigneeId === user.id ? "Me" : task.assigneeName}
                  </span>
                )}
              </div>
            </div>
            {manageable && (
              <div className="flex shrink-0 flex-col">
                <RowActions task={task} onEdit={openEditor} onDelete={setDeleting} />
              </div>
            )}
          </li>
        ))}
      </ul>

      {/* Table from md up */}
      <div className="hidden rounded-xl bg-card ring-1 ring-foreground/10 md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12 pl-4">
                <span className="sr-only">Done</span>
              </TableHead>
              <TableHead>Task</TableHead>
              <TableHead>Due</TableHead>
              <TableHead>Related to</TableHead>
              <TableHead>Assigned to</TableHead>
              <TableHead className="w-24 pr-4 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ task, done, state, manageable, checkbox }) => (
              <TableRow key={task.id}>
                <TableCell className="pl-4">{checkbox}</TableCell>
                <TableCell className="max-w-xs whitespace-normal lg:max-w-md">
                  <span className={cn("font-medium break-words", done && "text-muted-foreground line-through")}>
                    {task.content}
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <DueLine task={task} />
                    <DueBadge state={state} />
                  </div>
                </TableCell>
                <TableCell className="max-w-56 whitespace-normal">
                  <div className="flex flex-col gap-0.5 text-muted-foreground">
                    <RecordLinks task={task} fallback="—" />
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {task.assigneeName
                    ? task.assigneeId === user.id
                      ? "Me"
                      : task.assigneeName
                    : "Unassigned"}
                </TableCell>
                <TableCell className="pr-4 text-right">
                  {manageable && (
                    <div className="flex justify-end">
                      <RowActions task={task} onEdit={openEditor} onDelete={setDeleting} />
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <TaskFormDialog
        open={editOpen && editing !== null}
        onOpenChange={setEditOpen}
        options={options}
        task={editing ?? undefined}
      />

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && !deletePending && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{deleting?.content}&rdquo; will be removed for everyone. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9" disabled={deletePending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 md:h-9"
              onClick={confirmDelete}
              disabled={deletePending}
            >
              {deletePending && <Loader2 className="animate-spin" aria-hidden />}
              Delete task
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function DueLine({ task }: { task: TaskItem }) {
  if (task.completedAt) {
    return (
      <span>
        Completed <LocalDateTime iso={task.completedAt} />
      </span>
    )
  }
  if (!task.dueDate) return <span>No due date</span>
  return (
    <span>
      <span className="md:sr-only">Due </span>
      <LocalDateTime iso={task.dueDate} />
    </span>
  )
}

const linkClass =
  "inline-flex min-h-6 items-center gap-1 rounded-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"

function RecordLinks({ task, fallback }: { task: TaskItem; fallback?: string }) {
  const deal = task.deal?.name ? task.deal : null
  const contact = task.contact?.name ? task.contact : null
  if (!deal && !contact) return fallback ? <span>{fallback}</span> : null
  return (
    <>
      {deal && (
        <Link href={`/deals/${deal.id}`} className={linkClass}>
          <KanbanSquare className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="sr-only">Deal: </span>
          {deal.name}
        </Link>
      )}
      {contact && (
        <Link href={`/contacts/${contact.id}`} className={linkClass}>
          <UserRound className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="sr-only">Contact: </span>
          {contact.name}
        </Link>
      )}
    </>
  )
}

function RowActions({
  task,
  onEdit,
  onDelete,
}: {
  task: TaskItem
  onEdit: (task: TaskItem) => void
  onDelete: (task: TaskItem) => void
}) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="size-11 md:size-8"
        onClick={() => onEdit(task)}
        aria-label={`Edit "${task.content}"`}
      >
        <Pencil aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-11 text-destructive hover:text-destructive md:size-8"
        onClick={() => onDelete(task)}
        aria-label={`Delete "${task.content}"`}
      >
        <Trash2 aria-hidden />
      </Button>
    </>
  )
}
