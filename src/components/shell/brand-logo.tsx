import { cn } from "@/lib/utils"

/** Tenant logo, or a monogram in the brand color when none is uploaded. */
export function BrandLogo({
  name,
  logoUrl,
  className,
  showName = true,
}: {
  name: string
  logoUrl?: string | null
  className?: string
  showName?: boolean
}) {
  if (logoUrl) {
    return (
      // Tenant-uploaded asset of unknown dimensions from object storage.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt={name}
        className={cn("h-8 w-auto max-w-40 object-contain", className)}
      />
    )
  }
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
      >
        {name.trim().charAt(0).toUpperCase() || "C"}
      </span>
      {showName && (
        <span className="truncate text-sm font-semibold tracking-tight">{name}</span>
      )}
    </span>
  )
}
