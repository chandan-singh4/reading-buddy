// @vitest-environment jsdom
//
// The Statistics screen, end to end, on a fixed clock and fixed data. The
// arithmetic has its own tests beside each helper; these check that the
// redesign's cards say the right thing in the right place.

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { StatsSources } from '../stats/gather.ts'
import { loadStats } from '../stats/load.ts'
import Stats from './Stats.tsx'

vi.mock('../stats/load.ts', () => ({ loadStats: vi.fn() }))

const loaded = vi.mocked(loadStats)

/** A sitting of `minutes` on a local day at 9 pm. */
const sitting = (id: string, y: number, m: number, d: number, minutes: number, bookId = 'b1') => {
  const startedAt = new Date(y, m - 1, d, 21, 0).getTime()
  return {
    id,
    bookId,
    day: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    startedAt,
    endedAt: startedAt + minutes * 60_000,
    activeMs: minutes * 60_000,
    vedaMs: 0,
  }
}

function sources(): StatsSources {
  return {
    books: [{ id: 'b1', title: 'Breath', finishedAt: new Date(2026, 11, 24, 22).toISOString() }],
    sessions: [
      sitting('s1', 2026, 12, 28, 45),
      sitting('s2', 2026, 12, 29, 58),
      sitting('s3', 2026, 12, 30, 116),
      sitting('s4', 2026, 12, 24, 120),
    ],
    threads: [],
    summaries: [],
    notes: [],
    concepts: [],
  } as unknown as StatsSources
}

beforeEach(() => {
  // Thursday, 31 December 2026, early evening — nothing read yet today.
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 18, 0), toFake: ['Date'] })
  loaded.mockResolvedValue(sources())
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const openStats = () =>
  render(
    <MemoryRouter>
      <Stats />
    </MemoryRouter>,
  )

describe('Statistics', () => {
  it('shows the streak with personal bests', async () => {
    openStats()
    expect(await screen.findByText(/days streak/)).toBeTruthy()
    expect(screen.getByText('Longest streak').previousElementSibling?.textContent).toBe('3 days')
    expect(screen.getByText('Best day').previousElementSibling?.textContent).toBe('2h 0m')
    // Mon 28 to Wed 30: 45 + 58 + 116.
    expect(screen.getByText('Best week').previousElementSibling?.textContent).toBe('3h 39m')
  })

  it('says "Not started yet" on an empty day, with yesterday for reference', async () => {
    openStats()
    expect(await screen.findByText('Not started yet · Yesterday: 1h 56m')).toBeTruthy()
    expect(screen.queryByText(/100%/)).toBeNull()
  })

  it('states exact time against the period before', async () => {
    openStats()
    fireEvent.click(await screen.findByRole('button', { name: 'Week' }))
    // This week (from Mon 28): 219 minutes; last week: 120.
    expect(screen.getByText('+1h 39m vs last week')).toBeTruthy()
    expect(screen.getByText(/needed to hit weekly goal/)).toBeTruthy()
  })

  it('draws the closed week with times, and opens the year', async () => {
    openStats()
    const strip = await screen.findByRole('button', { name: 'Dec 30, 116 minutes' })
    expect(strip.textContent).toContain('1h')
    expect((screen.getByRole('button', { name: 'Jan 3, still to come' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(strip)
    expect(screen.getByText(/1h 56m · Breath/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Show the whole year' }))
    expect(screen.getByText(/active days/).textContent).toContain('4 active days · Best 3d')
  })

  it('pins the finished book on the month chart', async () => {
    openStats()
    fireEvent.click(await screen.findByRole('button', { name: 'Month' }))
    expect(screen.getByRole('button', { name: 'Finished Breath' })).toBeTruthy()
    expect(screen.getByText(/Dec 24: Finished/)).toBeTruthy()
  })

  it('shows any tapped bar in the box under the chart', async () => {
    openStats()
    fireEvent.click(await screen.findByRole('button', { name: 'Month' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dec 30, 1h 56m read' }))
    expect(screen.getByText('1h 56m read')).toBeTruthy()
    expect(screen.getByText('No book finished.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Year' }))
    fireEvent.click(screen.getByRole('button', { name: /^December, .* 1 book finished$/ }))
    expect(screen.getByText(/Dec 24: Finished/)).toBeTruthy()
  })

  it('colours a drop and a gain', async () => {
    openStats()
    fireEvent.click(await screen.findByRole('button', { name: 'Week' }))
    expect(screen.getByText('+1h 39m vs last week').className).toMatch(/up/)
  })

  it('shows the weekday rhythm', async () => {
    openStats()
    const card = (await screen.findByText('Day-of-week rhythm')).parentElement!.parentElement!
    // Thursday (the 24th) and Wednesday (the 30th) are within 10% of each other.
    expect(card.textContent).toContain('Strongest on Thu (24m) and Wed (23m).')
  })
})
