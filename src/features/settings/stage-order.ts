// Pure pipeline-stage rules shared by the editor UI and the server actions.

export type StageKind = "open" | "won" | "lost"
export const STAGE_KINDS: StageKind[] = ["open", "won", "lost"]

export const STAGE_KIND_LABELS: Record<StageKind, string> = {
  open: "Open",
  won: "Won",
  lost: "Lost",
}

/**
 * New id order after moving `id` one place. Unchanged at the edges; null when
 * the stage is not in the list.
 */
export function moveStage(ids: readonly string[], id: string, direction: "up" | "down") {
  const from = ids.indexOf(id)
  if (from === -1) return null
  const to = direction === "up" ? from - 1 : from + 1
  if (to < 0 || to >= ids.length) return [...ids]
  const next = [...ids]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

/**
 * Whether changing stage `id` to `nextKind` (null = deleting it) would leave
 * the pipeline with no open stage for new deals to start in.
 */
export function removesLastOpenStage(
  stages: ReadonlyArray<{ id: string; kind: StageKind }>,
  id: string,
  nextKind: StageKind | null
) {
  const target = stages.find((stage) => stage.id === id)
  if (!target || target.kind !== "open" || nextKind === "open") return false
  return !stages.some((stage) => stage.id !== id && stage.kind === "open")
}
