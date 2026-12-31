/**
 * The head of the Index: Week or Month, and which one.
 *
 * The Feed is the whole stream; the Index is the stream cut into pages — a
 * week, a month or a year at a time — so the reader can look at a stretch of
 * their life without the rest of it scrolling past. A year opens into month
 * tiles and a month into week tiles; a week is the entries themselves. The
 * arrows (and a swipe) stop at the present: there is nothing to read in next
 * week.
 */

import { samePeriod, type Period, type PeriodKind } from '../filters.ts'
import styles from './home.module.css'

const KIND_LABELS: Record<PeriodKind, string> = { week: 'Week', month: 'Month', year: 'Year' }

export default function IndexPeriod({
  period,
  current,
  onKind,
  onShift,
  onToday,
  count,
  waiting,
}: {
  period: Period
  /** The period that holds today, of the same kind. */
  current: Period
  onKind: (kind: PeriodKind) => void
  onShift: (steps: number) => void
  onToday: () => void
  count: number
  waiting: number
}) {
  const now = samePeriod(period, current)
  const word = period.kind

  return (
    <section className={styles.period} aria-label="Index period">
      <div className={styles.periodKinds} role="group" aria-label="Index by">
        {(['week', 'month', 'year'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className={styles.periodKind}
            aria-pressed={period.kind === kind}
            onClick={() => onKind(kind)}
          >
            {KIND_LABELS[kind]}
          </button>
        ))}
      </div>

      <div className={styles.periodNav}>
        <button type="button" className={styles.iconButton} onClick={() => onShift(-1)} aria-label={`Previous ${word}`}>
          ‹
        </button>
        <div className={styles.periodTitle}>
          <span className={styles.periodName} aria-live="polite">
            {periodName(period, current)}
          </span>
          <span className={styles.faint}>
            {count} {count === 1 ? 'entry' : 'entries'}
            {waiting > 0 && ` · ${waiting} waiting on you`}
          </span>
        </div>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => onShift(1)}
          disabled={now}
          aria-label={`Next ${word}`}
        >
          ›
        </button>
      </div>

      {!now && (
        <button type="button" className={`${styles.link} ${styles.periodBack}`} onClick={onToday}>
          Back to this {word}
        </button>
      )}
    </section>
  )
}

/**
 * "This week", "Last week", or the dates; "This month" or the month's name.
 * Words for the two the reader means most often, dates for the rest.
 */
export function periodName(period: Period, current: Period): string {
  const back = Math.round((current.start.getTime() - period.start.getTime()) / 86_400_000)
  if (period.kind === 'year') {
    const year = String(period.start.getFullYear())
    return back === 0 ? `This year · ${year}` : year
  }
  if (period.kind === 'month') {
    const name = period.start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    return back === 0 ? `This month · ${name}` : name
  }
  if (back === 0) return 'This week'
  if (back > 0 && back <= 7) return 'Last week'
  const last = new Date(period.end.getFullYear(), period.end.getMonth(), period.end.getDate() - 1)
  const short = { day: 'numeric', month: 'short' } as const
  return `${period.start.toLocaleDateString(undefined, short)} – ${last.toLocaleDateString(undefined, short)}`
}
