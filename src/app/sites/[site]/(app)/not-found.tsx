import { SearchX } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"

// Shown inside the shell for a missing record, and equally for a record or
// settings page the member is not allowed to see (so its existence is not revealed).
export default function AppNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <SearchX className="size-5" aria-hidden />
      </div>
      <h1 className="mt-4 text-lg font-medium">Page not found</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        It may have been deleted, or you may not have access to it.
      </p>
      <Button className="mt-5 h-11 md:h-9" nativeButton={false} render={<Link href="/dashboard" />}>
        Back to dashboard
      </Button>
    </div>
  )
}
