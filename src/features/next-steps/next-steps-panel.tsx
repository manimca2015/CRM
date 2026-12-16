"use client"

import { CalendarDays, Check, CheckSquare, Lightbulb, Mail, Phone, type LucideIcon } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useAction } from "@/features/settings/use-action"
import { createTask } from "@/features/tasks/actions"
import { fromLocalInputValue } from "@/features/tasks/datetime"
import { formatDate } from "@/lib/format"
import { suggestNextSteps } from "./actions"
import { localDueAt, taskContentFor, type NextStep, type NextStepKind } from "./next-steps"

const FAILED = "Couldn't get suggestions. Try again."

const KIND: Record<NextStepKind, { icon: LucideIcon; label: string }> = {
  call: { icon: Phone, label: "Call" },
  email: { icon: Mail, label: "Email" },
  meeting: { icon: CalendarDays, label: "Meeting" },
  task: { icon: CheckSquare, label: "Task" },
}

/** "Next steps" card on an open deal: AI suggestions, each addable as a task. */
export function NextStepsPanel({ dealId }: { dealId: string }) {
  const headingId = useId()
  const suggest = useAction()
  const add = useAction()
  const [steps, setSteps] = useState<NextStep[] | null>(null)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [added, setAdded] = useState<Set<number>>(new Set())

  const suggestError =
    suggest.error ?? (Object.keys(suggest.fieldErrors).length > 0 ? FAILED : null)

  function runSuggest() {
    suggest.run(
      () => suggestNextSteps({ dealId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      {
        inline: true,
        onSuccess: (data) => {
          setSteps(data.steps)
          setOwnerId(data.ownerId)
          setAdded(new Set())
        },
      },
      "suggest"
    )
  }

  function addStep(step: NextStep, index: number) {
    add.run(
      () =>
        createTask({
          content: taskContentFor(step),
          // 09:00 local on the day, or the next hour when that is already past today.
          dueDate: fromLocalInputValue(localDueAt(step.dueDate, new Date())),
          assigneeId: ownerId,
          dealId,
        }),
      {
        success: "Task added.",
        onSuccess: () => setAdded((prev) => new Set(prev).add(index)),
      },
      `add-${index}`
    )
  }

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={suggest.pending}
      className="rounded-xl border bg-card text-card-foreground"
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <h2 id={headingId} className="flex items-center gap-1.5 text-sm font-medium">
          <Lightbulb className="size-4 text-muted-foreground" aria-hidden /> Next steps
        </h2>
        <Button
          size="sm"
          variant="outline"
          onClick={runSuggest}
          // New suggestions reuse row indexes; wait for an add to finish first.
          disabled={suggest.pending || add.pending}
          className="min-h-11 md:min-h-8"
        >
          {steps ? "Suggest again" : "Suggest next steps"}
        </Button>
      </div>

      <div className="p-4" aria-live="polite">
        {suggest.pending ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        ) : suggestError ? (
          <p role="alert" className="text-sm text-destructive">
            {suggestError}
          </p>
        ) : steps === null ? (
          <p className="text-sm text-muted-foreground">
            Get suggested next actions with due dates, based on this deal&apos;s stage and activity.
          </p>
        ) : steps.length === 0 ? (
          <p className="text-sm text-muted-foreground">No next steps suggested.</p>
        ) : (
          <ul className="divide-y">
            {steps.map((step, index) => {
              const { icon: Icon, label } = KIND[step.kind]
              const isAdded = added.has(index)
              const isAdding = add.pendingKey === `add-${index}`
              return (
                <li key={index} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label={label} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      <span className="sr-only">{label}: </span>
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Due {formatDate(step.dueDate)}
                      {step.reason && <> · {step.reason}</>}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={isAdded ? "ghost" : "secondary"}
                    onClick={() => addStep(step, index)}
                    disabled={isAdded || add.pending}
                    className="min-h-11 shrink-0 md:min-h-8"
                  >
                    {isAdded ? (
                      <>
                        <Check className="size-3.5" aria-hidden /> Added
                      </>
                    ) : isAdding ? (
                      "Adding…"
                    ) : (
                      "Add task"
                    )}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
