/**
 * One month as a grid, a dot on each day that holds an entry, and today
 * marked. Tapping a day narrows the list under it.
 *
 * Weeks begin on Sunday, as the reference does. A reader who wants Monday can
 * say so; it is one number, `WEEK_STARTS_ON` in `filters.ts`.
 */

import { localDay, WEEK_STARTS_ON } from '../filters.ts'
import styles from './home.module.css'

export default function MonthCalendar({
  month,
  onMonth,
  marked,
  selected,
  onPick,
  onClear,
  count,
  today = new Date(),
}: {
  /** Any date inside the month to draw. */
  month: Date
  onMonth: (month: Date) => void
  marked: Set<string>
  selected: string | undefined
  onPick: (day: string) => void
  onClear: () => void
  /** Entries in the month, for the corner. */
  count: number
  today?: Date
}) {
  const year = month.getFullYear()
  const m = month.getMonth()
  const lead = (new Date(year, m, 1).getDay() - WEEK_STARTS_ON + 7) % 7
  const length = new Date(year, m + 1, 0).getDate()
  const todayKey = localDay(today)
  const letters = Array.from({ length: 7 }, (_, i) =>
    // 2026-11-01 is a Sunday; any known Sunday would do.
    new Date(2026, 10, 1 + ((i + WEEK_STARTS_ON) % 7)).toLocaleDateString(undefined, {
      weekday: 'narrow',
    }),
  )

  return (
    <section className={`${styles.card} ${styles.calendar}`} aria-label="Month">
      <div className={styles.calendarHead}>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => onMonth(new Date(year, m - 1, 1))}
          aria-label="Previous month"
        >
          ‹
        </button>
        <div className={styles.calendarTitle}>
          <span className={styles.monthName}>
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </span>
          <span className={styles.faint}>
            {count} {count === 1 ? 'entry' : 'entries'}
          </span>
        </div>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => onMonth(new Date(year, m + 1, 1))}
          aria-label="Next month"
        >
          ›
        </button>
      </div>

      <div className={styles.calendarGrid} role="presentation">
        {letters.map((letter, i) => (
          <span key={`l${i}`} className={styles.calendarLetter} aria-hidden="true">
            {letter}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = new Date(year, m, i + 1)
          const key = localDay(date)
          const on = selected === key
          return (
            <button
              key={key}
              type="button"
              className={`${styles.calendarDay} ${on ? styles.dayOn : key === todayKey ? styles.dayToday : ''}`}
              onClick={() => onPick(key)}
              aria-pressed={on}
              aria-label={date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}
            >
              <span aria-hidden="true">{i + 1}</span>
              <span className={`${styles.mark} ${marked.has(key) ? '' : styles.markOff}`} aria-hidden="true" />
            </button>
          )
        })}
      </div>

      {selected && (
        <div className={styles.calendarFoot}>
          <span>Showing {new Date(`${selected}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</span>
          <button type="button" className={styles.link} onClick={onClear}>
            Show all
          </button>
        </div>
      )}
    </section>
  )
}
