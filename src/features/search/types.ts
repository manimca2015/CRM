// The JSON contract of GET /api/search, shared by the route and the palette.

export type SearchHit = {
  id: string
  title: string
  subtitle: string | null
  /** User-facing path of the record. */
  href: string
}

export type SearchResults = {
  contacts: SearchHit[]
  companies: SearchHit[]
  deals: SearchHit[]
}

export const EMPTY_RESULTS: SearchResults = { contacts: [], companies: [], deals: [] }

export const SEARCH_GROUP_LIMIT = 5
