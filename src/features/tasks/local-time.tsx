"use client"

import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

function format(iso: string, timeZone?: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date)
}

/**
 * A timestamp in the viewer's time zone. The server does not know that zone,
 * so the first render (server and hydration) is in UTC and labelled as such;
 * it switches to local time once hydrated. That keeps hydration consistent.
 */
export function LocalDateTime({ iso, className }: { iso: string; className?: string }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
  return (
    <time dateTime={iso} className={className}>
      {hydrated ? format(iso) : `${format(iso, "UTC")} UTC`}
    </time>
  )
}
