"use client"

import { Loader2 } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useId, useTransition } from "react"
import { cn } from "@/lib/utils"
import { NativeSelect } from "@/features/tasks/native-select"
import { DEFAULT_RANGE, RANGE_LABELS, RANGE_PRESETS, type RangePreset } from "./range"

function dashboardHref(range: RangePreset, rep: string | null) {
  const params = new URLSearchParams()
  if (range !== DEFAULT_RANGE) params.set("range", range)
  if (rep) params.set("rep", rep)
  const query = params.toString()
  return query ? `/dashboard?${query}` : "/dashboard"
}

const SHORT_LABELS: Record<RangePreset, string> = {
  "30d": "30 days",
  "90d": "90 days",
  year: "This year",
  all: "All time",
}

/**
 * Date-range presets and (for members with team analytics) a rep picker.
 * Both live in the URL (`?range=&rep=`), so a view can be shared or reloaded.
 * The current values come from the server, which has already validated them.
 */
export function DashboardFilterBar({
  range,
  rep,
  reps,
}: {
  range: RangePreset
  rep: string | null
  /** Empty for members without `analytics.viewTeam`: no rep filter is shown. */
  reps: Array<{ id: string; name: string }>
}) {
  const router = useRouter()
  const selectId = useId()
  const [pending, startTransition] = useTransition()

  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <nav aria-label="Date range" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-1 rounded-lg bg-muted p-1">
          {RANGE_PRESETS.map((preset) => {
            const selected = preset === range
            return (
              <li key={preset}>
                <Link
                  href={dashboardHref(preset, rep)}
                  aria-current={selected ? "true" : undefined}
                  aria-label={RANGE_LABELS[preset]}
                  className={cn(
                    "inline-flex h-11 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8",
                    selected
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {SHORT_LABELS[preset]}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {reps.length > 0 && (
        <div className="flex items-center gap-2">
          <label htmlFor={selectId} className="shrink-0 text-sm text-muted-foreground">
            Rep
          </label>
          <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
            <NativeSelect
              id={selectId}
              value={rep ?? ""}
              onChange={(event) => {
                const next = event.target.value || null
                startTransition(() => router.push(dashboardHref(range, next)))
              }}
            >
              <option value="">Everyone</option>
              {reps.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Loader2
            aria-hidden
            className={cn("size-4 shrink-0 animate-spin text-muted-foreground", !pending && "invisible")}
          />
        </div>
      )}
    </div>
  )
}
