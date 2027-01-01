import { describe, expect, it } from 'vitest'

import { dayCurve, sunTimes, warmthAt, zoneOf, zoneOffset } from './nightLight.ts'

const ny = zoneOf('America/New_York')
const minutesOff = (a: number, b: number) => Math.abs(a - b) / 60_000

describe('sun times', () => {
  it('finds New York sunset within a few minutes', () => {
    // 21 Dec 2026: sunset about 4:32 pm EST (21:32 UTC).
    const dec = sunTimes(Date.UTC(2026, 11, 21, 17), ny.lat, ny.lon)!
    expect(minutesOff(dec.set, Date.UTC(2026, 11, 21, 21, 32))).toBeLessThan(5)
    // 21 Jun 2026: sunset about 8:31 pm EDT (00:31 UTC the next day).
    const jun = sunTimes(Date.UTC(2026, 5, 21, 17), ny.lat, ny.lon)!
    expect(minutesOff(jun.set, Date.UTC(2026, 5, 22, 0, 31))).toBeLessThan(5)
  })
})

describe('warmth', () => {
  const zone = 'America/New_York'
  it('is off at noon, full at midnight, and part-way near sunset', () => {
    expect(warmthAt(Date.UTC(2026, 11, 21, 17), zone)).toBe(0) // noon EST
    expect(warmthAt(Date.UTC(2026, 11, 22, 5), zone)).toBe(1) // midnight EST
    const dusk = warmthAt(Date.UTC(2026, 11, 21, 21, 45), zone) // just after sunset
    expect(dusk).toBeGreaterThan(0)
    expect(dusk).toBeLessThan(1)
  })

  it('follows the zone chosen', () => {
    // 21:00 UTC is 4 pm in New York (day) and 6 am in Tokyo (dawn, still warm).
    expect(warmthAt(Date.UTC(2026, 11, 21, 21), 'Asia/Tokyo')).toBeGreaterThan(0)
    expect(warmthAt(Date.UTC(2026, 11, 21, 18), zone)).toBe(0)
  })
})

describe('the day curve', () => {
  it('runs noon to noon, warm in the middle, and places now', () => {
    const now = Date.UTC(2026, 11, 22, 3, 21) // 10:21 pm EST
    const { points, nowAt } = dayCurve(now, 'America/New_York')
    expect(points[0]).toBe(0)
    expect(points[48]).toBe(1) // midnight
    expect(points[96]).toBe(0)
    expect(nowAt).toBeCloseTo((10 * 60 + 21) / 1440, 3)
  })

  it('reads the zone offset from the browser', () => {
    expect(zoneOffset(Date.UTC(2026, 11, 21), 'America/New_York')).toBe(-5 * 3_600_000)
    expect(zoneOffset(Date.UTC(2026, 6, 1), 'America/New_York')).toBe(-4 * 3_600_000)
  })
})
