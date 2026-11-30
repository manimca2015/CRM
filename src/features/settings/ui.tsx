import { AlertTriangle, Info } from "lucide-react"
import type { ReactNode } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** A titled block on a settings page. */
export function SettingsSection({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn("rounded-xl border bg-card text-card-foreground", className)}>
      <div className="border-b px-4 py-4 md:px-6">
        <h2 className="text-base font-medium">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="px-4 py-5 md:px-6">{children}</div>
    </section>
  )
}

export function FieldError({ id, errors }: { id?: string; errors?: string[] }) {
  if (!errors?.length) return null
  return (
    <p id={id} className="text-xs text-destructive">
      {errors[0]}
    </p>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  )
}

export function Notice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "warning"
  title?: string
  children: ReactNode
  className?: string
}) {
  const Icon = tone === "warning" ? AlertTriangle : Info
  return (
    <div
      role={tone === "warning" ? "alert" : "note"}
      className={cn(
        "flex gap-3 rounded-lg border px-3 py-3 text-sm",
        tone === "warning" ? "border-destructive/30 bg-destructive/5" : "bg-muted/50",
        className
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "warning" ? "text-destructive" : "text-muted-foreground"
        )}
      />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-medium">{title}</p>}
        <div className="text-muted-foreground">{children}</div>
      </div>
    </div>
  )
}

export function SettingsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading settings">
      {[0, 1].map((i) => (
        <div key={i} className="rounded-xl border">
          <div className="space-y-2 border-b px-4 py-4 md:px-6">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="space-y-4 px-4 py-5 md:px-6">
            <Skeleton className="h-11 w-full max-w-md md:h-9" />
            <Skeleton className="h-11 w-full max-w-md md:h-9" />
            <Skeleton className="h-11 w-28 md:h-9" />
          </div>
        </div>
      ))}
    </div>
  )
}
