// The journal in the Obsidian export (WP-66).
import { describe, expect, it } from 'vitest'

import type { StoredEntry } from '../storage/db.ts'
import { buildVault } from './vault.ts'

/** A moment in local time, so the path is the same in every time zone. */
function local(y: number, m: number, d: number, h: number, min: number): string {
  return new Date(y, m - 1, d, h, min).toISOString()
}

function entry(over: Partial<StoredEntry> = {}): StoredEntry {
  return { id: 'e1', at: local(2026, 12, 31, 9, 12), raw: 'my own words', tags: [], ...over }
}

function journal(entries: StoredEntry[]) {
  return buildVault({ books: [], concepts: [], entries })
}

describe('the journal in the vault', () => {
  it('files an entry by the moment it was spoken, and names it by its title', () => {
    const files = journal([entry({ title: 'Staying open-minded', tags: ['Relationships'] })])
    const note = files.find((f) => f.path === 'Reading Buddy/Journal/2026-12/2026-12-31 0912.md')
    expect(note).toBeTruthy()
    expect(note!.text).toContain('# Staying open-minded')
    expect(note!.text).toContain('aliases:\n  - "Staying open-minded"')
    expect(note!.text).toContain('  - "Relationships"')
    expect(note!.text).toContain('*Spoken on 31 December 2026 at 09:12.*')
    expect(note!.text).toContain('## Your words\n\nmy own words')
  })

  it("keeps the model's reading apart from the reader's words, and says whose it is", () => {
    const [note] = journal([
      entry({
        shaped: { level: 'tidy', model: 'meta-llama/llama-4:free', at: 'x', text: 'My own words.' },
        counsel: {
          model: 'meta-llama/llama-4:free',
          at: 'x',
          angle: 'A decision already made',
          text: '## What stands out\n\n- One thing\n\n## Worth asking yourself\n\n- What next?',
        },
      }),
    ]).filter((f) => f.path.endsWith('0912.md'))
    expect(note!.text).toContain("## A model's reading")
    expect(note!.text).toContain("This is a model's opinion, not your words. It read your entry as: A decision already made.")
    // The model's own headings sit under the section, not beside it.
    expect(note!.text).toContain('### What stands out')
    expect(note!.text).not.toMatch(/^## What stands out/m)
    expect(note!.text).toMatch(/## Tidied by /)
    // Your words come first.
    expect(note!.text.indexOf('## Your words')).toBeLessThan(note!.text.indexOf("## A model's reading"))
  })

  it('carries the replies, each with the question it answers', () => {
    const [note] = journal([
      entry({
        replies: [{ id: 'r1', at: local(2026, 12, 31, 18, 40), raw: 'a calmer boundary', question: 'Which part is yours?' }],
      }),
    ]).filter((f) => f.path.endsWith('0912.md'))
    expect(note!.text).toContain('## What you said after\n\n### 31 December 2026 at 18:40\n\n*Asked:* Which part is yours?\n\na calmer boundary')
  })

  it('keeps two entries in the same minute apart', () => {
    const paths = journal([entry({ id: 'aaaaaaaa' }), entry({ id: 'bbbbbbbb' })])
      .map((f) => f.path)
      .filter((p) => p.includes('0912'))
    expect(paths).toEqual([
      'Reading Buddy/Journal/2026-12/2026-12-31 0912 (bbbbbb).md',
      'Reading Buddy/Journal/2026-12/2026-12-31 0912.md',
    ])
  })

  it('writes the same bytes twice, so an untouched entry is left out of the next zip', () => {
    const one = journal([entry({ title: 'A' }), entry({ id: 'e2', at: local(2026, 11, 2, 7, 5) })])
    const two = journal([entry({ id: 'e2', at: local(2026, 11, 2, 7, 5) }), entry({ title: 'A' })])
    expect(two).toEqual(one)
  })

  it('lists the journal newest first, by month, and links it from the index', () => {
    const files = journal([entry({ title: 'December thought' }), entry({ id: 'e2', at: local(2026, 11, 2, 7, 5) })])
    const index = files.find((f) => f.path === 'Reading Buddy/Journal/Journal.md')!
    expect(index.text.indexOf('## December 2026')).toBeLessThan(index.text.indexOf('## November 2026'))
    expect(index.text).toContain('[[Reading Buddy/Journal/2026-12/2026-12-31 0912|December thought]]')
    const root = files.find((f) => f.path === 'Reading Buddy/Reading Buddy.md')!
    expect(root.text).toContain('[[Reading Buddy/Journal/Journal|Every journal entry]]')
  })

  it('writes no journal folder when there is no journal', () => {
    expect(buildVault({ books: [], concepts: [] }).some((f) => f.path.includes('/Journal/'))).toBe(false)
  })
})
