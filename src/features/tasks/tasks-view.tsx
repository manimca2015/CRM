import { PageHeader } from "@/components/page-header"
import { requireTenantContext } from "@/lib/context"
import { can } from "@/lib/permissions"
import { parseTaskFilter, visibleTaskFilters } from "./filters"
import { NewTaskButton } from "./new-task-button"
import { TASK_PAGE_SIZE, getTaskFormOptions, listTasks } from "./queries"
import { TaskFilterTabs } from "./task-filter-tabs"
import { TaskList } from "./task-list"

export type TasksSearchParams = Promise<Record<string, string | string[] | undefined>>

/** The tasks page body. Reads the session and URL, so render it inside Suspense. */
export async function TasksView({ searchParams }: { searchParams: TasksSearchParams }) {
  const [params, ctx] = await Promise.all([searchParams, requireTenantContext()])
  const now = new Date()
  const canViewAll = can(ctx.role, "records.viewAll")
  const filter = parseTaskFilter(params.filter, canViewAll)

  const [result, options] = await Promise.all([
    listTasks(ctx, filter, now),
    getTaskFormOptions(ctx),
  ])

  return (
    <>
      <PageHeader
        title="Tasks"
        description="Follow-ups and to-dos for you and your team."
        actions={<NewTaskButton options={options} />}
      />
      <TaskFilterTabs
        filters={visibleTaskFilters(canViewAll)}
        active={filter}
        counts={result.counts}
      />
      <TaskList
        key={filter}
        tasks={result.tasks}
        filter={filter}
        now={now.toISOString()}
        options={options}
      />
      {result.hasMore && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          Showing the first {TASK_PAGE_SIZE} tasks. Complete or filter tasks to see the rest.
        </p>
      )}
    </>
  )
}
