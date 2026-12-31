/**
 * The last seven days, ending today, with a dot under each day that holds an
 * entry. Tapping a day narrows the list to it; tapping it again lets go.
 *
 * The last seven days rather than the calendar week: on a Monday the calendar
 * week is one day long, and the strip would be six empty buttons.
 */

import { localDay } from '../filters.ts'
import { ChevronIcon } from './Icons.tsx'
import styles from './home.module.css'

export default function WeekStrip({
  open,
  onToggle,
  marked,
  selected,
  onPick,
  today = new Date(),
}: {
  open: boolean
  onToggle: () => void
  marked: Set<string>
  selected: string | undefined
  onPick: (day: string) => void
  today?: Date
}) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i)
    return { key: localDay(d), date: d }
  })
  const todayKey = localDay(today)
  const month = today.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  return (
    <section className={styles.week} aria-label="This week">
      <div className={styles.weekHead}>
        <span className={styles.eyebrow}>This week · {month}</span>
        <button type="button" className={styles.quiet} onClick={onToggle} aria-expanded={open}>
          {open ? 'Hide' : 'Show'}
          <ChevronIcon up={open} />
        </button>
      </div>
      {open && (
        <div className={styles.weekDays}>
          {days.map(({ key, date }) => {
            const on = selected === key
            return (
              <button
                key={key}
                type="button"
                className={`${styles.weekDay} ${on ? styles.dayOn : key === todayKey ? styles.dayToday : ''}`}
                onClick={() => onPick(key)}
                aria-pressed={on}
                aria-label={date.toLocaleDateString(undefined, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
              >
                <span className={styles.weekLetter} aria-hidden="true">
                  {date.toLocaleDateString(undefined, { weekday: 'narrow' })}
                </span>
                <span className={styles.weekNum} aria-hidden="true">
                  {date.getDate()}
                </span>
                <span className={`${styles.mark} ${marked.has(key) ? '' : styles.markOff}`} aria-hidden="true" />
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
