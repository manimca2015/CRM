export type DuplicateReason = "email" | "phone" | "name"

/** Two contacts that look like the same person; `a < b`. */
export type DuplicatePair = { a: string; b: string; reason: DuplicateReason }

export type DupContact = {
  id: string
  name: string
  email: string | null
  phone: string | null
  companyName: string | null
  createdAt: string
}

export const DUPLICATE_LIMITS = {
  /** Pairs shown per scan. */
  pairs: 100,
  /** Candidate rows read per signal before collapsing. */
  perSignal: 300,
  /** Emails or phone keys shared by more contacts than this are skipped (placeholders, info@). */
  maxGroup: 25,
  /** Companies with more contacts than this are skipped by the name signal. */
  maxCompanyForName: 500,
} as const

/** What the scan left out to stay fast. */
export type DuplicateSkips = { sharedValues: number; largeCompanies: number }

const STRENGTH: Record<DuplicateReason, number> = { email: 0, phone: 1, name: 2 }

/**
 * Orders two contact ids the way `duplicate_dismissals` stores them. Ids are
 * lowercase canonical uuids, whose string order matches Postgres uuid order.
 */
export function orderPair(x: string, y: string): [string, string] {
  return x < y ? [x, y] : [y, x]
}

export function pairKey(x: string, y: string): string {
  const [a, b] = orderPair(x, y)
  return `${a}|${b}`
}

/**
 * One row per pair with its strongest reason, dismissed pairs removed, ordered
 * by reason (input order kept within a reason), at most `limit` rows.
 */
export function collapsePairs(
  rows: DuplicatePair[],
  dismissed: Set<string>,
  limit: number = DUPLICATE_LIMITS.pairs,
): DuplicatePair[] {
  const best = new Map<string, { pair: DuplicatePair; index: number }>()
  rows.forEach((row, index) => {
    const [a, b] = orderPair(row.a, row.b)
    const key = `${a}|${b}`
    if (dismissed.has(key)) return
    const current = best.get(key)
    if (!current || STRENGTH[row.reason] < STRENGTH[current.pair.reason]) {
      best.set(key, { pair: { a, b, reason: row.reason }, index })
    }
  })
  return [...best.values()]
    .sort((x, y) => STRENGTH[x.pair.reason] - STRENGTH[y.pair.reason] || x.index - y.index)
    .slice(0, limit)
    .map((entry) => entry.pair)
}
