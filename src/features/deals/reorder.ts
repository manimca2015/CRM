// Pure ordering logic for the deals board. Shared by the client (optimistic
// moves) and the `moveDeal` action (the authoritative write), so both agree on
// what "move card X to index N of stage S" means: N is the card's index in the
// target column *after* the move, counted among the cards the member can see.

export type Columns = Record<string, string[]>
export type Positioned = { id: string; position: number }

/** Clamps to 0..max. Anything that is not a finite number means "the end". */
export function clampIndex(index: number, max: number) {
  if (!Number.isFinite(index)) return max
  return Math.min(Math.max(Math.trunc(index), 0), max)
}

/** Returns new columns with `dealId` at `toIndex` of `toStageId`. Never mutates. */
export function applyMove(
  columns: Columns,
  dealId: string,
  toStageId: string,
  toIndex: number
): Columns {
  const next: Columns = {}
  for (const [stageId, ids] of Object.entries(columns)) {
    next[stageId] = ids.includes(dealId) ? ids.filter((id) => id !== dealId) : ids
  }
  const target = [...(next[toStageId] ?? [])]
  target.splice(clampIndex(toIndex, target.length), 0, dealId)
  next[toStageId] = target
  return next
}

/**
 * Positions for `order`, returning only the rows whose position changes.
 *
 * dense: the caller sees the whole column, so number it 0..n-1.
 * sparse: the caller sees only some of the column's cards (a rep with "own"
 * visibility). The cards trade the slots they already hold, so cards the
 * caller cannot see keep their relative place; a card new to the column gets
 * a slot after the last one.
 */
export function positionUpdates(
  order: string[],
  current: ReadonlyMap<string, number>,
  dense: boolean
): Positioned[] {
  const held = dense
    ? []
    : order
        .filter((id) => current.has(id))
        .map((id) => current.get(id)!)
        .sort((a, b) => a - b)

  const updates: Positioned[] = []
  let previous = -1
  order.forEach((id, i) => {
    const position = dense ? i : Math.max(held[i] ?? 0, previous + 1)
    previous = position
    if (current.get(id) !== position) updates.push({ id, position })
  })
  return updates
}

/**
 * Plans the writes for one move. `source` and `target` are the visible rows of
 * the deal's current and destination stage, each sorted in display order
 * (for a move within a stage they are the same rows; `target` is used).
 */
export function planMove(input: {
  dealId: string
  fromStageId: string
  toStageId: string
  toIndex: number
  source: Positioned[]
  target: Positioned[]
  dense: boolean
}): { index: number; dealPosition: number; others: Positioned[] } {
  const { dealId, dense } = input
  const sameStage = input.fromStageId === input.toStageId

  const targetRows = sameStage
    ? input.target
    : input.target.filter((row) => row.id !== dealId)
  const targetOrder = applyMove(
    { target: targetRows.map((row) => row.id) },
    dealId,
    "target",
    input.toIndex
  ).target
  const updates = positionUpdates(
    targetOrder,
    new Map(targetRows.map((row) => [row.id, row.position])),
    dense
  )

  // Leaving a column never changes the order of what stays behind; only a
  // full view renumbers it to close the gap.
  if (!sameStage && dense) {
    const sourceRows = input.source.filter((row) => row.id !== dealId)
    updates.unshift(
      ...positionUpdates(
        sourceRows.map((row) => row.id),
        new Map(sourceRows.map((row) => [row.id, row.position])),
        true
      )
    )
  }

  const index = targetOrder.indexOf(dealId)
  const moved = updates.find((row) => row.id === dealId)
  const unchanged = targetRows.find((row) => row.id === dealId)
  return {
    index,
    dealPosition: moved?.position ?? unchanged?.position ?? index,
    others: updates.filter((row) => row.id !== dealId),
  }
}
