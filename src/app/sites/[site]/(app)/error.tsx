"use client"

import { TriangleAlert } from "lucide-react"
import { useEffect } from "react"
import { Button } from "@/components/ui/button"

// Error boundary for app pages. The shell (sidebar, top bar) stays usable.
export default function AppError({
  error,
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center"
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <TriangleAlert className="size-5" aria-hidden />
      </div>
      <h1 className="mt-4 text-lg font-medium">This page couldn&apos;t load</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Something went wrong on our side. Your data is safe. Try again, and if it keeps
        happening, reload the page.
      </p>
      <Button className="mt-5 h-11 md:h-9" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  )
}
