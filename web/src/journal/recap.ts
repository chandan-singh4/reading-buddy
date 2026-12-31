/**
 * The Recap: a few lines on one week, month or year of the journal.
 *
 * Asked for with a button and never on its own — a model call the reader did
 * not ask for is the thing the journal avoids. Kept on this device once
 * written, so opening the same week again costs nothing. Not synced and not
 * in Dexie: it is a convenience made from entries that are kept, and it can
 * always be written again.
 */

import type { StoredEntry } from '../storage/index.ts'
import { excerptOf, localDay, type Period } from './filters.ts'
import { askJournal } from './relay.ts'

/** The server lets 30,000 characters through; this leaves room to spare. */
const MATERIAL_LIMIT = 28_000

export interface Recap {
  text: string
  model: string
  /** ISO 8601 — when it was written. */
  at: string
  /** Which entries, in which state, it was written from. See `signature`. */
  from: string
}

/**
 * The entries as one labelled text, oldest first so the model reads the
 * period in the order it was lived. Every entry gets an equal share of the
 * room, so one long evening cannot crowd out a quiet week.
 */
export function material(entries: StoredEntry[]): string {
  const ordered = [...entries].sort((a, b) => a.at.localeCompare(b.at))
  const share = Math.max(400, Math.floor(MATERIAL_LIMIT / Math.max(1, ordered.length)) - 60)
  return ordered
    .map((entry) => {
      const words = excerptOf(entry).trim()
      const cut = words.length > share ? `${words.slice(0, share).trimEnd()}…` : words
      const title = entry.title ? ` — ${entry.title}` : ''
      return `ENTRY OF ${localDay(entry.at)}${title}:\n${cut}`
    })
    .join('\n\n')
    .slice(0, MATERIAL_LIMIT)
}

/**
 * A short fingerprint of what the recap was written from. A new entry, a
 * removed one or corrected words change it, and the card can then say the
 * recap is older than the entries under it.
 */
export function signature(entries: StoredEntry[]): string {
  let hash = 0
  for (const entry of [...entries].sort((a, b) => a.id.localeCompare(b.id))) {
    const part = `${entry.id}:${entry.editedAt ?? ''}:${entry.shaped?.at ?? ''}:${entry.raw.length}|`
    for (let i = 0; i < part.length; i++) hash = (hash * 31 + part.charCodeAt(i)) | 0
  }
  return `${entries.length}.${(hash >>> 0).toString(36)}`
}

function key(period: Period): string {
  return `rb.journal.recap.${period.kind}.${localDay(period.start)}`
}

export function readRecap(period: Period): Recap | undefined {
  try {
    const stored = localStorage.getItem(key(period))
    if (!stored) return undefined
    const recap = JSON.parse(stored) as Partial<Recap>
    return typeof recap.text === 'string' && typeof recap.from === 'string' ? (recap as Recap) : undefined
  } catch {
    return undefined
  }
}

function saveRecap(period: Period, recap: Recap): void {
  try {
    localStorage.setItem(key(period), JSON.stringify(recap))
  } catch {
    // Storage full or off: the recap still shows for this visit.
  }
}

export async function askRecap(period: Period, entries: StoredEntry[]): Promise<Recap> {
  const answer = await askJournal('recap', material(entries), `Write the recap of this ${period.kind}.`)
  const recap: Recap = {
    text: answer.text,
    model: answer.model,
    at: new Date().toISOString(),
    from: signature(entries),
  }
  saveRecap(period, recap)
  return recap
}
