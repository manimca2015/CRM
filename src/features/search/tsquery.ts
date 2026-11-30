// Turns what a user typed into a safe `to_tsquery('simple', …)` expression with
// prefix matching. Pure, so it is unit tested and shared by anything that
// searches the generated `search` tsvector columns.
//
// Raw input never reaches the query: every lexeme is rebuilt from an allow-list
// of characters and single-quoted, so tsquery operators (& | ! <-> : * parens),
// quotes and backslashes typed by the user cannot change the expression.

export const MAX_QUERY_LENGTH = 100
const MAX_TERMS = 8

const NOT_ALNUM = /[^\p{L}\p{N}]+/u
/** Characters kept when a word is matched whole (emails, domains, phone parts). */
const NOT_LEXEME_CHAR = /[^\p{L}\p{N}@._+-]/gu
const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu

export function normalizeSearchInput(raw: string | null | undefined): string {
  return (raw ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH)
}

const prefix = (lexeme: string) => `'${lexeme}':*`

/**
 * "ava north" → `'ava':* & 'north':*` (every word must match, each as a prefix).
 * A word with inner punctuation such as an email also tries the word as one
 * lexeme, because the `simple` parser stores `a.b@c.d` as a single token.
 * Returns null when the input contains nothing searchable.
 */
export function buildPrefixTsquery(raw: string | null | undefined): string | null {
  const words = normalizeSearchInput(raw).toLowerCase().split(" ")
  const terms: string[] = []

  for (const word of words) {
    if (terms.length >= MAX_TERMS) break
    const parts = word.split(NOT_ALNUM).filter(Boolean)
    if (parts.length === 0) continue

    const whole = word.replace(NOT_LEXEME_CHAR, "").replace(EDGE_PUNCTUATION, "")
    // An apostrophe is dropped from `whole`, so "o'brien" must not become "obrien".
    const wholeIsFaithful = whole.split(NOT_ALNUM).filter(Boolean).join(" ") === parts.join(" ")

    if (parts.length === 1) {
      terms.push(prefix(parts[0]))
    } else if (wholeIsFaithful && word.replace(EDGE_PUNCTUATION, "") === whole) {
      terms.push(`(${prefix(whole)} | (${parts.map(prefix).join(" & ")}))`)
    } else {
      for (const part of parts) {
        if (terms.length < MAX_TERMS) terms.push(prefix(part))
      }
    }
  }

  return terms.length > 0 ? terms.join(" & ") : null
}
