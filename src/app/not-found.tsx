import Link from "next/link"

// Global 404: unknown platform routes, and hosts that are not a known workspace.
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-medium text-muted-foreground">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        This page could not be found
      </h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        Check the address, or the workspace URL you were given.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
      >
        Go to the home page
      </Link>
    </main>
  )
}
