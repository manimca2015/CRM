import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { percentOf } from "./range"

// Dependency-free charts drawn with divs and theme tokens, so tenant brand
// colours apply and both themes work. Each chart is decorative (aria-hidden)
// and paired with a visually hidden table holding the same numbers; every bar
// also carries its value as visible text.

export type BarTone = "primary" | "chart-2" | "chart-3"

const TONE: Record<BarTone, string> = {
  primary: "bg-primary",
  "chart-2": "bg-chart-2",
  "chart-3": "bg-chart-3",
}

export function DataTable({
  caption,
  head,
  rows,
}: {
  caption: string
  head: string[]
  rows: Array<{ key: string; cells: ReactNode[] }>
}) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((label) => (
            <th key={label} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            {row.cells.map((cell, index) =>
              index === 0 ? (
                <th key={index} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={index}>{cell}</td>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export type HorizontalBar = {
  key: string
  label: ReactNode
  /** Visible text at the end of the row, e.g. "3 deals · $55K". */
  valueText: string
  value: number
  tone?: BarTone
}

/** One labelled horizontal bar per row, scaled to the largest value. */
export function HorizontalBars({ bars }: { bars: HorizontalBar[] }) {
  const max = Math.max(0, ...bars.map((bar) => bar.value))
  return (
    <ul aria-hidden className="grid gap-3">
      {bars.map((bar) => (
        <li key={bar.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 truncate">{bar.label}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {bar.valueText}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", TONE[bar.tone ?? "primary"])}
              style={{ width: `${percentOf(bar.value, max)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

export type Column = {
  key: string
  label: string
  /** Visible text above the bar; empty string hides it (zero buckets). */
  valueText: string
  value: number
}

/** Vertical bars over time. Scrolls sideways when there are many buckets. */
export function ColumnChart({ columns }: { columns: Column[] }) {
  const max = Math.max(0, ...columns.map((column) => column.value))
  // Label every bar when there is room, otherwise every nth.
  const labelEvery = Math.ceil(columns.length / 8)

  return (
    <div aria-hidden className="overflow-x-auto pb-1">
      <div
        className="flex h-48 items-stretch gap-1.5"
        style={{ minWidth: `${columns.length * 1.75}rem` }}
      >
        {columns.map((column, index) => {
          const height = percentOf(column.value, max)
          return (
            <div key={column.key} className="flex min-w-0 flex-1 flex-col items-center">
              {/* pt-4 reserves room for the value label above a full-height bar. */}
              <div className="w-full flex-1 border-b pt-4">
                <div className="relative h-full">
                  <div
                    className="absolute inset-x-0 bottom-0 mx-auto max-w-10 rounded-t-sm bg-primary"
                    style={{ height: `${height}%`, minHeight: column.value > 0 ? 2 : 0 }}
                  />
                  <span
                    className="absolute left-1/2 -translate-x-1/2 text-[0.65rem] leading-none whitespace-nowrap text-muted-foreground tabular-nums"
                    style={{ bottom: `calc(${height}% + 4px)` }}
                  >
                    {column.valueText}
                  </span>
                </div>
              </div>
              <span className="mt-1.5 h-4 text-[0.65rem] leading-none whitespace-nowrap text-muted-foreground">
                {index % labelEvery === 0 ? column.label : ""}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
