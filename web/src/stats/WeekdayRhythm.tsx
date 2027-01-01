import type { WeekdayRhythm as Rhythm } from './bests.ts'
import styles from './stats.module.css'

/**
 * Which weekdays hold the habit, and which one lets it slip: seven bars, the
 * average minutes of each weekday over the last 30 days.
 *
 * Independent of the scope toggle, like the streak: a rhythm needs several
 * weeks to show, and "this week" has one of each day.
 */
export default function WeekdayRhythm({ rhythm }: { rhythm: Rhythm }) {
  const top = Math.max(...rhythm.days.map((d) => d.minutes), 1)
  const name = (i: number) => (
    <b>
      {rhythm.days[i].name} ({rhythm.days[i].minutes}m)
    </b>
  )

  return (
    <div className={styles.card}>
      <div className={styles.cardTop}>
        <div className={styles.cardLabel}>Day-of-week rhythm</div>
        <span className={styles.cardAside}>30-day average</span>
      </div>

      <div className={styles.rhythm}>
        {rhythm.days.map((day, i) => {
          const strong = rhythm.strongest.includes(i)
          const weak = rhythm.weakest === i
          return (
            <div className={styles.rhythmCol} key={day.name}>
              <span className={styles.rhythmVal}>{day.minutes}m</span>
              <span
                className={`${styles.rhythmBar} ${strong ? styles.rhythmStrong : weak ? styles.rhythmWeak : ''}`}
                style={{ height: `${Math.max((day.minutes / top) * 100, 6)}%` }}
                aria-label={`${day.name}, ${day.minutes} minutes on average`}
              />
              <span className={`${styles.rhythmDay} ${strong ? styles.rhythmDayOn : ''}`}>{day.name}</span>
            </div>
          )
        })}
      </div>

      <div className={styles.note}>
        {rhythm.strongest.length === 0 ? (
          'No reading in the last 30 days yet.'
        ) : (
          <>
            Strongest on {name(rhythm.strongest[0])}
            {rhythm.strongest[1] !== undefined && <> and {name(rhythm.strongest[1])}</>}.
            {rhythm.weakest !== undefined && <> The weakest day is {name(rhythm.weakest)}.</>}
          </>
        )}
      </div>
    </div>
  )
}
