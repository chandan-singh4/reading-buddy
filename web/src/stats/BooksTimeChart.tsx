import { useState, type KeyboardEvent } from 'react'

import { currentBucket } from './period.ts'
import type { ChartPoint } from './gather.ts'
import styles from './stats.module.css'

/**
 * Time read as bars, and finished books as pins on the days they were
 * finished (the 2027 redesign).
 *
 * ## Why bars and pins, not two lines
 *
 * It used to be two polylines on two scales: books and hours. Books are rare —
 * one or two a month — so their line was flat zero with a spike, and the eye
 * read the spike as a burst of reading. A finished book is an event, not a
 * quantity, so it is drawn as one: a pin on its day, with a dashed drop-line
 * to the bar of the reading that led to it.
 *
 * The bars take the screen's accent, the pins a dark green kept for "a book
 * finished". Drawn as SVG by hand: the app carries no charting dependency.
 */

export interface FinishedBook {
  title: string
  /** Epoch ms of `finishedAt`. */
  at: number
  /** Every minute ever read in the book. */
  minutes: number
}

const WIDTH = 320
const HEIGHT = 140
const PAD_L = 24
const PAD_R = 8
const PAD_T = 22
const PAD_B = 22

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function duration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

function dayName(ts: number): string {
  const d = new Date(ts)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}

export default function BooksTimeChart({
  points,
  suffix,
  now,
  finished,
}: {
  points: readonly ChartPoint[]
  /** What the summary line says the period is — "this week", "August". */
  suffix: string
  now: Date
  /** Books finished inside the period, oldest first. */
  finished: readonly FinishedBook[]
}) {
  const n = points.length
  const plotW = WIDTH - PAD_L - PAD_R
  const plotH = HEIGHT - PAD_T - PAD_B
  const slot = plotW / Math.max(n, 1)
  const barW = Math.max(slot * 0.66, 1.5)

  const maxMinutes = Math.max(...points.map((p) => p.minutes), 0)
  // Whole hours on the axis, at least one, so an empty period still has a scale.
  const maxHours = Math.max(1, Math.ceil(maxMinutes / 60))
  const y = (minutes: number): number => PAD_T + plotH - (minutes / 60 / maxHours) * plotH
  const cx = (i: number): number => PAD_L + (i + 0.5) * slot
  const ticks = [0, maxHours / 2, maxHours].filter((h, i, a) => a.indexOf(h) === i)

  const here = currentBucket(points, now)
  // Label every bucket when there are few; otherwise about seven along the axis.
  const step = n <= 12 ? 1 : Math.ceil(n / 7)

  const pinsAt = points.map((p) => finished.filter((b) => b.at >= p.from && b.at < p.to))
  const pinned = pinsAt.flatMap((books, i) => (books.length > 0 ? [i] : []))
  const [chosen, setChosen] = useState<number | undefined>()
  const shown = chosen !== undefined && pinned.includes(chosen) ? chosen : pinned[pinned.length - 1]

  const totalMinutes = points.reduce((sum, p) => sum + p.minutes, 0)
  const books = finished.length

  const choose = (i: number) => (event?: KeyboardEvent) => {
    if (event && event.key !== 'Enter' && event.key !== ' ') return
    event?.preventDefault()
    setChosen(i)
  }

  return (
    <div className={styles.card}>
      <div className={styles.cardLabel}>Books &amp; time</div>

      <div className={styles.chartSub}>
        <b>
          {books} book{books === 1 ? '' : 's'} finished
        </b>
        {' · '}
        <b>{duration(totalMinutes)}</b>
        {` · ${suffix}`}
      </div>

      <div className={styles.legend} aria-hidden="true">
        <span>
          <i style={{ background: 'var(--accent)' }} />
          Time read (hours)
        </span>
        <span>
          <i className={styles.legendPin} />
          Book finished
        </span>
      </div>

      <div className={styles.chart}>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`Time read, ${duration(totalMinutes)}, and ${books} book${books === 1 ? '' : 's'} finished, ${suffix}`}
          className={styles.chartSvg}
        >
          {ticks.map((h) => (
            <g key={h}>
              <line x1={PAD_L} x2={WIDTH - PAD_R} y1={y(h * 60)} y2={y(h * 60)} className={styles.chartRule} />
              <text x={PAD_L - 5} y={y(h * 60) + 3} textAnchor="end" className={styles.chartTick}>
                {Number.isInteger(h) ? h : h.toFixed(1)}h
              </text>
            </g>
          ))}

          {points.map((p, i) => {
            const top = y(p.minutes)
            const height = PAD_T + plotH - top
            return (
              <rect
                key={p.from}
                x={cx(i) - barW / 2}
                y={top}
                width={barW}
                height={Math.max(height, 0)}
                rx={Math.min(2, barW / 2)}
                className={`${styles.chartBar} ${i === here ? styles.chartBarHere : ''}`}
              />
            )
          })}

          {pinned.map((i) => (
            <g key={`pin-${i}`}>
              <line
                x1={cx(i)}
                x2={cx(i)}
                y1={PAD_T - 2}
                y2={PAD_T + plotH}
                className={styles.chartDrop}
              />
              <g
                role="button"
                tabIndex={0}
                aria-label={`Finished ${pinsAt[i].map((b) => b.title).join(' and ')}`}
                aria-pressed={i === shown}
                className={styles.chartPin}
                onClick={() => choose(i)()}
                onKeyDown={(event) => choose(i)(event)}
              >
                {/* A wider invisible ring: the pin itself is too small for a finger. */}
                <circle cx={cx(i)} cy={PAD_T - 6} r={14} fill="transparent" />
                <circle cx={cx(i)} cy={PAD_T - 6} r={7} className={styles.chartPinDot} />
                <text x={cx(i)} y={PAD_T - 3} textAnchor="middle" className={styles.chartPinTick}>
                  ✓
                </text>
              </g>
            </g>
          ))}

          {points.map((p, i) =>
            i % step === 0 ? (
              <text key={`l-${p.from}`} x={cx(i)} y={HEIGHT - 6} textAnchor="middle" className={styles.chartTick}>
                {p.label}
              </text>
            ) : null,
          )}
        </svg>
      </div>

      {shown !== undefined && (
        <div className={styles.chartCallout} aria-live="polite">
          {pinsAt[shown].map((book) => (
            <div key={book.title + book.at} className={styles.chartCalloutRow}>
              <span className={styles.chartCalloutDot} aria-hidden="true" />
              <span className={styles.chartCalloutText}>
                {dayName(book.at)}: Finished <em>{book.title}</em>
              </span>
              <span className={styles.num}>{duration(book.minutes)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
