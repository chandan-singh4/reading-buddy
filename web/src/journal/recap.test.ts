// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import type { StoredEntry } from '../storage/index.ts'
import { periodOf } from './filters.ts'
import { material, readRecap, signature } from './recap.ts'

function entry(id: string, at: string, raw: string): StoredEntry {
  return { id, at, raw, tags: [] }
}

afterEach(() => localStorage.clear())

describe('the recap', () => {
  it('sends the entries oldest first, each one dated', () => {
    const text = material([
      entry('b', '2026-12-30T09:00:00', 'second'),
      entry('a', '2026-12-28T09:00:00', 'first'),
    ])
    expect(text.indexOf('first')).toBeLessThan(text.indexOf('second'))
    expect(text).toContain('ENTRY OF 2026-12-28:')
  })

  it('gives every entry a share of the room', () => {
    const long = 'x'.repeat(50_000)
    const text = material([entry('a', '2026-12-28T09:00:00', long), entry('b', '2026-12-29T09:00:00', 'short one')])
    expect(text.length).toBeLessThanOrEqual(28_000)
    expect(text).toContain('short one')
  })

  it('changes its fingerprint when an entry is added or corrected', () => {
    const one = [entry('a', '2026-12-28T09:00:00', 'first')]
    const before = signature(one)
    expect(signature([...one, entry('b', '2026-12-29T09:00:00', 'more')])).not.toBe(before)
    expect(signature([{ ...one[0]!, editedAt: '2026-12-29T00:00:00' }])).not.toBe(before)
    expect(signature([...one])).toBe(before)
  })

  it('reads nothing back for a period it never wrote', () => {
    expect(readRecap(periodOf('week', new Date(2026, 11, 31)))).toBeUndefined()
  })
})
