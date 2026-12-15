import Link from "next/link"
import type { ReactNode } from "react"
import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { listMemberOptions } from "@/features/shared/options"
import { aiConfigured } from "@/lib/ai"
import { requirePermission } from "@/lib/context"
import { can } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { DuplicatesTab } from "./duplicates-tab"
import { IndustriesTab } from "./industries-tab"
import { TagsTab } from "./tags-tab"
import {
  DATA_QUALITY_TAB_LABELS,
  DATA_QUALITY_TABS,
  parseDataQualityTab,
  type DataQualityTab,
} from "./view-logic"

export type DataQualitySearchParams = Promise<Record<string, string | string[] | undefined>>

/** The Data quality page body. Reads the session and URL, so render it inside Suspense. */
export async function DataQualityView({ searchParams }: { searchParams: DataQualitySearchParams }) {
  const [params, ctx] = await Promise.all([searchParams, requirePermission("records.cleanup")])
  const tab = parseDataQualityTab(params.tab)

  // Why the AI tabs are off, so the note never promises a toggle that cannot help.
  const aiOffReason = aiConfigured() ? "tenant-off" : "no-key"

  let panel: ReactNode
  if (tab === "duplicates") {
    // Owner names for the merge dialog; only members who can merge open it.
    const members = can(ctx.role, "records.merge") && ctx.scope === "all" ? await listMemberOptions(ctx) : []
    panel = <DuplicatesTab members={members.map(({ id, name }) => ({ id, name }))} />
  } else if (tab === "tags") {
    panel = <TagsTab aiOffReason={aiOffReason} />
  } else {
    panel = <IndustriesTab aiOffReason={aiOffReason} />
  }

  return (
    <>
      <PageHeader
        title="Data quality"
        description="Find duplicate contacts and fill in missing tags and industries."
      />
      <DataQualityTabs active={tab} />
      <section aria-label={DATA_QUALITY_TAB_LABELS[tab]}>{panel}</section>
    </>
  )
}

/** Tabs as plain links, so the tab lives in the URL (`?tab=`). */
function DataQualityTabs({ active }: { active: DataQualityTab }) {
  return (
    <nav aria-label="Data quality sections" className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-2">
        {DATA_QUALITY_TABS.map((tab) => {
          const selected = tab === active
          return (
            <li key={tab}>
              <Link
                href={tab === "duplicates" ? "/data-quality" : `/data-quality?tab=${tab}`}
                aria-current={selected ? "page" : undefined}
                className={cn(
                  "inline-flex h-11 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {DATA_QUALITY_TAB_LABELS[tab]}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export function DataQualitySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading data quality">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="mb-4 flex gap-2">
        <Skeleton className="h-11 w-28 rounded-full md:h-9" />
        <Skeleton className="h-11 w-40 rounded-full md:h-9" />
        <Skeleton className="h-11 w-52 rounded-full md:h-9" />
      </div>
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  )
}
