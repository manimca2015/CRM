"use client"

import {
  AlertCircle,
  Building2,
  KanbanSquare,
  Loader2,
  Search,
  UserRound,
  type LucideIcon,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { NAV_ITEMS } from "@/components/shell/nav-items"
import { useWorkspace } from "@/components/workspace-provider"
import { EMPTY_RESULTS, type SearchHit, type SearchResults } from "./types"

type Status = "idle" | "loading" | "done" | "error" | "unauthorized"

const DEBOUNCE_MS = 200

const GROUPS: Array<{ key: keyof SearchResults; heading: string; icon: LucideIcon }> = [
  { key: "contacts", heading: "Contacts", icon: UserRound },
  { key: "companies", heading: "Companies", icon: Building2 },
  { key: "deals", heading: "Deals", icon: KanbanSquare },
]

const subscribe = () => () => {}
const isApple = () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)

const itemClass = "min-h-11 md:min-h-9"

/**
 * Global search and quick navigation. Ctrl+K / Cmd+K opens it from anywhere in
 * the app; the top bar shows a trigger that looks like a search field on
 * desktop and an icon on phones.
 */
export function CommandPalette() {
  const router = useRouter()
  const { can } = useWorkspace()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS)
  const [status, setStatus] = useState<Status>("idle")
  const [attempt, setAttempt] = useState(0)
  const abortRef = useRef<AbortController | null>(null)
  // The server cannot know the platform; show "Ctrl K" until hydrated.
  const apple = useSyncExternalStore(subscribe, isApple, () => false)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault()
        setOpen((current) => !current)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  const trimmed = query.trim()

  // Debounced fetch. A newer keystroke (or closing the palette) aborts the
  // request in flight, so a slow old response can never overwrite a newer one.
  useEffect(() => {
    if (!open || !trimmed) return
    const controller = new AbortController()
    abortRef.current = controller
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
          cache: "no-store",
        })
        if (response.status === 401) {
          setStatus("unauthorized")
          return
        }
        if (!response.ok) throw new Error(`Search failed: ${response.status}`)
        const data = (await response.json()) as SearchResults
        if (controller.signal.aborted) return
        setResults(data)
        setStatus("done")
      } catch {
        if (!controller.signal.aborted) setStatus("error")
      }
    }, DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [open, trimmed, attempt])

  function onQueryChange(value: string) {
    setQuery(value)
    if (value.trim()) {
      setStatus("loading")
    } else {
      setStatus("idle")
      setResults(EMPTY_RESULTS)
    }
  }

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) {
      // Start clean next time.
      abortRef.current?.abort()
      setQuery("")
      setResults(EMPTY_RESULTS)
      setStatus("idle")
    }
  }

  function go(href: string) {
    onOpenChange(false)
    router.push(href)
  }

  const navItems = NAV_ITEMS.filter((item) => !item.permission || can(item.permission))
  const total = GROUPS.reduce((sum, group) => sum + results[group.key].length, 0)
  const searching = trimmed.length > 0
  const shortcut = apple ? "⌘K" : "Ctrl K"

  return (
    <>
      {/* Desktop: looks like a search field. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        className="hidden h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm text-muted-foreground outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:flex dark:bg-input/30"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="flex-1 truncate text-left">Search contacts, companies, deals…</span>
        <kbd className="pointer-events-none rounded border bg-muted px-1.5 font-sans text-[0.7rem] font-medium">
          {shortcut}
        </kbd>
      </button>
      {/* Phones: a 44px icon button, pushed to the right of the bar. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search"
        className="ml-auto flex size-11 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
      >
        <Search className="size-5" aria-hidden />
      </button>

      <CommandDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Search"
        description="Search contacts, companies and deals, or jump to a page."
        className="top-[12%] sm:top-1/4 sm:max-w-lg"
      >
        {/* Results are already filtered and ranked by the server. */}
        <Command shouldFilter={false} label="Search">
          <CommandInput
            value={query}
            onValueChange={onQueryChange}
            placeholder="Search contacts, companies, deals…"
            maxLength={100}
            className="text-base md:text-sm"
          />
          <CommandList className="max-h-[min(60dvh,24rem)]" aria-busy={status === "loading"}>
            {!searching && (
              <CommandGroup heading="Go to">
                {navItems.map((item) => (
                  <CommandItem
                    key={item.href}
                    value={`nav-${item.href}`}
                    onSelect={() => go(item.href)}
                    className={itemClass}
                  >
                    <item.icon className="text-muted-foreground" aria-hidden />
                    {item.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {searching && status === "loading" && total === 0 && (
              <div
                role="status"
                className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"
              >
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Searching…
              </div>
            )}

            {searching && status === "done" && total === 0 && (
              <div role="status" className="px-4 py-8 text-center text-sm">
                <p className="font-medium">No results for &ldquo;{trimmed}&rdquo;</p>
                <p className="mt-1 text-muted-foreground">
                  Try a name, company, email address or deal title.
                </p>
              </div>
            )}

            {searching && (status === "error" || status === "unauthorized") && (
              <div role="alert" className="flex flex-col items-center gap-3 px-4 py-8 text-center text-sm">
                <AlertCircle className="size-5 text-destructive" aria-hidden />
                {status === "unauthorized" ? (
                  <>
                    <p>Your session has expired.</p>
                    <button
                      type="button"
                      onClick={() => go("/login")}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-9"
                    >
                      Sign in again
                    </button>
                  </>
                ) : (
                  <>
                    <p>Search isn&apos;t available right now.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setStatus("loading")
                        setAttempt((n) => n + 1)
                      }}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-9"
                    >
                      Try again
                    </button>
                  </>
                )}
              </div>
            )}

            {searching &&
              status !== "error" &&
              status !== "unauthorized" &&
              GROUPS.map((group) => {
                const hits = results[group.key]
                if (hits.length === 0) return null
                return (
                  <CommandGroup key={group.key} heading={group.heading}>
                    {hits.map((hit) => (
                      <ResultItem key={hit.id} hit={hit} icon={group.icon} onSelect={go} />
                    ))}
                  </CommandGroup>
                )
              })}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}

function ResultItem({
  hit,
  icon: Icon,
  onSelect,
}: {
  hit: SearchHit
  icon: LucideIcon
  onSelect: (href: string) => void
}) {
  return (
    <CommandItem value={hit.href} onSelect={() => onSelect(hit.href)} className={itemClass}>
      <Icon className="text-muted-foreground" aria-hidden />
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{hit.title}</span>
        {hit.subtitle && (
          <span className="truncate text-xs text-muted-foreground">{hit.subtitle}</span>
        )}
      </span>
    </CommandItem>
  )
}
