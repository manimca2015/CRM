import Link from "next/link"
import { cn } from "@/lib/utils"
import { TASK_FILTER_LABELS, type TaskFilter } from "./filters"

/** Filter tabs as plain links, so the filter lives in the URL (`?filter=`). */
export function TaskFilterTabs({
  filters,
  active,
  counts,
}: {
  filters: TaskFilter[]
  active: TaskFilter
  counts: Partial<Record<TaskFilter, number>>
}) {
  return (
    <nav aria-label="Task filters" className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-2">
        {filters.map((filter) => {
          const selected = filter === active
          const count = counts[filter]
          return (
            <li key={filter}>
              <Link
                href={filter === "mine" ? "/tasks" : `/tasks?filter=${filter}`}
                aria-current={selected ? "page" : undefined}
                className={cn(
                  "inline-flex h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {TASK_FILTER_LABELS[filter]}
                {typeof count === "number" && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-xs tabular-nums",
                      selected ? "bg-primary-foreground/20" : "bg-muted"
                    )}
                  >
                    {count}
                    <span className="sr-only">{count === 1 ? " task" : " tasks"}</span>
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
