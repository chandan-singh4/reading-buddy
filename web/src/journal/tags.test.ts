import { describe, expect, it } from 'vitest'

import { readTags } from './tags.ts'

describe('readTags', () => {
  it('reads a JSON array', () => {
    expect(readTags('["Family", "Boundaries"]')).toEqual(['Family', 'Boundaries'])
  })

  it('reads one wrapped in fences and a sentence', () => {
    expect(readTags('Here you go:\n```json\n["Work"]\n```')).toEqual(['Work'])
  })

  it('falls back to a comma list', () => {
    expect(readTags('Dreams, Sleep')).toEqual(['Dreams', 'Sleep'])
  })

  it("takes the reader's spelling of a tag they already use", () => {
    expect(readTags('["family", "Home"]', ['Family'])).toEqual(['Family', 'Home'])
  })

  it('keeps at most three, drops duplicates and sentences', () => {
    const long = 'a'.repeat(40)
    expect(readTags(`["A", "a", "${long}", "B", "C", "D"]`)).toEqual(['A', 'B', 'C'])
  })
})
