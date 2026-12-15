"use client"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import type { DuplicateFlag, ImportRecord } from "./csv"

/** More rows than this are covered by the bulk buttons only. */
const MAX_SHOWN = 200

const REASON: Record<DuplicateFlag["reason"], string> = {
  phone: "same phone",
  name: "similar name at the same company",
}

/**
 * Rows that may already exist. Unchecked means the row is skipped; the user
 * ticks "Import anyway" for the ones they want after all.
 */
export function DuplicatesPanel({
  flags,
  records,
  importAnyway,
  onChange,
  disabled,
}: {
  flags: DuplicateFlag[]
  records: ImportRecord[]
  importAnyway: Set<number>
  onChange: (next: Set<number>) => void
  disabled?: boolean
}) {
  const names = new Map(records.map((record) => [record.line, `${record.firstName} ${record.lastName}`.trim()]))
  const shown = flags.slice(0, MAX_SHOWN)

  function toggle(line: number, checked: boolean) {
    const next = new Set(importAnyway)
    if (checked) next.add(line)
    else next.delete(line)
    onChange(next)
  }

  return (
    <section aria-labelledby="import-duplicates-heading">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h3 id="import-duplicates-heading" className="text-sm font-medium">
          Possible duplicates ({flags.length.toLocaleString("en-US")})
        </h3>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(new Set())}
          >
            Skip all
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(new Set(flags.map((flag) => flag.line)))}
          >
            Import all anyway
          </Button>
        </div>
      </div>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-xl border text-sm" tabIndex={0}>
        {shown.map((flag) => {
          const textId = `import-duplicate-${flag.line}`
          return (
            <li key={flag.line} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
              <span id={textId} className="min-w-0 break-words">
                Row {flag.line}: {names.get(flag.line) ?? ""}, possible duplicate of {flag.match} ·{" "}
                {REASON[flag.reason]}
              </span>
              <label className="flex min-h-8 shrink-0 cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={importAnyway.has(flag.line)}
                  disabled={disabled}
                  aria-describedby={textId}
                  onCheckedChange={(checked) => toggle(flag.line, checked === true)}
                />
                Import anyway
              </label>
            </li>
          )
        })}
        {flags.length > shown.length && (
          <li className="px-3 py-2 text-muted-foreground">
            and {(flags.length - shown.length).toLocaleString("en-US")} more
          </li>
        )}
      </ul>
    </section>
  )
}
