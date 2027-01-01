import { describe, expect, it } from 'vitest'

import { personalBests, weekdayRhythm, yearSummary } from './bests.ts'

const days = (entries: Record<string, number>) => new Map(Object.entries(entries))

describe('personal bests', () => {
  it('finds the longest run, the best day and the best Monday week', () => {
    const bests = personalBests(
      days({
        '2026-12-28': 45, // Mon
        '2026-12-29': 58,
        '2026-12-30': 116,
        '2027-01-05': 200, // a lone best day, next week
        '2026-12-20': 0,
      }),
    )
    expect(bests).toEqual({ longestStreak: 3, bestDay: 200, bestWeek: 219 })
  })

  it('is all zero before any reading', () => {
    expect(personalBests(new Map())).toEqual({ longestStreak: 0, bestDay: 0, bestWeek: 0 })
  })

  it('counts a run across a month end', () => {
    expect(personalBests(days({ '2026-11-30': 5, '2026-12-01': 5 })).longestStreak).toBe(2)
  })
})

describe('year summary', () => {
  it('counts only that year', () => {
    const map = days({ '2025-12-31': 10, '2026-01-01': 10, '2026-01-02': 10, '2026-03-01': 5 })
    expect(yearSummary(map, 2026)).toEqual({ activeDays: 3, longestStreak: 2 })
  })
})

describe('weekday rhythm', () => {
  it('averages over every weekday in the 30 days, and names the strong and weak days', () => {
    // 2026-12-31 is a Thursday. Read 60 minutes every Sunday, 10 every Friday.
    const map = new Map<string, number>()
    for (let i = 0; i < 30; i += 1) {
      const d = new Date(2026, 11, 31 - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      if (d.getDay() === 0) map.set(key, 60)
      if (d.getDay() === 5) map.set(key, 10)
      if (d.getDay() === 3) map.set(key, 20)
    }
    const rhythm = weekdayRhythm(map, new Date(2026, 11, 31, 20))
    expect(rhythm.days.map((d) => d.name)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(rhythm.days[6].minutes).toBe(60)
    expect(rhythm.strongest).toEqual([6])
    expect(rhythm.days[rhythm.weakest!].minutes).toBe(0)
  })

  it('names nothing when nothing was read', () => {
    expect(weekdayRhythm(new Map(), new Date()).strongest).toEqual([])
  })
})
