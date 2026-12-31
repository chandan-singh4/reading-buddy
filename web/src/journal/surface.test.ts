// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { nextSurface, readSurface, SURFACE_CANVAS, SURFACES } from './surface.ts'

afterEach(() => localStorage.clear())

describe('the journal palette', () => {
  it('starts on Warm Paper and ignores a value it does not know', () => {
    expect(readSurface()).toBe('warm')
    localStorage.setItem('rb.journal.surface', 'sepia')
    expect(readSurface()).toBe('warm')
  })

  it('cycles through all three and comes back', () => {
    expect(nextSurface('warm')).toBe('ivory')
    expect(nextSurface('ivory')).toBe('evening')
    expect(nextSurface('evening')).toBe('warm')
  })

  // The status bar colour is written twice — once in CSS, once for the meta
  // tag, which cannot read CSS. This keeps the two the same.
  it('gives the status bar the same canvas the stylesheet paints', () => {
    // Vitest runs from `web/`, as `npm test` does.
    const css = readFileSync(join(process.cwd(), 'src/journal/surface.css'), 'utf8')
    for (const surface of SURFACES) {
      const block = css.split(`[data-journal-surface='${surface}']`)[1] ?? ''
      const canvas = /--color-bg:\s*(#[0-9a-f]{6})/i.exec(block)?.[1]
      expect(canvas?.toLowerCase()).toBe(SURFACE_CANVAS[surface])
    }
  })
})
