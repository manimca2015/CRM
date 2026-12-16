"use client"

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { SquareKanban } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { EmptyState } from "@/components/empty-state"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useWorkspace } from "@/components/workspace-provider"
import type { StageOption } from "@/features/shared/options"
import { formatCurrency } from "@/lib/format"
import { cn } from "@/lib/utils"
import { moveDeal } from "./actions"
import { DealCardOverlay, SortableDealCard } from "./deal-card"
import { DealDialog, DeleteDealDialog, NewDealButton, type DealFormOptions } from "./deal-dialog"
import type { DealRecord } from "./queries"
import { applyMove, type Columns } from "./reorder"

const STAGE_PREFIX = "stage:"
const ALL_OWNERS = "all"

const isStageId = (id: UniqueIdentifier) => String(id).startsWith(STAGE_PREFIX)

/** A move back to the column a card just left, sooner than this, is layout feedback, not intent. */
const REVERSE_HOP_MS = 150

function buildColumns(stages: StageOption[], deals: DealRecord[]): Columns {
  const columns: Columns = {}
  for (const stage of stages) columns[stage.id] = []
  // `deals` arrives in board order.
  for (const deal of deals) (columns[deal.stageId] ??= []).push(deal.id)
  return columns
}

/** The stage a droppable id (a column or a card) belongs to. */
function findStage(columns: Columns, id: UniqueIdentifier) {
  const key = String(id)
  if (isStageId(key)) return key.slice(STAGE_PREFIX.length)
  return Object.keys(columns).find((stageId) => columns[stageId].includes(key))
}

/** "$12,000", or one figure per currency when a column mixes them. */
function totalLabel(deals: DealRecord[]) {
  if (deals.length === 0) return "—"
  const cents = new Map<string, number>()
  for (const deal of deals) {
    cents.set(deal.currency, (cents.get(deal.currency) ?? 0) + Math.round(Number(deal.value) * 100))
  }
  return [...cents].map(([currency, total]) => formatCurrency(total / 100, currency)).join(" + ")
}

function Column({
  stage,
  deals,
  children,
}: {
  stage: StageOption
  deals: DealRecord[]
  children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${STAGE_PREFIX}${stage.id}` })
  const headingId = useId()
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "flex w-[85vw] max-w-80 shrink-0 snap-start flex-col rounded-xl border-t-2 bg-muted/60 transition-colors md:w-72 lg:w-auto lg:min-w-36 lg:flex-1 lg:basis-0",
        isOver && "bg-muted"
      )}
      style={{ borderTopColor: stage.color }}
    >
      <header className="px-3 pt-3 pb-2">
        <div className="flex items-center gap-2">
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: stage.color }}
            aria-hidden
          />
          <h2 id={headingId} className="min-w-0 flex-1 truncate text-sm font-medium">
            {stage.name}
          </h2>
          <span className="rounded-full bg-background px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
            {deals.length}
            <span className="sr-only"> {deals.length === 1 ? "deal" : "deals"}</span>
          </span>
        </div>
        <p className="mt-1 truncate pl-4 text-xs tabular-nums text-muted-foreground">
          <span className="sr-only">Total value </span>
          {totalLabel(deals)}
        </p>
      </header>
      <ul className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
        {children}
        {deals.length === 0 && (
          <li className="flex flex-1 list-none items-center justify-center rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
            No deals in this stage
          </li>
        )}
      </ul>
    </section>
  )
}

export function DealsBoard({
  deals,
  options,
}: {
  /** Every deal the member can see, in board order. */
  deals: DealRecord[]
  options: DealFormOptions
}) {
  const { stages, members } = options
  const { can } = useWorkspace()
  const router = useRouter()

  // `columns` is the board as the member sees it: the server's order plus any
  // moves that have not been confirmed yet. Fresh server data replaces it,
  // except while a move is in flight (that snapshot may predate the move; a
  // refresh follows once the last move settles) or a card is being dragged.
  const [columns, setColumns] = useState(() => buildColumns(stages, deals))
  const [syncedDeals, setSyncedDeals] = useState(deals)
  const [pendingMoves, setPendingMoves] = useState(0)
  const pendingRef = useRef(0)
  const [drag, setDrag] = useState<{ id: string; columns: Columns } | null>(null)
  const [ownerFilter, setOwnerFilter] = useState(ALL_OWNERS)
  // The deal stays set while the dialog animates out; `editOpen` is what closes it.
  const [editing, setEditing] = useState<DealRecord | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [deleting, setDeleting] = useState<DealRecord | null>(null)

  if (deals !== syncedDeals && !drag) {
    setSyncedDeals(deals)
    if (pendingMoves === 0) setColumns(buildColumns(stages, deals))
  }

  // Next keeps this page mounted but hidden after navigating away; do not
  // come back to an open dialog.
  useLayoutEffect(
    () => () => {
      setEditOpen(false)
      setDeleting(null)
    },
    []
  )

  const dealsById = useMemo(() => new Map(deals.map((deal) => [deal.id, deal])), [deals])
  const stageNames = useMemo(() => new Map(stages.map((s) => [s.id, s.name])), [stages])
  const view = drag?.columns ?? columns
  const isVisible = useCallback(
    (id: string) => {
      const deal = dealsById.get(id)
      return Boolean(deal) && (ownerFilter === ALL_OWNERS || deal!.ownerId === ownerFilter)
    },
    [dealsById, ownerFilter]
  )

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Press and hold to pick a card up, so a swipe still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // Collision detection for several sortable lists: prefer what is under the
  // pointer, and inside a column resolve to the nearest card.
  const lastOverId = useRef<UniqueIdentifier | null>(null)
  const movedColumn = useRef(false)
  // The detector reads the board through refs so its identity never changes.
  // A new function on every render makes dnd-kit recompute collisions on every
  // render, which can feed back into onDragOver and loop.
  const viewRef = useRef(view)
  const isVisibleRef = useRef(isVisible)
  useLayoutEffect(() => {
    viewRef.current = view
    isVisibleRef.current = isVisible
  })
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const view = viewRef.current
      const isVisible = isVisibleRef.current
      const underPointer = pointerWithin(args)
      const hits = underPointer.length > 0 ? underPointer : rectIntersection(args)
      let overId = getFirstCollision(hits, "id")
      if (overId != null) {
        if (isStageId(overId)) {
          const cards = (view[String(overId).slice(STAGE_PREFIX.length)] ?? []).filter(isVisible)
          if (cards.length > 0) {
            const nearest = closestCenter({
              ...args,
              droppableContainers: args.droppableContainers.filter((container) =>
                cards.includes(String(container.id))
              ),
            })[0]?.id
            if (nearest != null) overId = nearest
          }
        }
        lastOverId.current = overId
        return [{ id: overId }]
      }
      // The card just changed column and the layout has not settled: keep it where it is.
      if (movedColumn.current) lastOverId.current = args.active.id
      return lastOverId.current != null ? [{ id: lastOverId.current }] : []
    },
    []
  )
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      movedColumn.current = false
    })
    return () => cancelAnimationFrame(frame)
  }, [drag])

  function commitMove(dealId: string, toStageId: string, toIndex: number) {
    const before = columns
    const after = applyMove(columns, dealId, toStageId, toIndex)
    setColumns(after)
    pendingRef.current++
    setPendingMoves((n) => n + 1)

    const snapBack = (message: string) => {
      toast.error(message)
      // Only if nothing else has moved since; otherwise the refresh below sorts it out.
      setColumns((current) => (current === after ? before : current))
    }

    moveDeal({ dealId, toStageId, toIndex })
      .then((result) => {
        if (!result.ok) snapBack(result.error)
      })
      .catch(() => snapBack("The move wasn't saved. Check your connection and try again."))
      .finally(() => {
        pendingRef.current--
        setPendingMoves((n) => n - 1)
        if (pendingRef.current === 0) router.refresh()
      })
  }

  // The drag in progress, readable synchronously. dnd-kit can call these
  // handlers several times before React re-renders, so they must not decide
  // from the `drag` captured by an older render.
  const dragRef = useRef<{ id: string; columns: Columns } | null>(null)
  const lastHop = useRef<{ from: string; to: string; at: number } | null>(null)

  function updateDrag(next: { id: string; columns: Columns } | null) {
    dragRef.current = next
    setDrag(next)
  }

  function onDragStart({ active }: DragStartEvent) {
    lastOverId.current = null
    lastHop.current = null
    updateDrag({ id: String(active.id), columns })
  }

  function onDragOver({ active, over }: DragOverEvent) {
    const current = dragRef.current
    if (!current || !over) return
    const activeId = String(active.id)
    const from = findStage(current.columns, activeId)
    const to = findStage(current.columns, over.id)
    if (!from || !to || from === to) return

    // Moving a card changes the layout, which can change what is "under" it,
    // which would move it straight back: a ping-pong that never settles and
    // ends in React's "Maximum update depth exceeded". A person cannot reverse
    // a move this quickly, so an immediate reversal is that feedback: drop it.
    // An event handler, not render: reading the clock here is fine.
    // eslint-disable-next-line react-hooks/purity
    const now = performance.now()
    const hop = lastHop.current
    if (hop && hop.from === to && hop.to === from && now - hop.at < REVERSE_HOP_MS) return

    // Entering another column: put the card where the pointer is.
    const target = current.columns[to] ?? []
    let index = target.length
    if (!isStageId(over.id)) {
      const overIndex = target.indexOf(String(over.id))
      const translated = active.rect.current.translated
      const below = translated ? translated.top > over.rect.top + over.rect.height / 2 : false
      index = overIndex < 0 ? target.length : overIndex + (below ? 1 : 0)
    }
    movedColumn.current = true
    lastHop.current = { from, to, at: now }
    updateDrag({ id: activeId, columns: applyMove(current.columns, activeId, to, index) })
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    const current = dragRef.current
    updateDrag(null)
    if (!current || !over) return

    const activeId = String(active.id)
    let next = current.columns
    const stageId = findStage(next, activeId)
    if (!stageId) return
    if (!isStageId(over.id) && over.id !== active.id && findStage(next, over.id) === stageId) {
      const ids = next[stageId]
      next = {
        ...next,
        [stageId]: arrayMove(ids, ids.indexOf(activeId), ids.indexOf(String(over.id))),
      }
    }

    const index = next[stageId].indexOf(activeId)
    const unchanged = findStage(columns, activeId) === stageId && columns[stageId].indexOf(activeId) === index
    if (!unchanged) commitMove(activeId, stageId, index)
  }

  const title = (id: UniqueIdentifier) => dealsById.get(String(id))?.title ?? "Deal"
  const place = (id: UniqueIdentifier) => {
    const stageId = findStage(view, id)
    const name = (stageId && stageNames.get(stageId)) || "the board"
    if (isStageId(id) || !stageId) return name
    const cards = view[stageId].filter(isVisible)
    return `${name}, position ${cards.indexOf(String(id)) + 1} of ${cards.length}`
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${title(active.id)} in ${place(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${title(active.id)} is over ${place(over.id)}.` : `${title(active.id)} is not over a stage.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `${title(active.id)} was dropped in ${place(over.id)}.`
        : `${title(active.id)} was returned to where it started.`,
    onDragCancel: ({ active }) => `Moving cancelled. ${title(active.id)} was returned to where it started.`,
  }

  if (stages.length === 0) {
    return (
      <EmptyState
        icon={SquareKanban}
        title="No pipeline stages yet"
        description={
          can("settings.manage")
            ? "Add stages under Settings → Pipeline, then come back to track deals here."
            : "Ask a workspace admin to set up the pipeline stages."
        }
      />
    )
  }

  if (deals.length === 0) {
    return (
      <EmptyState
        icon={SquareKanban}
        title="No deals yet"
        description="Create your first deal, then drag it from stage to stage as it progresses."
        action={<NewDealButton options={options} label="Create a deal" />}
      />
    )
  }

  const activeDeal = drag ? dealsById.get(drag.id) : undefined
  const ownerItems = [
    { value: ALL_OWNERS, label: "All owners" },
    ...members.map((member) => ({ value: member.id, label: member.name })),
  ]
  const showOwnerFilter = can("records.viewAll") && members.length > 1

  return (
    <>
      {showOwnerFilter && (
        <div className="mb-4 flex items-center gap-2">
          <label htmlFor="deals-owner-filter" className="text-sm text-muted-foreground">
            Owner
          </label>
          <Select
            items={ownerItems}
            value={ownerFilter}
            onValueChange={(next) => setOwnerFilter(String(next ?? ALL_OWNERS))}
          >
            <SelectTrigger id="deals-owner-filter" className="h-11 w-52 md:h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ownerItems.map((item) => (
                <SelectItem key={item.value} value={item.value} className="min-h-11 md:min-h-0">
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <DndContext
        id="deals-board"
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => updateDrag(null)}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "To pick up a deal, press space or enter. Use the arrow keys to move it within a stage or to another stage. Press space or enter again to drop it, or escape to cancel. You can also use the card's actions menu to move it to a stage.",
          },
        }}
      >
        <div
          role="group"
          aria-label="Deals by pipeline stage"
          aria-busy={pendingMoves > 0}
          className={cn(
            "-mx-4 flex items-stretch gap-3 overflow-x-auto px-4 pb-4 scroll-px-4 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8",
            // Snap points fight auto-scroll while a card is being dragged.
            drag ? "snap-none" : "snap-x snap-mandatory md:snap-none"
          )}
        >
          {stages.map((stage) => {
            const ids = (view[stage.id] ?? []).filter(isVisible)
            const columnDeals = ids.map((id) => dealsById.get(id)!)
            return (
              <Column key={stage.id} stage={stage} deals={columnDeals}>
                <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                  {columnDeals.map((deal) => (
                    <SortableDealCard
                      key={deal.id}
                      deal={deal}
                      stageId={stage.id}
                      stages={stages}
                      canDelete={can("records.delete")}
                      onMoveToStage={(toStageId) =>
                        commitMove(deal.id, toStageId, (columns[toStageId] ?? []).length)
                      }
                      onEdit={() => {
                        setEditing(deal)
                        setEditOpen(true)
                      }}
                      onDelete={() => setDeleting(deal)}
                    />
                  ))}
                </SortableContext>
              </Column>
            )
          })}
        </div>
        <DragOverlay>{activeDeal ? <DealCardOverlay deal={activeDeal} /> : null}</DragOverlay>
      </DndContext>

      <DealDialog
        open={editOpen && editing !== null}
        onOpenChange={setEditOpen}
        deal={editing ?? undefined}
        options={options}
      />
      <DeleteDealDialog
        deal={deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
      />
    </>
  )
}
