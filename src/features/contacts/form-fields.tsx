"use client"

import { ChevronDown } from "lucide-react"
import { useLayoutEffect, type ComponentProps, type ReactNode } from "react"
import type { CustomFieldDef } from "@/db/schema"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { customInputValue } from "./custom-fields"

// Form building blocks shared by the contact, company and import dialogs.

/** 44px controls on touch screens, compact from `md` up. */
export const CONTROL_HEIGHT = "h-11 md:h-9"

/**
 * Closes a dialog/menu when its page is hidden. With Cache Components a page
 * you navigate away from is kept mounted (hidden), so without this a dialog
 * left open would still be open when you come back.
 */
export function useCloseOnHide(close: () => void) {
  useLayoutEffect(() => close, []) // eslint-disable-line react-hooks/exhaustive-deps
}

export function Field({
  id,
  label,
  error,
  hint,
  className,
  children,
}: {
  id: string
  label: string
  error?: string
  hint?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** Props that tie an input to its `Field` error message. */
export function errorProps(id: string, error?: string) {
  return error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {}
}

/** A native select styled like `Input`: best picker on phones, no portal inside dialogs. */
export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select
        className={cn(
          "w-full min-w-0 appearance-none rounded-lg border border-input bg-transparent py-1 pr-8 pl-2.5 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 [&>option]:bg-popover [&>option]:text-popover-foreground",
          CONTROL_HEIGHT,
          className
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

const customName = (key: string) => `cf:${key}`

/** Inputs for the tenant's custom fields; read them back with `readCustomFields`. */
export function CustomFieldInputs({
  defs,
  values,
  errors,
  idPrefix,
  disabled,
}: {
  defs: CustomFieldDef[]
  values?: Record<string, unknown>
  /** Action `fieldErrors`; custom fields are keyed `customFields.<key>`. */
  errors: Record<string, string[]>
  idPrefix: string
  disabled?: boolean
}) {
  if (defs.length === 0) return null
  return (
    <>
      {defs.map((def) => {
        const id = `${idPrefix}-cf-${def.key}`
        const error = errors[`customFields.${def.key}`]?.[0]
        const defaultValue = customInputValue(values?.[def.key])
        return (
          <Field key={def.key} id={id} label={def.label} error={error}>
            {def.type === "select" ? (
              <NativeSelect
                id={id}
                name={customName(def.key)}
                defaultValue={defaultValue}
                disabled={disabled}
                {...errorProps(id, error)}
              >
                <option value="">None</option>
                {/* Keep a stored value that is no longer one of the options visible. */}
                {defaultValue && !(def.options ?? []).includes(defaultValue) && (
                  <option value={defaultValue}>{defaultValue}</option>
                )}
                {(def.options ?? []).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <Input
                id={id}
                name={customName(def.key)}
                type={def.type === "date" ? "date" : "text"}
                inputMode={def.type === "number" ? "decimal" : undefined}
                defaultValue={defaultValue}
                disabled={disabled}
                className={CONTROL_HEIGHT}
                {...errorProps(id, error)}
              />
            )}
          </Field>
        )
      })}
    </>
  )
}

export function readCustomFields(form: FormData, defs: CustomFieldDef[]) {
  const values: Record<string, string> = {}
  for (const def of defs) {
    const value = form.get(customName(def.key))
    values[def.key] = typeof value === "string" ? value : ""
  }
  return values
}

export const formText = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === "string" ? value : ""
}
