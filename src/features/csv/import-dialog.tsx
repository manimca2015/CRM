"use client"

import { CheckCircle2, FileUp, Loader2, Upload } from "lucide-react"
import Papa from "papaparse"
import { useMemo, useState, useTransition, type ChangeEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useWorkspace } from "@/components/workspace-provider"
import { CONTROL_HEIGHT, NativeSelect, useCloseOnHide } from "@/features/contacts/form-fields"
import { importContacts, type ImportResult } from "./actions"
import {
  MAX_CELL_LENGTH,
  MAX_IMPORT_BYTES,
  autoMapColumns,
  checkImportSize,
  importTargets,
  mappingProblems,
  validateImportRows,
  type RowError,
} from "./csv"

type Parsed = { fileName: string; headers: string[]; rows: string[][] }
type Step = "upload" | "map" | "preview" | "done"

const count = (n: number, noun: string) => `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`

export function ImportContactsButton() {
  const [open, setOpen] = useState(false)
  useCloseOnHide(() => setOpen(false))
  return (
    <>
      <Button variant="outline" className={CONTROL_HEIGHT} onClick={() => setOpen(true)}>
        <Upload /> Import
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
          <ImportFlow onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

function ImportFlow({ onClose }: { onClose: () => void }) {
  const workspace = useWorkspace()
  const defs = workspace.tenant.customFields.contact
  const targets = useMemo(() => importTargets(defs), [defs])

  const [step, setStep] = useState<Step>("upload")
  const [parsing, setParsing] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [columns, setColumns] = useState<Array<string | null>>([])
  const [matchCompanies, setMatchCompanies] = useState(true)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    setFileError(null)
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError(checkImportSize({ bytes: file.size, rows: 1 }))
      return
    }
    setParsing(true)
    Papa.parse<string[]>(file, {
      skipEmptyLines: "greedy",
      complete: ({ data }) => {
        setParsing(false)
        const [headerRow, ...rows] = data
        const headers = (headerRow ?? []).map((header) => String(header ?? "").trim())
        if (headers.length === 0 || headers.every((header) => header === "")) {
          setFileError("We couldn't find a header row. The first line should name the columns.")
          return
        }
        if (headers.length > 200) {
          setFileError("That file has more than 200 columns. Remove the ones you don't need.")
          return
        }
        const sizeProblem = checkImportSize({ bytes: file.size, rows: rows.length })
        if (sizeProblem) {
          setFileError(sizeProblem)
          return
        }
        setParsed({ fileName: file.name, headers, rows })
        setColumns(autoMapColumns(headers, targets))
        setStep("map")
      },
      error: () => {
        setParsing(false)
        setFileError("We couldn't read that file. Make sure it is a CSV file and try again.")
      },
    })
  }

  function setColumn(index: number, target: string | null) {
    // A field can come from one column only: taking it here frees it elsewhere.
    setColumns((current) =>
      current.map((value, i) => (i === index ? target : target && value === target ? null : value))
    )
  }

  const problem = parsed ? mappingProblems(columns, targets) : null
  const preview = useMemo(
    () =>
      parsed && step === "preview"
        ? validateImportRows({ columns, rows: parsed.rows, defs })
        : null,
    [parsed, step, columns, defs]
  )
  const companyMapped = columns.includes("company")

  function onImport() {
    if (!parsed) return
    const mapped = columns.flatMap((target, index) => (target ? [index] : []))
    const rows: string[][] = []
    const lines: number[] = []
    // Rows the server could not even accept are reported here instead of sent.
    const unsendable: RowError[] = []
    parsed.rows.forEach((row, index) => {
      const line = index + 2
      if (row.length !== parsed.headers.length) {
        unsendable.push({
          line,
          message: `Expected ${parsed.headers.length} columns but found ${row.length}.`,
        })
      } else if (mapped.some((column) => row[column].length > MAX_CELL_LENGTH)) {
        unsendable.push({ line, message: "A value in this row is too long to import." })
      } else {
        rows.push(mapped.map((column) => row[column]))
        lines.push(line)
      }
    })
    if (rows.length === 0) {
      setSubmitError("None of the rows in this file can be imported.")
      return
    }

    setSubmitError(null)
    startTransition(async () => {
      try {
        const response = await importContacts({
          columns: mapped.map((column) => columns[column]),
          rows,
          lines,
          matchCompanies: companyMapped && matchCompanies,
        })
        if (!response.ok) {
          setSubmitError(response.error)
          toast.error("Import failed. Nothing was imported.")
          return
        }
        const errors = [...unsendable, ...response.data.errors].sort((a, b) => a.line - b.line)
        setResult({
          ...response.data,
          skipped: response.data.skipped + unsendable.length,
          errors,
        })
        setStep("done")
        toast.success(`Imported ${count(response.data.imported, "contact")}.`)
      } catch {
        setSubmitError(
          "The server didn't accept this import. The file may be too large to send in one go: split it into smaller files and try again."
        )
      }
    })
  }

  if (step === "upload" || !parsed) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Import contacts</DialogTitle>
          <DialogDescription>
            Upload a CSV file with a header row. You&apos;ll choose which columns to import next.
          </DialogDescription>
        </DialogHeader>
        <label
          className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center transition-colors hover:bg-muted/50 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          {parsing ? (
            <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
          ) : (
            <FileUp aria-hidden className="size-6 text-muted-foreground" />
          )}
          <span className="text-sm font-medium">{parsing ? "Reading file…" : "Choose a CSV file"}</span>
          <span className="text-xs text-muted-foreground">Up to 5 MB and 10,000 rows</span>
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={onFile}
            disabled={parsing}
          />
        </label>
        {fileError && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {fileError}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" className={CONTROL_HEIGHT} onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </>
    )
  }

  if (step === "map") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Match columns</DialogTitle>
          <DialogDescription>
            {parsed.fileName}: {count(parsed.rows.length, "row")}. Choose the contact field for each
            column, or leave it out.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-xl border">
          {parsed.headers.map((header, index) => {
            const sample = parsed.rows.find((row) => (row[index] ?? "").trim() !== "")?.[index]
            const id = `import-column-${index}`
            return (
              <li key={index} className="grid gap-2 p-3 sm:grid-cols-2 sm:items-center">
                <label htmlFor={id} className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {header || `Column ${index + 1}`}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {sample ? `e.g. ${sample.trim().slice(0, 60)}` : "No values"}
                  </span>
                </label>
                <NativeSelect
                  id={id}
                  value={columns[index] ?? ""}
                  onChange={(event) => setColumn(index, event.target.value || null)}
                >
                  <option value="">Don&apos;t import</option>
                  {targets.map((target) => (
                    <option key={target.key} value={target.key}>
                      {target.label}
                    </option>
                  ))}
                </NativeSelect>
              </li>
            )
          })}
        </ul>
        {companyMapped && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <Checkbox
              checked={matchCompanies}
              onCheckedChange={(checked) => setMatchCompanies(checked === true)}
            />
            Link contacts to companies by name, creating companies that don&apos;t exist yet
          </label>
        )}
        {problem && (
          <p role="alert" className="rounded-lg bg-muted px-3 py-2 text-sm">
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            className={CONTROL_HEIGHT}
            onClick={() => {
              setParsed(null)
              setStep("upload")
            }}
          >
            Choose another file
          </Button>
          <Button className={CONTROL_HEIGHT} disabled={problem !== null} onClick={() => setStep("preview")}>
            Check rows
          </Button>
        </DialogFooter>
      </>
    )
  }

  if (step === "preview" && preview) {
    const shownColumns = columns.flatMap((target, index) => (target ? [{ target, index }] : []))
    return (
      <>
        <DialogHeader>
          <DialogTitle>Review import</DialogTitle>
          <DialogDescription>
            {count(preview.valid.length, "row")} ready to import
            {preview.errors.length > 0 && `, ${count(preview.errors.length, "row")} will be skipped`}.
            Contacts whose email already exists are skipped too.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">First rows of the file</caption>
            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Row</th>
                {shownColumns.map(({ target, index }) => (
                  <th key={index} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                    {targets.find((t) => t.key === target)?.label.replace(/ \(.*\)$/, "") ?? target}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {parsed.rows.slice(0, 5).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  <td className="px-3 py-2 text-muted-foreground">{rowIndex + 2}</td>
                  {shownColumns.map(({ index }) => (
                    <td key={index} className="max-w-48 truncate px-3 py-2">
                      {row[index] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {preview.errors.length > 0 && <ErrorList title="Rows that will be skipped" errors={preview.errors} />}

        {submitError && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {submitError}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            className={CONTROL_HEIGHT}
            onClick={() => setStep("map")}
            disabled={pending}
          >
            Back
          </Button>
          <Button
            className={CONTROL_HEIGHT}
            onClick={onImport}
            disabled={pending || preview.valid.length === 0}
          >
            {pending && <Loader2 className="animate-spin" />}
            {pending ? "Importing…" : `Import ${count(preview.valid.length, "contact")}`}
          </Button>
        </DialogFooter>
      </>
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CheckCircle2 aria-hidden className="size-5 text-primary" /> Import finished
        </DialogTitle>
        <DialogDescription>
          {result
            ? `${count(result.imported, "contact")} imported, ${count(result.skipped, "row")} skipped` +
              (result.companiesCreated > 0
                ? `, ${result.companiesCreated.toLocaleString("en-US")} ${result.companiesCreated === 1 ? "company" : "companies"} created.`
                : ".")
            : ""}
        </DialogDescription>
      </DialogHeader>
      {result && result.errors.length > 0 && (
        <ErrorList
          title={
            result.skipped > result.errors.length
              ? `Skipped rows (first ${result.errors.length})`
              : "Skipped rows"
          }
          errors={result.errors}
        />
      )}
      <DialogFooter>
        <Button className={CONTROL_HEIGHT} onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </>
  )
}

function ErrorList({ title, errors }: { title: string; errors: RowError[] }) {
  const shown = errors.slice(0, 100)
  return (
    <div>
      <h3 className="mb-1.5 text-sm font-medium">{title}</h3>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-xl border text-sm" tabIndex={0}>
        {shown.map((error, index) => (
          <li key={index} className="flex gap-3 px-3 py-2">
            <span className="w-16 shrink-0 text-muted-foreground">Row {error.line}</span>
            <span className="min-w-0 break-words">{error.message}</span>
          </li>
        ))}
        {errors.length > shown.length && (
          <li className="px-3 py-2 text-muted-foreground">
            and {(errors.length - shown.length).toLocaleString("en-US")} more
          </li>
        )}
      </ul>
    </div>
  )
}
