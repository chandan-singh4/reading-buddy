import { describe, expect, it } from 'vitest'

import type { StoredEntry } from '../storage/index.ts'
import {
  applyFilter,
  inNotebook,
  inPeriod,
  monthsOfYear,
  weeksOfMonth,
  localDay,
  needsReply,
  openQuestions,
  periodOf,
  shiftPeriod,
  tagCounts,
} from './filters.ts'

function entry(patch: Partial<StoredEntry> = {}): StoredEntry {
  return { id: 'e', at: '2026-12-28T10:00:00', raw: 'a thought', tags: [], ...patch }
}

const reading = {
  model: 'm',
  at: '2026-12-28T11:00:00',
  text: '## What I see\n\nSomething.\n\n## Worth asking yourself\n\n- What would one small step be?',
}

describe('localDay', () => {
  it('pads the month and day, in local time', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 40))).toBe('2026-01-05')
  })
})

describe('openQuestions', () => {
  it('lists the questions of a reading nobody has answered', () => {
    expect(openQuestions(entry({ counsel: reading }))).toEqual(['What would one small step be?'])
  })

  it('closes them all with one reply', () => {
    const answered = entry({ counsel: reading, replies: [{ id: 'r', at: 'x', raw: 'this' }] })
    expect(openQuestions(answered)).toEqual([])
    expect(needsReply(answered)).toBe(false)
  })

  it('has nothing to ask without a reading', () => {
    expect(needsReply(entry())).toBe(false)
  })
})

describe('applyFilter', () => {
  const a = entry({ id: 'a', title: 'Staying open', tags: ['Relationships'] })
  const b = entry({ id: 'b', at: '2026-12-27T09:00:00', raw: 'home call', counsel: reading })
  const c = entry({ id: 'c', raw: 'x', replies: [{ id: 'r', at: 'y', raw: 'calmer boundary' }] })

  it('narrows to one day', () => {
    expect(applyFilter([a, b, c], { day: '2026-12-27' }).map((e) => e.id)).toEqual(['b'])
  })

  it('narrows to one tag', () => {
    expect(applyFilter([a, b, c], { tag: 'Relationships' }).map((e) => e.id)).toEqual(['a'])
  })

  it('keeps only the entries waiting on an answer', () => {
    expect(applyFilter([a, b, c], { needsReply: true }).map((e) => e.id)).toEqual(['b'])
  })

  it('searches titles, words, tags and replies, ignoring case', () => {
    expect(applyFilter([a, b, c], { query: 'OPEN' }).map((e) => e.id)).toEqual(['a'])
    expect(applyFilter([a, b, c], { query: 'relationships' }).map((e) => e.id)).toEqual(['a'])
    expect(applyFilter([a, b, c], { query: 'boundary' }).map((e) => e.id)).toEqual(['c'])
    expect(applyFilter([a, b, c], { query: '  ' })).toHaveLength(3)
  })
})

describe('tagCounts', () => {
  it('counts each tag, most used first', () => {
    const rows = [entry({ tags: ['B', 'A'] }), entry({ tags: ['A'] })]
    expect(tagCounts(rows)).toEqual([
      { tag: 'A', count: 2 },
      { tag: 'B', count: 1 },
    ])
  })
})

describe('periods', () => {
  it('finds the week that holds a day, starting on Sunday', () => {
    // 2026-12-31 is a Thursday.
    const week = periodOf('week', new Date(2026, 11, 31, 15))
    expect(localDay(week.start)).toBe('2026-12-27')
    expect(localDay(week.end)).toBe('2027-01-03')
  })

  it('finds the month, and steps across a year', () => {
    const month = periodOf('month', new Date(2026, 11, 31))
    expect(localDay(month.start)).toBe('2026-12-01')
    expect(localDay(shiftPeriod(month, 1).start)).toBe('2027-01-01')
    expect(localDay(shiftPeriod(periodOf('week', new Date(2026, 11, 31)), -1).start)).toBe('2026-12-20')
  })

  it('keeps an entry inside its own period only', () => {
    const week = periodOf('week', new Date(2026, 11, 31))
    expect(inPeriod(entry({ at: new Date(2027, 0, 2, 23, 59).toISOString() }), week)).toBe(true)
    expect(inPeriod(entry({ at: new Date(2027, 0, 3, 0, 0).toISOString() }), week)).toBe(false)
  })
})

describe('tiles', () => {
  it('gives a month every week that touches it, each one whole', () => {
    const weeks = weeksOfMonth(periodOf('month', new Date(2026, 11, 15)))
    expect(weeks.map((w) => localDay(w.start))).toEqual([
      '2026-11-29',
      '2026-12-06',
      '2026-12-13',
      '2026-12-20',
      '2026-12-27',
    ])
  })

  it('gives a year its twelve months, and steps a year at a time', () => {
    const months = monthsOfYear(new Date(2026, 5, 1))
    expect(months).toHaveLength(12)
    expect(localDay(months[11]!.start)).toBe('2026-12-01')
    expect(localDay(shiftPeriod(periodOf('year', new Date(2026, 5, 1)), -1).start)).toBe('2025-01-01')
  })
})

describe('notebooks', () => {
  it('holds an entry that wears any of its tags, in any case', () => {
    const e = entry({ tags: ['Trading'] })
    expect(inNotebook(e, ['Finance', 'trading'])).toBe(true)
    expect(inNotebook(e, ['Dreams'])).toBe(false)
    expect(applyFilter([e, entry({ id: 'x' })], { anyTags: ['Trading'] })).toHaveLength(1)
  })
})
