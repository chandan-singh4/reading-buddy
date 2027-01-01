/**
 * The night light's control, and the clock that drives the layer (WP: night
 * light, 2027-01-01).
 *
 * The control lives on the Aa panel's Themes tab: a switch, an ⓘ that opens
 * the day's curve, and the time zone the sun is worked out for. The layer
 * itself is a plain div on the reading screen whose opacity reads
 * `--reader-night`; this file only keeps that number current.
 */

import { useEffect, useId, useState } from 'react'

import {
  MAX_WARMTH,
  NIGHT_ZONES,
  clockIn,
  dayCurve,
  warmthAt,
} from './nightLight.ts'
import type { ReaderSettings } from './readerSettings.ts'
import styles from './NightLight.module.css'

/**
 * Keeps `--reader-night` on `<html>` in step with the clock.
 *
 * Once a minute is plenty: a full fade takes ninety of them, so no single step
 * is ever a visible jump. Not through React state, for the reason the dim
 * gesture gives — re-rendering a whole book to change one number is waste.
 */
export function useNightWarmth(settings: Pick<ReaderSettings, 'nightLight' | 'nightZone'>): void {
  useEffect(() => {
    const root = document.documentElement
    const apply = () => {
      const warmth = settings.nightLight ? warmthAt(Date.now(), settings.nightZone) : 0
      root.style.setProperty('--reader-night', String(warmth * MAX_WARMTH))
    }
    apply()
    const timer = window.setInterval(apply, 60_000)
    return () => {
      window.clearInterval(timer)
      root.style.setProperty('--reader-night', '0')
    }
  }, [settings.nightLight, settings.nightZone])
}

const W = 300
const H = 96
const PAD = 8

export default function NightLightControl({
  settings,
  onSettingsChange,
}: {
  settings: ReaderSettings
  onSettingsChange: (patch: Partial<ReaderSettings>) => void
}) {
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const zoneLabelId = useId()

  // The chart's "now" dot moves while the panel is open.
  useEffect(() => {
    if (!open) return
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [open])

  const zone = settings.nightZone
  const curve = open ? dayCurve(now, zone) : undefined
  const x = (t: number) => PAD + t * (W - PAD * 2)
  // Warmth as depth: the curve dips into the night, the way the sun does.
  const y = (warmth: number) => PAD + (H - PAD * 2) * (0.15 + 0.6 * warmth)
  const path = curve?.points
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i / (curve.points.length - 1)).toFixed(1)},${y(v).toFixed(1)}`)
    .join(' ')
  const nowWarmth = warmthAt(now, zone)

  return (
    <div className={styles.night}>
      <div className={styles.head}>
        <span className={styles.label}>Night light</span>
        <button
          type="button"
          className={styles.info}
          aria-expanded={open}
          aria-label="About night light"
          onClick={() => {
            setNow(Date.now())
            setOpen(!open)
          }}
        >
          ⓘ
        </button>
        <button
          type="button"
          role="switch"
          className={styles.switch}
          aria-checked={settings.nightLight}
          aria-label="Night light"
          onClick={() => onSettingsChange({ nightLight: !settings.nightLight })}
        >
          <span className={styles.knob} aria-hidden="true" />
        </button>
      </div>

      {open && curve && (
        <div className={styles.panel}>
          <svg viewBox={`0 0 ${W} ${H}`} className={styles.chart} role="img" aria-label="Warmth across today">
            <path d={path} className={styles.curve} />
            <circle cx={x(curve.nowAt)} cy={y(nowWarmth)} r={5} className={styles.dot} />
            <text x={W - PAD} y={H - PAD} textAnchor="end" className={styles.time}>
              {clockIn(now, zone)}
            </text>
          </svg>
          <p className={styles.text}>
            Warms the page from white towards amber as the evening goes on, and clears it again at
            sunrise. Turn it on once; it follows the sun by itself.
            {curve.sunset !== undefined && curve.sunrise !== undefined && (
              <>
                {' '}
                Tonight: sunset {clockIn(curve.sunset, zone)}, sunrise {clockIn(curve.sunrise, zone)}.
              </>
            )}
          </p>
          <label className={styles.zone}>
            <span id={zoneLabelId}>Time zone</span>
            <select
              value={zone}
              aria-labelledby={zoneLabelId}
              onChange={(event) => onSettingsChange({ nightZone: event.target.value })}
            >
              {NIGHT_ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.label}
                </option>
              ))}
            </select>
          </label>
          <p className={styles.note}>Sun times are for the city named. No location is used.</p>
        </div>
      )}
    </div>
  )
}
