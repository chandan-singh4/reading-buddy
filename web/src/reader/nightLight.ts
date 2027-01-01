/**
 * The night light: a warm layer over the book page that follows the sun.
 *
 * ## Why a city per time zone, and not the reader's location
 *
 * The reader declined location access for this, reasonably: a colour filter
 * has no business knowing where somebody sleeps. A time zone is a fair stand-in.
 * Sunset in Boston and in Miami differ by less than an hour, and the layer
 * fades over ninety minutes anyway, so one city per zone is close enough to
 * feel right and needs no permission at all.
 *
 * ## The curve
 *
 * Off in the day. It starts to warm half an hour before sunset and reaches
 * full strength an hour after it, holds through the night, and cools the same
 * way around sunrise. Smoothstep rather than a straight line, so neither end
 * of a fade has a visible corner.
 *
 * Everything here is pure: the time and the zone go in, a number comes out.
 */

export interface NightZone {
  /** An IANA zone, which is also what the setting stores. */
  id: string
  label: string
  /** The city the sun is worked out for. */
  lat: number
  /** East positive, west negative. */
  lon: number
}

export const NIGHT_ZONES: readonly NightZone[] = [
  { id: 'America/New_York', label: 'Eastern · New York', lat: 40.71, lon: -74.01 },
  { id: 'America/Chicago', label: 'Central · Chicago', lat: 41.88, lon: -87.63 },
  { id: 'America/Denver', label: 'Mountain · Denver', lat: 39.74, lon: -104.99 },
  { id: 'America/Phoenix', label: 'Arizona · Phoenix', lat: 33.45, lon: -112.07 },
  { id: 'America/Los_Angeles', label: 'Pacific · Los Angeles', lat: 34.05, lon: -118.24 },
  { id: 'America/Anchorage', label: 'Alaska · Anchorage', lat: 61.22, lon: -149.9 },
  { id: 'Pacific/Honolulu', label: 'Hawaii · Honolulu', lat: 21.31, lon: -157.86 },
  { id: 'America/Halifax', label: 'Atlantic · Halifax', lat: 44.65, lon: -63.57 },
  { id: 'Europe/London', label: 'UK · London', lat: 51.51, lon: -0.13 },
  { id: 'Europe/Paris', label: 'Central Europe · Paris', lat: 48.86, lon: 2.35 },
  { id: 'Asia/Dubai', label: 'Gulf · Dubai', lat: 25.2, lon: 55.27 },
  { id: 'Asia/Kolkata', label: 'India · New Delhi', lat: 28.61, lon: 77.21 },
  { id: 'Asia/Singapore', label: 'Singapore', lat: 1.35, lon: 103.82 },
  { id: 'Asia/Tokyo', label: 'Japan · Tokyo', lat: 35.68, lon: 139.69 },
  { id: 'Australia/Sydney', label: 'Australia · Sydney', lat: -33.87, lon: 151.21 },
]

export const DEFAULT_NIGHT_ZONE = 'America/New_York'

export function zoneOf(id: string): NightZone {
  return NIGHT_ZONES.find((z) => z.id === id) ?? NIGHT_ZONES[0]
}

const DAY = 86_400_000
const MIN = 60_000
const RAD = Math.PI / 180

/**
 * Sunrise and sunset, as epoch ms, for the solar day nearest `at` at a place.
 *
 * The standard sunrise equation (as NOAA and most almanacs give it): good to a
 * minute or two away from the poles, which is far finer than a fade needs.
 * `undefined` for a day the sun does not set, or does not rise.
 */
export function sunTimes(
  at: number,
  lat: number,
  lon: number,
): { rise: number; set: number } | undefined {
  const julian = at / DAY + 2440587.5
  const n = Math.round(julian - 2451545.0 + 0.0008 - lon / 360)
  const meanNoon = n - lon / 360
  const M = (357.5291 + 0.98560028 * meanNoon) % 360
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD)
  const lambda = (M + C + 180 + 102.9372) % 360
  const transit = 2451545.0 + meanNoon + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD)
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD)
  const cosDec = Math.cos(Math.asin(sinDec))
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec)
  if (cosH > 1 || cosH < -1) return undefined
  const H = Math.acos(cosH) / RAD
  const toMs = (j: number) => (j - 2440587.5) * DAY
  return { rise: toMs(transit - H / 360), set: toMs(transit + H / 360) }
}

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** Half an hour before sunset to an hour after, and the mirror at sunrise. */
const LEAD = 30 * MIN
const FADE = 90 * MIN

/**
 * How warm the page is at `now`, from 0 (off) to 1 (full).
 *
 * The night that matters may have begun yesterday (it is 2 am) or begin
 * tonight, so both are tried and the stronger one wins.
 */
export function warmthAt(now: number, zoneId: string): number {
  const zone = zoneOf(zoneId)
  let best = 0
  for (const k of [-1, 0]) {
    const today = sunTimes(now + k * DAY, zone.lat, zone.lon)
    const tomorrow = sunTimes(now + (k + 1) * DAY, zone.lat, zone.lon)
    if (today === undefined || tomorrow === undefined) continue
    const rising = smooth((now - (today.set - LEAD)) / FADE)
    const falling = smooth((tomorrow.rise + LEAD - now) / FADE)
    best = Math.max(best, Math.min(rising, falling))
  }
  return best
}

/** The zone's offset from UTC at `at`, in ms — from the browser's own tables. */
export function zoneOffset(at: number, zoneId: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zoneId,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return Math.round((asUtc - Math.floor(at / MIN) * MIN) / MIN) * MIN
}

/**
 * The curve for the chart: `steps` samples from noon to the next noon in the
 * zone, plus where `now` falls along it (0 to 1).
 *
 * Noon to noon, not midnight to midnight, so the night is one dip in the
 * middle of the picture rather than two halves at its edges.
 */
export function dayCurve(
  now: number,
  zoneId: string,
  steps = 96,
): { points: number[]; nowAt: number; sunset?: number; sunrise?: number } {
  const offset = zoneOffset(now, zoneId)
  const noon = Math.floor((now + offset - DAY / 2) / DAY) * DAY + DAY / 2 - offset
  const points = Array.from({ length: steps + 1 }, (_, i) => warmthAt(noon + (i / steps) * DAY, zoneId))
  const zone = zoneOf(zoneId)
  // This evening's sunset, and the sunrise that ends the night on the chart.
  const today = sunTimes(noon, zone.lat, zone.lon)
  const tomorrow = sunTimes(noon + DAY, zone.lat, zone.lon)
  return { points, nowAt: (now - noon) / DAY, sunset: today?.set, sunrise: tomorrow?.rise }
}

/** `9:41 PM` in the zone, for the chart and the note under it. */
export function clockIn(at: number, zoneId: string): string {
  return new Date(at).toLocaleTimeString(undefined, { timeZone: zoneId, hour: 'numeric', minute: '2-digit' })
}

/** How strong the amber layer is at full warmth. Enough to see, not a tan. */
export const MAX_WARMTH = 0.3
