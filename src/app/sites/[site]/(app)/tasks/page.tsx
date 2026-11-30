import type { Metadata } from "next"
import { Suspense } from "react"
import { TasksSkeleton } from "@/features/tasks/tasks-skeleton"
import { TasksView, type TasksSearchParams } from "@/features/tasks/tasks-view"

export const metadata: Metadata = { title: "Tasks" }

export default function TasksPage({ searchParams }: { searchParams: TasksSearchParams }) {
  return (
    <Suspense fallback={<TasksSkeleton />}>
      <TasksView searchParams={searchParams} />
    </Suspense>
  )
}
