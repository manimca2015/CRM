"use client"

import { Loader2, Search, X } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { CONTROL_HEIGHT, NativeSelect } from "./form-fields"

export type ToolbarFilter = {
  /** Search-param name, e.g. "owner". */
  name: string
  label: string
  allLabel: string
  options: Array<{ id: string; name: string }>
}

/**
 * Search box and filter pickers for a list page. The URL is the state: every
 * change rewrites the search params (dropping the pagination cursor) and the
 * server re-renders the list.
 */
export function ListToolbar({
  placeholder,
  filters = [],
}: {
  placeholder: string
  filters?: ToolbarFilter[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const urlQuery = searchParams.get("q") ?? ""
  const [query, setQuery] = useState(urlQuery)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Follow the URL when it changes from outside (back/forward, "Clear filters").
  // dirty = the user has typed something the URL does not reflect yet.
  const [dirty, setDirty] = useState(false)
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery)
  if (urlQuery !== seenUrlQuery) {
    setSeenUrlQuery(urlQuery)
    if (!dirty && urlQuery !== query.trim()) setQuery(urlQuery)
  }

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])

  function navigate(changes: Record<string, string>) {
    const next = new URLSearchParams(searchParams)
    next.delete("cursor")
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    const search = next.toString()
    startTransition(() => {
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false })
    })
  }

  function onQueryChange(value: string) {
    setQuery(value)
    setDirty(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setDirty(false)
      navigate({ q: value.trim() })
    }, 300)
  }

  const active = Boolean(urlQuery) || filters.some((filter) => searchParams.get(filter.name))

  return (
    <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center" role="search">
      <div className="relative md:w-72">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={100}
          className={cn(CONTROL_HEIGHT, "pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden")}
        />
        {pending && (
          <Loader2
            aria-label="Loading results"
            className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          />
        )}
      </div>

      {filters.length > 0 && (
        <div className="grid grid-cols-2 gap-2 md:flex">
          {filters.map((filter) => (
            <NativeSelect
              key={filter.name}
              aria-label={filter.label}
              value={searchParams.get(filter.name) ?? ""}
              onChange={(event) => navigate({ [filter.name]: event.target.value })}
              className="md:w-44"
            >
              <option value="">{filter.allLabel}</option>
              {filter.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </NativeSelect>
          ))}
        </div>
      )}

      {active && (
        <Button
          variant="ghost"
          className={cn(CONTROL_HEIGHT, "self-start md:self-auto")}
          onClick={() => {
            if (timer.current) clearTimeout(timer.current)
            setQuery("")
            setDirty(false)
            navigate({ q: "", ...Object.fromEntries(filters.map((filter) => [filter.name, ""])) })
          }}
        >
          <X /> Clear
        </Button>
      )}
    </div>
  )
}
