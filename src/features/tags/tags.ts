export const TAG_LIMITS = { nameMax: 40, perTenant: 300, perContact: 20 }

export type Tag = { id: string; name: string }

/** Trim and collapse inner whitespace. */
export function normalizeTagName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

export function tagNameError(raw: string): string | null {
  const name = normalizeTagName(raw)
  if (!name) return "Enter a tag name."
  if (name.length > TAG_LIMITS.nameMax) return `Use ${TAG_LIMITS.nameMax} characters or fewer.`
  return null
}

export function findTagByName<T extends { name: string }>(tags: T[], raw: string): T | undefined {
  const key = normalizeTagName(raw).toLowerCase()
  return tags.find((tag) => normalizeTagName(tag.name).toLowerCase() === key)
}
