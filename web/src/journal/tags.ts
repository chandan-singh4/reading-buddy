/**
 * Tags a model proposes for one entry (WP-64).
 *
 * The answer is a JSON array, and it is read forgivingly: free models wrap
 * JSON in fences, add a sentence before it, or ignore the format and write a
 * comma list. Any of those still gives tags. What cannot be read gives none,
 * and a missing proposal costs the reader nothing.
 */

import { askJournal } from './relay.ts'

/** Longer than this is a sentence, not a tag. */
const TAG_LIMIT = 32
const MOST = 3

export async function askTags(raw: string, known: readonly string[]): Promise<string[]> {
  const list = known.length > 0 ? known.map((tag) => `- ${tag}`).join('\n') : '(none yet)'
  const answer = await askJournal('tags', raw, `The tags I already use:\n${list}\n\nPropose tags for this entry.`)
  return readTags(answer.text, known)
}

/**
 * The tags in a model's answer, at most three, each at most 32 characters.
 * A tag that matches one the reader uses, in any case, takes the reader's
 * spelling: "family" from the model is their "Family".
 */
export function readTags(text: string, known: readonly string[] = []): string[] {
  let found: unknown[] = []
  const array = /\[[\s\S]*?\]/u.exec(text)?.[0]
  if (array) {
    try {
      const parsed: unknown = JSON.parse(array)
      if (Array.isArray(parsed)) found = parsed
    } catch {
      // Fall through to the comma list below.
    }
  }
  if (found.length === 0) found = text.replace(/```\w*/gu, '').split(/[,\n]/u)

  const spelling = new Map(known.map((tag) => [tag.toLowerCase(), tag]))
  const tags: string[] = []
  for (const item of found) {
    if (typeof item !== 'string') continue
    const tag = item.replace(/^[\s\-*"'#]+|[\s"'.]+$/gu, '').replace(/\s+/gu, ' ')
    if (!tag || tag.length > TAG_LIMIT) continue
    const kept = spelling.get(tag.toLowerCase()) ?? tag
    if (!tags.some((t) => t.toLowerCase() === kept.toLowerCase())) tags.push(kept)
    if (tags.length === MOST) break
  }
  return tags
}
