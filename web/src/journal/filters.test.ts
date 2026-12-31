import { describe, expect, it } from 'vitest'

import type { StoredEntry } from '../storage/index.ts'
import { applyFilter, localDay, needsReply, openQuestions, tagCounts } from './filters.ts'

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
