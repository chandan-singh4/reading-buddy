/**
 * The journal's palette: which of three it is, kept, and applied.
 *
 * Separate from the reader's theme on purpose. The reader's theme is a choice
 * about the inside of a book; this one is a choice about the notebook. They
 * are two settings, and neither moves the other — the reader asked for the
 * journal to keep only these three.
 */

import { useCallback, useEffect, useState } from 'react'

import './surface.css'

export const SURFACES = ['warm', 'ivory', 'evening'] as const
export type Surface = (typeof SURFACES)[number]

export const SURFACE_LABELS: Record<Surface, string> = {
  warm: 'Warm Paper',
  ivory: 'Crisp Ivory',
  evening: 'Evening Ink',
}

/**
 * The canvas of each palette, written out again for `<meta name="theme-color">`.
 * The meta tag takes a colour, not a custom property, so it cannot read the
 * stylesheet. `surface.test.ts` holds the two lists together.
 */
export const SURFACE_CANVAS: Record<Surface, string> = {
  warm: '#e9e2d4',
  ivory: '#f5f2eb',
  evening: '#1b1815',
}

const KEY = 'rb.journal.surface'
const DEFAULT: Surface = 'warm'

function isSurface(value: unknown): value is Surface {
  return typeof value === 'string' && (SURFACES as readonly string[]).includes(value)
}

export function readSurface(): Surface {
  try {
    const stored = localStorage.getItem(KEY)
    return isSurface(stored) ? stored : DEFAULT
  } catch {
    return DEFAULT
  }
}

export function saveSurface(surface: Surface): void {
  try {
    localStorage.setItem(KEY, surface)
  } catch {
    // A private window with storage off still gets the palette for this visit.
  }
}

export function nextSurface(surface: Surface): Surface {
  return SURFACES[(SURFACES.indexOf(surface) + 1) % SURFACES.length]!
}

/**
 * Puts the palette on `<html>` while the calling screen is mounted, and takes
 * it off again when it leaves, so the reader's own theme comes back exactly as
 * it was. The Android status bar follows through `theme-color`, and is put
 * back too.
 *
 * Both journal screens call this. Moving from the stream to an entry unmounts
 * one and mounts the other; the attribute is gone for no frame that paints,
 * because React runs the new effect in the same commit.
 */
export function useJournalSurface(): [Surface, () => Surface] {
  const [surface, setSurface] = useState<Surface>(readSurface)

  useEffect(() => {
    const root = document.documentElement
    root.dataset.journalSurface = surface
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const before = meta?.getAttribute('content') ?? null
    meta?.setAttribute('content', SURFACE_CANVAS[surface])
    return () => {
      delete root.dataset.journalSurface
      if (meta && before !== null) meta.setAttribute('content', before)
    }
  }, [surface])

  const cycle = useCallback(() => {
    const next = nextSurface(surface)
    saveSurface(next)
    setSurface(next)
    return next
  }, [surface])

  return [surface, cycle]
}
