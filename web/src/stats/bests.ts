/**
 * The figures the 2027 redesign added to Statistics: personal bests, a year's
 * summary line, the weekday rhythm and hours per genre.
 *
 * All of it is arithmetic over data the screen already loads — minutes per
 * day, the sittings and the books. No new table, no new field: a best day is
 * just the largest entry in `byDay`, and pretending otherwise would mean a
 * second source of truth that could disagree with the heatmap beside it.
 */

import type { StoredSession } from '../storage/db.ts'
import type { BookMeta } from '../structure/index.ts'
import { genreOf } from './genres.ts'
import { addDays, startOfDay, startOfWeek } from './period.ts'
import { dayKey } from './sessions.ts'

const parse = (key: string): Date => {
  // Split by hand: `new Date('2026-08-28')` is UTC midnight, the 27th out west.
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** The longest run of consecutive read days among `days`, sorted or not. */
function longestRun(days: readonly string[]): number {
  const sorted = [...days].sort()
  let best = 0
  let run = 0
  let last: string | undefined
  for (const day of sorted) {
    run = last !== undefined && dayKey(addDays(parse(last), 1)) === day ? run + 1 : 1
    best = Math.max(best, run)
    last = day
  }
  return best
}

const readDays = (byDay: ReadonlyMap<string, number>): string[] =>
  [...byDay].filter(([, minutes]) => minutes > 0).map(([day]) => day)

export interface PersonalBests {
  /** Days. */
  longestStreak: number
  /** Minutes, on the best single day. */
  bestDay: number
  /** Minutes, in the best Monday-to-Sunday week — the heatmap's own columns. */
  bestWeek: number
}

export function personalBests(byDay: ReadonlyMap<string, number>): PersonalBests {
  let bestDay = 0
  const weeks = new Map<string, number>()
  for (const [day, minutes] of byDay) {
    if (minutes <= 0) continue
    bestDay = Math.max(bestDay, minutes)
    const week = dayKey(startOfWeek(parse(day)))
    weeks.set(week, (weeks.get(week) ?? 0) + minutes)
  }
  return {
    longestStreak: longestRun(readDays(byDay)),
    bestDay,
    bestWeek: Math.max(0, ...weeks.values()),
  }
}

/** `142 active days · Best 18d` — for one calendar year, the heatmap's year. */
export function yearSummary(
  byDay: ReadonlyMap<string, number>,
  year: number,
): { activeDays: number; longestStreak: number } {
  const days = readDays(byDay).filter((day) => day.startsWith(`${year}-`))
  return { activeDays: days.length, longestStreak: longestRun(days) }
}

export interface WeekdayRhythm {
  /** Monday first, matching the heatmap's rows. Average minutes per weekday. */
  days: { name: string; minutes: number }[]
  /** Indices into `days`; `undefined` when nothing was read at all. */
  strongest: number[]
  weakest: number | undefined
}

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/**
 * The average minutes for each weekday over the last 30 days, today included.
 *
 * An average over *every* Tuesday in the window, read or not — a skipped
 * Tuesday is exactly what this card is there to show. Thirty days holds four
 * or five of each weekday, which is enough to see a habit and short enough to
 * follow a change in one.
 */
export function weekdayRhythm(byDay: ReadonlyMap<string, number>, today: Date): WeekdayRhythm {
  const totals = new Array<number>(7).fill(0)
  const counts = new Array<number>(7).fill(0)
  const start = startOfDay(today)
  for (let i = 0; i < 30; i += 1) {
    const d = addDays(start, -i)
    const slot = (d.getDay() + 6) % 7
    totals[slot] += byDay.get(dayKey(d)) ?? 0
    counts[slot] += 1
  }
  const days = WEEKDAY_NAMES.map((name, i) => ({
    name,
    minutes: counts[i] === 0 ? 0 : Math.round(totals[i] / counts[i]),
  }))
  const top = Math.max(...days.map((d) => d.minutes))
  if (top === 0) return { days, strongest: [], weakest: undefined }

  // The best day, and a second one only when it is close (within 10%): two
  // near-equal peaks are both the reader's strong days; a distant second is not.
  const ranked = days.map((d, i) => ({ ...d, i })).sort((a, b) => b.minutes - a.minutes || a.i - b.i)
  const strongest = [ranked[0].i]
  if (ranked[1].minutes > 0 && ranked[1].minutes >= top * 0.9) strongest.push(ranked[1].i)
  const low = ranked[ranked.length - 1]
  return { days, strongest, weakest: strongest.includes(low.i) ? undefined : low.i }
}

/**
 * Hours invested per genre: every minute of every sitting, filed under its
 * book's genre. A book with no known genre adds to no bar, as with the counts.
 */
export function genreMinutes(
  sessions: readonly StoredSession[],
  books: readonly BookMeta[],
): Map<string, number> {
  const genreOfBook = new Map(books.map((book) => [book.id, genreOf(book)]))
  const out = new Map<string, number>()
  for (const session of sessions) {
    const genre = genreOfBook.get(session.bookId)
    if (genre === undefined || session.activeMs <= 0) continue
    out.set(genre, (out.get(genre) ?? 0) + session.activeMs / 60_000)
  }
  for (const [genre, minutes] of out) out.set(genre, Math.round(minutes))
  return out
}
