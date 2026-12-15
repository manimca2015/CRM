"use client"

import { Building2, CheckCircle2, Loader2, Save, Sparkles } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { useWorkspace } from "@/components/workspace-provider"
import { useAction } from "@/features/settings/use-action"
import { listCompaniesWithoutIndustry, setCompanyIndustries, suggestIndustries } from "./actions"
import { AiOffNote, type AiOffReason } from "./ai-off-note"
import { INDUSTRY_LIMITS } from "./industry-suggest"
import {
  applyIndustrySuggestions,
  industryError,
  industryRows,
  savedIndustriesCopy,
  selectedIndustryItems,
  type IndustryRow,
} from "./view-logic"

const SUGGEST_FAILED = "Couldn't get suggestions. Try again."

/**
 * Industry review for up to 20 companies with none. Claude's suggestions only
 * prefill the rows; nothing is saved until "Save selected".
 */
export function IndustriesTab({ aiOffReason }: { aiOffReason: AiOffReason }) {
  const { tenant } = useWorkspace()
  const loader = useAction()
  const suggester = useAction()
  const saver = useAction()
  const [rows, setRows] = useState<IndustryRow[] | null>(null)
  const [suggestFailed, setSuggestFailed] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)

  if (!tenant.aiAvailable) return <AiOffNote reason={aiOffReason} />

  const busy = loader.pending || suggester.pending || saver.pending
  const items = rows ? selectedIndustryItems(rows) : []
  const blocked = (rows ?? []).some(
    (row) => row.checked && row.industry.trim() !== "" && industryError(row.industry) !== null,
  )

  function load() {
    setSaved(null)
    loader.run(() => listCompaniesWithoutIndustry(), {
      onSuccess: (list) => {
        setRows(industryRows(list))
        setSuggestFailed(false)
      },
    })
  }

  function suggest() {
    if (!rows || rows.length === 0) return
    setSaved(null)
    setSuggestFailed(false)
    suggester.run(() => suggestIndustries({ companyIds: rows.map((row) => row.id) }), {
      onSuccess: ({ suggestions, aiFailed }) => {
        setSuggestFailed(aiFailed)
        setRows((current) => current && applyIndustrySuggestions(current, suggestions))
      },
    })
  }

  function update(id: string, patch: Partial<Pick<IndustryRow, "industry" | "checked">>) {
    setRows((current) => current && current.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function save() {
    if (items.length === 0 || blocked) return
    const sent = new Set(items.map((item) => item.companyId))
    setSaved(null)
    saver.run(() => setCompanyIndustries({ items }), {
      inline: true,
      onSuccess: ({ updated }) => {
        // Sent rows are done either way: saved now, or given an industry meanwhile.
        setRows((current) => current && current.filter((row) => !sent.has(row.id)))
        setSaved(savedIndustriesCopy(updated))
      },
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Up to 20 companies with no industry. Claude suggests one from the name and domain; you review before saving.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11 md:h-9" onClick={load} disabled={busy}>
            {loader.pending ? <Loader2 className="animate-spin" /> : <Building2 />}
            Load companies
          </Button>
          {rows && rows.length > 0 && (
            <Button className="h-11 md:h-9" onClick={suggest} disabled={busy}>
              {suggester.pending ? <Loader2 className="animate-spin" /> : <Sparkles />}
              Suggest industries
            </Button>
          )}
        </div>
      </div>

      {saved && (
        <p role="status" className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden />
          {saved}
        </p>
      )}
      {suggestFailed && (
        <p role="alert" className="text-sm text-destructive">
          {SUGGEST_FAILED}
        </p>
      )}

      {rows &&
        (rows.length === 0 ? (
          <EmptyState icon={Building2} title="Every company you can see has an industry." />
        ) : (
          <>
            <ul className="divide-y rounded-xl border" aria-label="Companies without industry">
              {rows.map((row) => {
                const inputId = `industry-${row.id}`
                const error = row.checked && row.industry.trim() !== "" ? industryError(row.industry) : null
                return (
                  <li key={row.id} className="grid gap-3 p-4 md:grid-cols-[auto_minmax(0,14rem)_minmax(0,1fr)] md:items-center">
                    <div className="flex size-6 items-center justify-center">
                      <Checkbox
                        checked={row.checked}
                        onCheckedChange={(checked) => update(row.id, { checked })}
                        disabled={saver.pending}
                        aria-label={`Save industry for ${row.name}`}
                        className="size-5 after:-inset-3"
                      />
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/companies/${row.id}`}
                        className="block truncate text-sm font-medium underline-offset-4 hover:underline"
                      >
                        {row.name}
                      </Link>
                      <p className="truncate text-sm text-muted-foreground">{row.domain ?? "No domain"}</p>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <label htmlFor={inputId} className="sr-only">
                          Industry for {row.name}
                        </label>
                        <Input
                          id={inputId}
                          value={row.industry}
                          onChange={(event) => update(row.id, { industry: event.target.value })}
                          maxLength={INDUSTRY_LIMITS.maxChars}
                          placeholder="Industry"
                          autoComplete="off"
                          disabled={saver.pending}
                          aria-invalid={error ? true : undefined}
                          className="h-11 md:h-9"
                        />
                        {row.confidence && (
                          <Badge variant="outline" className="shrink-0">
                            {row.confidence === "high" ? "High confidence" : "Low confidence"}
                          </Badge>
                        )}
                      </div>
                      {error && <p className="text-sm text-destructive">{error}</p>}
                    </div>
                  </li>
                )
              })}
            </ul>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
              {saver.error && (
                <p role="alert" className="text-sm text-destructive">
                  {saver.error}
                </p>
              )}
              <Button className="h-11 md:h-9" onClick={save} disabled={busy || items.length === 0 || blocked}>
                {saver.pending ? <Loader2 className="animate-spin" /> : <Save />}
                Save selected
              </Button>
            </div>
          </>
        ))}
    </div>
  )
}
