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

/**
 * What the tag picker offers for the typed text, in display order. cmdk
 * highlights the first item, so that is what Enter picks: "Create" when no tag
 * has exactly this name, otherwise the exact match.
 */
export function tagPickerChoices(
  allTags: Tag[],
  onContact: ReadonlySet<string>,
  query: string,
  max = 50
): { create: string | null; options: Tag[] } {
  const name = normalizeTagName(query)
  const needle = name.toLowerCase()
  const exact = findTagByName(allTags, name)
  const options = allTags
    .filter((tag) => !onContact.has(tag.id) && tag.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.id === exact?.id) - Number(a.id === exact?.id))
    .slice(0, max)
  return { create: name && !exact ? name : null, options }
}
