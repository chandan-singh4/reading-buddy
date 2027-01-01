import { useEffect, useRef, useState, type MouseEvent } from 'react'

import DayLog, { type Adjust } from './DayLog.tsx'
import type { DayActivity, HeatDay } from './gather.ts'
import styles from './stats.module.css'

/**
 * One calendar year, one square per day, shaded by how long you read.
 *
 * Independent of the scope toggle by design: a year of days is the one view on
 * this screen that shows a *habit* rather than a total, and slicing it to "this
 * week" would leave seven squares and no habit. The year picker at the top
 * right is its own control for that reason — it moves this card and nothing
 * else on the screen.
 *
 * The grid is columns of weeks, not rows of days, because that is the shape
 * that fits a phone: 53 columns scroll sideways, 53 rows would not fit at all.
 *
 * ## Two sizes
 *
 * It opens as one week: seven squares, no scrolling, no controls. That is the
 * answer to "how am I doing?", and it costs the screen one line instead of a
 * third of it. Tapping it opens the year, with the picker and the key.
 *
 * Collapsing again keeps the reader's place. If a day is selected, the strip
 * shows *that* day's week rather than snapping back to this one — the year is
 * a way to travel, and a card should not undo the journey when it shrinks.
 */

const CELL = 13
const GAP = 3
/** One column's full width — what the month labels are measured against. */
const COLUMN = CELL + GAP

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const LEVEL_CLASS = ['', styles.l1, styles.l2, styles.l3, styles.l4] as const

/** Monday first, to match the grid's own rows. */
const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** `45m`, `1h`, `2h`: the compact time inside a week square. */
function squareTime(minutes: number): string {
  if (minutes <= 0) return '—'
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h` : `${minutes}m`
}

/** `1h 56m`, or `47m`. */
function duration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

/** `2026-08-28` to `Aug 28` without going near a timezone. */
function label(day: string): string {
  const [, month, date] = day.split('-')
  return `${MONTHS[Number(month) - 1]} ${Number(date)}`
}

export default function Heatmap({
  days,
  today,
  trackingStart,
  log,
  year,
  years,
  onYear,
  onAdjust,
  weekFor,
  summary,
}: {
  days: readonly HeatDay[]
  today: string
  trackingStart: string | undefined
  /** Every day's reading, grouped by book. A tapped square opens its day. */
  log: ReadonlyMap<string, DayActivity>
  year: number
  /** Every year there is anything to show, newest first. */
  years: readonly number[]
  onYear: (year: number) => void
  /** Passed straight to the day's log, which is where a sitting is corrected. */
  onAdjust?: Adjust
  /** The seven days around a chosen day, or around today when none is chosen. */
  weekFor: (anchor: string | undefined) => readonly HeatDay[]
  /** The open year's line: days read, and the longest run inside the year. */
  summary?: { activeDays: number; longestStreak: number }
}) {
  /*
   * The *key* of the tapped day, not the day itself. Correcting a sitting in
   * the log below rewrites the day it belongs to, and a copy taken at the
   * moment of the tap would go on reporting the old figure under a log that had
   * already changed. The key is stable; the reading is looked up fresh.
   */
  const [pickedDay, setPickedDay] = useState<string | undefined>()
  const [open, setOpen] = useState(false)
  const week = weekFor(pickedDay)
  // The week strip can reach past the year on screen (the week of January 1),
  // so a day picked there is found in the week as well as in the year.
  const picked =
    pickedDay === undefined
      ? undefined
      : (days.find((d) => d.day === pickedDay) ?? week.find((d) => d.day === pickedDay))
  const scroller = useRef<HTMLDivElement>(null)

  /*
   * The current year opens scrolled to today, which is near the right. A past
   * year opens at January, because all of it is behind us and the beginning is
   * where a finished year is read from.
   */
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollLeft = today.startsWith(String(year)) ? el.scrollWidth : 0
    // `open` is a dependency because the scroller does not exist while the card
    // is collapsed: the year has to find today the moment it is unfolded.
  }, [days.length, year, today, open])

  // The picked day belongs to the year that was on screen when it was tapped.
  useEffect(() => setPickedDay(undefined), [year])

  // Whole weeks, Monday at the top. `heatmapOf` guarantees the first day is a
  // Monday, so no column is ever ragged.
  const weeks: HeatDay[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))

  // A month label sits over the first week that falls in it, and is exactly as
  // wide as the run of weeks it owns — so a short month cannot push the next
  // label off its own column.
  const marks: { at: number; name: string }[] = []
  let lastMonth = ''
  weeks.forEach((week, index) => {
    const month = week[0].day.slice(0, 7)
    if (month !== lastMonth) {
      marks.push({ at: index, name: MONTHS[Number(month.slice(5)) - 1] })
      lastMonth = month
    }
  })

  /*
   * The grid starts on the Monday before January 1, so the first column can
   * still belong to December. One column is too narrow for a label, and "Dec"
   * printed there collides with "Jan". The days stay; only the label goes.
   */
  if (marks.length > 1 && marks[1].at < 2) {
    marks[1].at = 0
    marks.shift()
  }

  /*
   * A tap on the card that is not a tap on a control clears the selection, and
   * the day's log goes with it. Nothing else on this screen stays selected for
   * ever, and a card that will not let go of a day quietly costs the reader the
   * rest of the screen.
   */
  const clearIfBackground = (event: MouseEvent<HTMLDivElement>): void => {
    if (!(event.target as HTMLElement).closest('button, select')) setPickedDay(undefined)
  }

  return (
    <div className={styles.card} onClick={clearIfBackground}>
      <div className={styles.hmTop}>
        <div className={styles.hmHead}>
          <div className={styles.cardLabel}>{open ? 'Days you read' : 'This week'}</div>
          {open && summary !== undefined && (
            <div className={styles.hmSummary}>
              <b>{summary.activeDays}</b> active day{summary.activeDays === 1 ? '' : 's'} · Best{' '}
              <b>{summary.longestStreak}d</b>
            </div>
          )}
        </div>
        {!open && (
          <button
            type="button"
            className={styles.hmExpand}
            aria-label="Show the whole year"
            aria-expanded={false}
            onClick={() => setOpen(true)}
          >
            Expand year ▾
          </button>
        )}
        {open && (
          <>
            {/* A native select: on a phone this is the system's own year wheel,
                which is better than anything drawn here and already accessible. */}
            <select
              className={styles.hmYear}
              aria-label="Year"
              value={year}
              onChange={(event) => onYear(Number(event.target.value))}
            >
              {years.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={styles.hmFold}
              aria-label="Show this week only"
              aria-expanded={true}
              onClick={() => setOpen(false)}
            >
              ⌃
            </button>
          </>
        )}
      </div>

      {!open && (
        <>
          <div className={styles.hmWeekStrip}>
            {week.map((day, i) => {
              const ahead = day.day > today
              return (
                <button
                  type="button"
                  className={styles.hmWeekDay}
                  key={day.day}
                  disabled={ahead}
                  aria-pressed={picked?.day === day.day}
                  aria-label={`${label(day.day)}, ${ahead ? 'still to come' : `${day.minutes} minutes`}`}
                  onClick={() => setPickedDay(pickedDay === day.day ? undefined : day.day)}
                >
                  <span className={`${styles.hmDow} ${day.day === today ? styles.hmDowToday : ''}`} aria-hidden="true">
                    {DOW[i]}
                  </span>
                  <span
                    className={[
                      styles.cell,
                      styles.hmSquare,
                      LEVEL_CLASS[day.level],
                      ahead ? styles.ahead : '',
                      picked?.day === day.day ? styles.cellOn : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-hidden="true"
                  >
                    {ahead ? '' : squareTime(day.minutes)}
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}

      {open && (
        <>
      <div className={styles.hmScroll} ref={scroller}>
        <div className={styles.hmGrid}>
          <div className={styles.hmMonths} aria-hidden="true">
            {marks.map((mark, i) => (
              <span
                key={mark.at}
                style={{ width: ((marks[i + 1]?.at ?? weeks.length) - mark.at) * COLUMN }}
              >
                {mark.name}
              </span>
            ))}
          </div>

          <div className={styles.hmBody}>
            {/* Only three of the seven are labelled, as the reference has it —
                seven stacked labels at 10px is noise, not a key. */}
            <div className={styles.hmDays} aria-hidden="true">
              <span>M</span>
              <span />
              <span>W</span>
              <span />
              <span>F</span>
              <span />
              <span />
            </div>

            <div className={styles.hmWeeks}>
              {weeks.map((week) => (
                <div className={styles.hmWeek} key={week[0].day}>
                  {week.map((day) => {
                    const ahead = day.day > today
                    const untracked = trackingStart === undefined || day.day < trackingStart
                    const className = [
                      styles.cell,
                      LEVEL_CLASS[day.level],
                      ahead ? styles.ahead : '',
                      !ahead && untracked ? styles.untracked : '',
                      picked?.day === day.day ? styles.cellOn : '',
                    ]
                      .filter(Boolean)
                      .join(' ')

                    return (
                      <button
                        type="button"
                        key={day.day}
                        className={className}
                        disabled={ahead || untracked}
                        aria-label={`${label(day.day)}, ${day.minutes} minutes`}
                        // Tapping the chosen day again lets it go.
                        onClick={() => setPickedDay(pickedDay === day.day ? undefined : day.day)}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Directly under the grid it explains. It used to sit after the day's
          log, so tapping a square pushed the key hundreds of pixels away from
          the squares whose colours it was there to name. */}
      <div className={styles.hmLegend} aria-hidden="true">
        Less
        {/* Four swatches, not five. The blank square is not a shade — it is the
            absence of one — so putting it in the key implied a day of no
            reading was the lightest band rather than no band at all. */}
        <span className={`${styles.cell} ${styles.l1}`} />
        <span className={`${styles.cell} ${styles.l2}`} />
        <span className={`${styles.cell} ${styles.l3}`} />
        <span className={`${styles.cell} ${styles.l4}`} />
        More
      </div>

      <div className={styles.cap}>One shade an hour, to 3h+.</div>
        </>
      )}

      {/* `aria-live` because the tip is the only place a tapped square reports
          itself, and a tap that says nothing aloud is a tap that did nothing. */}
      <div className={styles.hmTip} aria-live="polite">
        {(() => {
          // Closed, the line always reports a day: the picked one, or today.
          const shown = picked ?? (open ? undefined : week.find((d) => d.day === today))
          if (shown === undefined) return 'Tap a square to see that day.'
          const first = log.get(shown.day)?.books[0]?.bookTitle
          return (
            <>
              <b>{label(shown.day)}</b>
              {shown.minutes > 0
                ? ` — ${duration(shown.minutes)}${first ? ` · ${first}` : ''}`
                : shown.day === today
                  ? ' — no reading yet today'
                  : ' — no reading'}
            </>
          )
        })()}
      </div>

      {/* The day itself, told as a commit log — the reader's own analogy. It
          sits outside the tip because the tip is one live line for a screen
          reader, and a whole day announced on every tap is not a tip. */}
      {picked !== undefined && <DayLog day={log.get(picked.day)} onAdjust={onAdjust} />}

    </div>
  )
}
