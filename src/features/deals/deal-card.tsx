"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { ArrowRightLeft, CalendarDays, Ellipsis, ExternalLink, Pencil, Trash2 } from "lucide-react"
import Link from "next/link"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { StageOption } from "@/features/shared/options"
import { formatCurrency, formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { DealRecord } from "./queries"

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase() || "?"
}

// Right padding clears the actions button. On wide screens, where board columns
// are narrower, only the title needs it: the button sits beside the title.
const CARD_CLASS =
  "rounded-lg border bg-card p-3 pr-11 text-card-foreground shadow-xs outline-none md:pr-9 lg:pr-3"

/** Card content. `linked` is off for the drag overlay, which is only a picture of the card. */
export function DealCardBody({ deal, linked = true }: { deal: DealRecord; linked?: boolean }) {
  const subtitle = [deal.companyName, deal.contactName].filter(Boolean).join(" · ")
  return (
    <>
      {linked ? (
        <Link
          href={`/deals/${deal.id}`}
          draggable={false}
          className="line-clamp-2 text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:underline lg:pr-6"
        >
          {deal.title}
        </Link>
      ) : (
        <span className="line-clamp-2 text-sm font-medium lg:pr-6">{deal.title}</span>
      )}
      <p className="mt-1 text-sm font-semibold tabular-nums">
        {formatCurrency(deal.value, deal.currency)}
      </p>
      {subtitle && <p className="mt-1 truncate text-xs text-muted-foreground">{subtitle}</p>}
      <div className="mt-2.5 flex min-h-6 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          {deal.expectedCloseDate && (
            <>
              <CalendarDays className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only">Expected close </span>
              <span className="truncate">{formatDate(deal.expectedCloseDate)}</span>
            </>
          )}
        </span>
        {deal.ownerName ? (
          <Avatar size="sm" title={deal.ownerName}>
            {deal.ownerImage && <AvatarImage src={deal.ownerImage} alt="" />}
            <AvatarFallback>{initials(deal.ownerName)}</AvatarFallback>
            <span className="sr-only">Owner: {deal.ownerName}</span>
          </Avatar>
        ) : (
          <span className="text-xs text-muted-foreground">Unassigned</span>
        )}
      </div>
    </>
  )
}

export function DealCardOverlay({ deal }: { deal: DealRecord }) {
  return (
    <div className={cn(CARD_CLASS, "rotate-1 cursor-grabbing shadow-lg ring-2 ring-ring/40")}>
      <DealCardBody deal={deal} linked={false} />
    </div>
  )
}

export function SortableDealCard({
  deal,
  stageId,
  stages,
  canDelete,
  onMoveToStage,
  onEdit,
  onDelete,
}: {
  deal: DealRecord
  /** The column the card is in right now (may be ahead of `deal.stageId`). */
  stageId: string
  stages: StageOption[]
  canDelete: boolean
  onMoveToStage: (stageId: string) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: deal.id, attributes: { roleDescription: "draggable deal" } })

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative list-none", isDragging && "opacity-40")}
    >
      {/* The whole card is the drag handle. The menu is a sibling, not a child,
          so its clicks and key presses never reach the drag listeners. */}
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`${deal.title}, ${formatCurrency(deal.value, deal.currency)}`}
        className={cn(
          CARD_CLASS,
          "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        )}
      >
        <DealCardBody deal={deal} />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Actions for ${deal.title}`}
          className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:top-1 md:right-1 md:size-8"
        >
          <Ellipsis className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem className="min-h-11 md:min-h-0" render={<Link href={`/deals/${deal.id}`} />}>
            <ExternalLink /> Open deal
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 md:min-h-0" onClick={onEdit}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center gap-1.5">
              <ArrowRightLeft className="size-3.5" aria-hidden /> Move to stage
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={stageId}
              onValueChange={(next) => {
                if (typeof next === "string" && next !== stageId) onMoveToStage(next)
              }}
            >
              {stages.map((stage) => (
                <DropdownMenuRadioItem key={stage.id} value={stage.id} closeOnClick className="min-h-11 md:min-h-0">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: stage.color }}
                    aria-hidden
                  />
                  <span className="truncate">{stage.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" className="min-h-11 md:min-h-0" onClick={onDelete}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
