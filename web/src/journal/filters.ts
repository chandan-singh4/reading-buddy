/**
 * What the journal home can ask of a list of entries: one day, one tag, the
 * ones still waiting on an answer, and a search.
 *
 * Pure, and kept out of the page, so every view (Feed, Index, Calendar,
 * Themes) narrows the list by the same rules and cannot drift.
 */

import type { StoredEntry } from '../storage/index.ts'
import { plainWords } from './plain.ts'
import { questionsIn } from './questions.ts'

/**
 * The local calendar day as `YYYY-MM-DD`. Local, not UTC: a thought spoken at
 * 23:40 belongs to the reader's evening, and in UTC it may already be
 * tomorrow. Zero-padded so it doubles as a URL value and sorts as text.
 */
export function localDay(at: Date | string): string {
  const d = typeof at === 'string' ? new Date(at) : at
  if (Number.isNaN(d.getTime())) return 'unknown'
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** The words a card shows: the readable copy when there is one. */
export function excerptOf(entry: StoredEntry): string {
  return entry.shaped ? plainWords(entry.shaped.text) : entry.raw
}

/**
 * The questions the reading left the reader with, while nothing has answered
 * them. One reply closes them all: the reader chose which to answer, and a
 * card that kept nagging about the rest would be a chore list, not a journal.
 */
export function openQuestions(entry: StoredEntry): string[] {
  if (!entry.counsel || (entry.replies?.length ?? 0) > 0) return []
  return questionsIn(entry.counsel.text)
}

export function needsReply(entry: StoredEntry): boolean {
  return openQuestions(entry).length > 0
}

/** Every word the reader could be looking for when they search. */
function haystack(entry: StoredEntry): string {
  return [
    entry.title ?? '',
    entry.raw,
    entry.shaped?.text ?? '',
    ...entry.tags,
    ...(entry.replies ?? []).map((reply) => reply.raw),
  ]
    .join('\n')
    .toLowerCase()
}

export function matchesQuery(entry: StoredEntry, query: string): boolean {
  const q = query.trim().toLowerCase()
  return q === '' || haystack(entry).includes(q)
}

export interface JournalFilter {
  /** A `localDay`. */
  day?: string
  tag?: string
  needsReply?: boolean
  query?: string
}

export function applyFilter(entries: StoredEntry[], filter: JournalFilter): StoredEntry[] {
  return entries.filter(
    (entry) =>
      (!filter.day || localDay(entry.at) === filter.day) &&
      (!filter.tag || entry.tags.includes(filter.tag)) &&
      (!filter.needsReply || needsReply(entry)) &&
      matchesQuery(entry, filter.query ?? ''),
  )
}

/** Each tag in use and how many entries carry it, most used first. */
export function tagCounts(entries: StoredEntry[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    for (const tag of entry.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

/** The days that hold at least one entry. */
export function daysWithEntries(entries: StoredEntry[]): Set<string> {
  return new Set(entries.map((entry) => localDay(entry.at)))
}

/**
 * The first day of a week, as `Date.getDay()` counts: 0 is Sunday. One number
 * for the calendar and the Index, so a week means the same thing in both.
 */
export const WEEK_STARTS_ON = 0

export type PeriodKind = 'week' | 'month'

/** A stretch of local days: `start` is in it, `end` is the first day after. */
export interface Period {
  kind: PeriodKind
  start: Date
  end: Date
}

/** The week or month that holds `at`. */
export function periodOf(kind: PeriodKind, at: Date): Period {
  if (kind === 'month') {
    return {
      kind,
      start: new Date(at.getFullYear(), at.getMonth(), 1),
      end: new Date(at.getFullYear(), at.getMonth() + 1, 1),
    }
  }
  const back = (at.getDay() - WEEK_STARTS_ON + 7) % 7
  const start = new Date(at.getFullYear(), at.getMonth(), at.getDate() - back)
  return { kind, start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7) }
}

/** The period `steps` weeks or months away from this one. */
export function shiftPeriod(period: Period, steps: number): Period {
  const { start } = period
  const at =
    period.kind === 'month'
      ? new Date(start.getFullYear(), start.getMonth() + steps, 1)
      : new Date(start.getFullYear(), start.getMonth(), start.getDate() + steps * 7)
  return periodOf(period.kind, at)
}

export function inPeriod(entry: StoredEntry, period: Period): boolean {
  const at = new Date(entry.at)
  return at >= period.start && at < period.end
}

export function samePeriod(a: Period, b: Period): boolean {
  return a.kind === b.kind && a.start.getTime() === b.start.getTime()
}
