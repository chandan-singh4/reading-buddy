import { useCallback, useEffect, useMemo, useState } from 'react'

import BooksTimeChart, { type FinishedBook } from '../stats/BooksTimeChart.tsx'
import WeekdayRhythm from '../stats/WeekdayRhythm.tsx'
import { genreMinutes, personalBests, weekdayRhythm, yearSummary } from '../stats/bests.ts'
import GenreBars from '../stats/GenreBars.tsx'
import PeriodGoalCard from '../stats/PeriodGoalCard.tsx'
import Spectrum from '../stats/Spectrum.tsx'
import Heatmap from '../stats/Heatmap.tsx'
import RangeCalendar from '../stats/RangeCalendar.tsx'
import { circadianOf } from '../stats/circadian.ts'
import { booksFinished, goalFor } from '../stats/goal.ts'
import { loadStats } from '../stats/load.ts'
import { sessionStore } from '../stats/sessions.ts'
import { dayKey } from '../stats/sessions.ts'
import {
  heatmapOf,
  splitTime,
  spanDays,
  summariseAll,
  summarisePeriod,
  weekOf,
  type StatsSources,
} from '../stats/gather.ts'
import {
  customPeriod,
  addDays,
  periodOf,
  previousPeriod,
  startOfDay,
  type Period,
  type Scope,
} from '../stats/period.ts'
import styles from '../stats/stats.module.css'

/**
 * The Statistics screen, built from `design-inspiration/reading-buddy-stats.html`.
 *
 * ## What the scope toggle does and does not touch
 *
 * It drives three cards: the period summary, the Veda card and the chart. It
 * deliberately does not touch the streak, the heatmap or the genres — those
 * three answer questions about a habit and a shelf, and "this week" is not a
 * sensible slice of either. That separation is the whole information design of
 * the screen, so the two `useMemo`s below are split along exactly that line.
 *
 * ## Everything is read once
 *
 * One load, then all the arithmetic happens in memory as the toggle moves. The
 * alternative — a query per scope change — would put a database round trip
 * behind a segmented control, and a segmented control has to feel instant.
 *
 * The screen is deliberately loud in a way the old one refused to be. That was
 * a considered reversal, not an oversight: the earlier build said "no streaks,
 * no pressure" and the reader asked for the streak by name.
 */

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; sources: StatsSources }
  | { status: 'failed'; message: string }

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const WEEKDAYS_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const dayLabel = (d: Date): string => `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`

/** `Saturday, Aug 29`. The day scope names the weekday; no other scope does. */
const weekdayLabel = (d: Date): string => `${WEEKDAYS_LONG[d.getDay()]}, ${dayLabel(d)}`

const SCOPES: { key: Exclude<Scope, 'custom'>; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
]

export default function Stats() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  // Day, not week. The reader opens this screen after reading, and the question
  // they came with is "what did I just do?", not "how was my week?".
  const [scope, setScope] = useState<Scope>('day')
  const [custom, setCustom] = useState<{ start: Date; end: Date } | undefined>()
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [year, setYear] = useState(() => new Date().getFullYear())

  /*
   * "Now" is pinned once, when the screen mounts.
   *
   * A fresh `new Date()` inside a `useMemo` would make the memo lie: it would
   * recompute on every render and return a different answer each time, so the
   * chart's "you are here" dot could move mid-interaction. One moment, held for
   * the visit, is what makes every card on the screen agree with every other.
   */
  const now = useMemo(() => new Date(), [])

  /*
   * Correcting one sitting, from its row in the day's log.
   *
   * It writes and then reloads everything, rather than patching the loaded
   * copy. A day total, a streak, a heatmap shade and a pace all fall out of the
   * same session rows, so a patched copy would have to reproduce every one of
   * those sums by hand and would drift from the screen's own arithmetic the
   * first time either changed.
   */
  const adjustAway = useCallback((sessionId: string, awayMs: number) => {
    void sessionStore
      .setAway(sessionId, awayMs)
      .then(loadStats)
      .then((sources) => {
        setState({ status: 'ready', sources })
      })
      .catch(() => {
        // The row is unchanged and the screen still shows the truth. A failed
        // correction is not worth a message over the reader's statistics.
      })
  }, [])

  useEffect(() => {
    let cancelled = false

    loadStats()
      .then((sources) => {
        if (!cancelled) setState({ status: 'ready', sources })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setState({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
        })
      })

    return () => {
      cancelled = true
    }
  }, [])

  const sources = state.status === 'ready' ? state.sources : undefined

  const allTime = useMemo(
    () => (sources ? summariseAll(sources, now) : undefined),
    [sources, now],
  )

  /*
   * The heatmap's own year, rebuilt only when the year changes. It is not part
   * of `summariseAll` because it is the one thing on this screen with a control
   * of its own — and recomputing every card to move one card would be a waste
   * the reader can feel on a phone.
   */
  const heatmap = useMemo(
    () => (allTime ? heatmapOf(allTime.byDay, year) : []),
    [allTime, year],
  )
  const yearLine = useMemo(() => (allTime ? yearSummary(allTime.byDay, year) : undefined), [allTime, year])

  // The redesign's all-time figures. Like the streak, none of them moves with
  // the scope toggle: a best day is a best day whichever week is on screen.
  const bests = useMemo(() => (allTime ? personalBests(allTime.byDay) : undefined), [allTime])
  const rhythm = useMemo(() => (allTime ? weekdayRhythm(allTime.byDay, now) : undefined), [allTime, now])
  const genreTime = useMemo(
    () => (sources ? genreMinutes(sources.sessions, sources.books) : undefined),
    [sources],
  )

  // The reader's usual hours over the last 30 days — drawn faint behind an
  // empty focus window, so a day not yet started still shows a shape.
  const usualHours = useMemo(() => {
    if (!sources) return undefined
    const to = addDays(startOfDay(now), 1).getTime()
    return circadianOf(sources.sessions, addDays(startOfDay(now), -29).getTime(), to)
  }, [sources, now])

  /*
   * Every year there is anything to show, newest first. The list stops at this
   * year rather than running on: a year with no reading yet is still a year the
   * reader is in, but next year is not a place to look.
   */
  const years = useMemo(() => {
    const thisYear = now.getFullYear()
    const first = allTime?.trackingStart ? Number(allTime.trackingStart.slice(0, 4)) : thisYear
    const out: number[] = []
    for (let y = thisYear; y >= Math.min(first, thisYear); y -= 1) out.push(y)
    return out
  }, [allTime, now])

  /*
   * The seven days the collapsed heatmap shows. It takes the anchor rather
   * than holding one, so the card can keep the reader on the week they were
   * looking at when they fold the year away.
   */
  const weekFor = useCallback(
    (anchor: string | undefined) => {
      if (allTime === undefined) return []
      const on =
        anchor === undefined
          ? now
          : (([y, m, d]) => new Date(Number(y), Number(m) - 1, Number(d)))(anchor.split('-'))
      return weekOf(allTime.byDay, on)
    },
    [allTime, now],
  )

  const period: Period = useMemo(
    () =>
      scope === 'custom' && custom !== undefined
        ? customPeriod(custom.start, custom.end)
        : periodOf(scope === 'custom' ? 'week' : scope, now),
    [scope, custom, now],
  )

  const stats = useMemo(
    () => (sources ? summarisePeriod(sources, period, previousPeriod(period), now) : undefined),
    [sources, period, now],
  )

  /*
   * The goal and the hours move with the toggle, like the rest of the period
   * card — but they are their own memos so a scope change does not recompute
   * the whole summary to redraw one bar.
   */
  const goal = useMemo(
    () => (sources ? goalFor(period, stats?.minutes ?? 0, sources.books) : undefined),
    [sources, period, stats],
  )

  const hours = useMemo(() => {
    if (!sources) return undefined
    const from = period.start.getTime()
    const to = new Date(
      period.through.getFullYear(),
      period.through.getMonth(),
      period.through.getDate() + 1,
    ).getTime()
    // Bounded, not filtered: a sitting that crossed midnight contributes only
    // the hours that fell inside the period.
    return circadianOf(sources.sessions, from, to)
  }, [sources, period])

  // The books finished in the period, each with every minute ever read in it,
  // for the chart's pins and its callout.
  const finished: FinishedBook[] = useMemo(() => {
    if (!sources) return []
    return booksFinished(sources.books, period)
      .map((book) => ({
        title: book.title,
        at: Date.parse(book.finishedAt!),
        minutes: Math.round(
          sources.sessions
            .filter((s) => s.bookId === book.id)
            .reduce((sum, s) => sum + s.activeMs, 0) / 60_000,
        ),
      }))
      .sort((a, b) => a.at - b.at)
  }, [sources, period])

  if (state.status === 'loading') {
    return (
      <div className={styles.shell}>
        <Header />
        <p className={styles.empty}>Loading…</p>
      </div>
    )
  }

  if (state.status === 'failed') {
    return (
      <div className={styles.shell}>
        <Header />
        <div role="alert">
          <p>Couldn’t load your stats.</p>
          <p className={styles.empty}>{state.message}</p>
        </div>
      </div>
    )
  }

  if (allTime === undefined || stats === undefined) return null

  const trackingStart =
    allTime.trackingStart === undefined
      ? undefined
      : // `YYYY-MM-DD` split by hand: `new Date('2026-08-28')` parses as UTC and
        // lands on the 27th for anyone west of London.
        (([y, m, d]) => new Date(Number(y), Number(m) - 1, Number(d)))(
          allTime.trackingStart.split('-'),
        )

  const time = splitTime(stats.minutes)

  return (
    <div className={styles.shell}>
      <Header />

      {/* 1 — Streak and personal bests. Independent of the toggle. */}
      <div className={styles.card}>
        <div className={styles.streak}>
          <div className={styles.flame} aria-hidden="true">
            <FlameIcon />
          </div>
          <div>
            <div className={styles.streakN}>
              <span className={styles.num}>{allTime.streak.current}</span>{' '}
              day{allTime.streak.current === 1 ? '' : 's'} streak
            </div>
            <div className={styles.streakT}>
              You’ve read <b className={styles.num}>{allTime.streak.daysOfLast30}</b> of the last 30
              days ({Math.round((allTime.streak.daysOfLast30 / 30) * 100)}%).
            </div>
          </div>
        </div>
        {bests !== undefined && (
          <div className={styles.bests}>
            <div className={styles.best}>
              <div className={styles.bestN}>
                {bests.longestStreak} day{bests.longestStreak === 1 ? '' : 's'}
              </div>
              <div className={styles.bestT}>Longest streak</div>
            </div>
            <div className={styles.best}>
              <div className={styles.bestN}>{shortTime(bests.bestDay)}</div>
              <div className={styles.bestT}>Best day</div>
            </div>
            <div className={styles.best}>
              <div className={styles.bestN}>{shortTime(bests.bestWeek)}</div>
              <div className={styles.bestT}>Best week</div>
            </div>
          </div>
        )}
      </div>

      {/* 2 — Heatmap. Independent of the toggle. */}
      <Heatmap
        days={heatmap}
        today={dayKey(now)}
        trackingStart={allTime.trackingStart}
        log={allTime.log}
        year={year}
        years={years}
        onYear={setYear}
        onAdjust={adjustAway}
        weekFor={weekFor}
        summary={yearLine}
      />

      {/* 3 — Scope */}
      <div className={styles.divide}>
        <span>A closer look</span>
      </div>

      <div className={styles.scope}>
        <div className={styles.seg} role="group" aria-label="Period">
          {SCOPES.map((option) => (
            <button
              type="button"
              key={option.key}
              className={scope === option.key ? styles.segOn : undefined}
              aria-pressed={scope === option.key}
              onClick={() => setScope(option.key)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`${styles.calBtn} ${scope === 'custom' ? styles.calBtnOn : ''}`}
          aria-label="Custom range"
          // Nothing to pick before anything was recorded — the window would be
          // empty, and an empty calendar is a puzzle, not a control.
          disabled={trackingStart === undefined}
          onClick={() => setCalendarOpen(true)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
            <path d="M3 9h18M8 2.5v4M16 2.5v4" />
          </svg>
        </button>
      </div>

      <div className={styles.rangeLine}>{rangeLine(period)}</div>

      {/* 4 — Period summary */}
      <div className={`${styles.card} ${styles.hero}`}>
        <div className={styles.big}>
          {time.hours > 0 && (
            <>
              {time.hours}
              <span className={styles.unit}>h</span>{' '}
            </>
          )}
          {time.minutes}
          <span className={styles.unit}>m</span>
        </div>
        <div className={styles.sub}>
          {stats.minutes > 0 && <>reading · </>}
          <span
            className={`${styles.delta} ${
              stats.minutes > 0 && (stats.previousMinutes ?? 0) > 0 && stats.minutes >= stats.previousMinutes!
                ? styles.up
                : ''
            }`}
          >
            {deltaLine(period, stats.minutes, stats.previousMinutes)}
          </span>
        </div>
        <div className={styles.trio}>
          <div className={styles.trioCell}>
            <div className={styles.trioN}>{stats.sessions}</div>
            <div className={styles.trioT}>sessions</div>
          </div>
          <div className={styles.trioCell}>
            <div className={styles.trioN}>{shortTime(stats.averageSession)}</div>
            <div className={styles.trioT}>avg session</div>
          </div>
          <div className={styles.trioCell}>
            <div className={styles.trioN}>{shortTime(stats.longestSession)}</div>
            <div className={styles.trioT}>longest</div>
          </div>
        </div>

        {/* The target this period is measured against. A custom range has none,
            because the reader invented the window — see `goal.ts`. */}
        {goal !== undefined && <PeriodGoalCard goal={goal} />}

        {/* When in the day the reading happened. */}
        {hours !== undefined && (
          <Spectrum data={hours} usual={period.scope === 'day' ? usualHours : undefined} />
        )}
      </div>

      {/* 5 — Veda */}
      <div className={`${styles.card} ${styles.veda}`}>
        <div className={styles.cardTop}>
          <div className={styles.cardLabel}>With Veda · this period</div>
          {/* Study depth: the share of the period's reading time spent with
              Veda. A dash, not 0%, when there was no reading to divide. */}
          <span className={styles.vedaBadge}>
            Study depth: {stats.minutes > 0 ? `${Math.min(100, Math.round((stats.vedaMinutes / stats.minutes) * 100))}%` : '—'}
          </span>
        </div>

        {/* One figure, not two. "Answers from Veda" sat here and was the same
            number as the questions on every real day, because a reply follows a
            question — a second tile reporting the first tile's fact. */}
        <div className={styles.qa}>
          <div className={styles.qaCell}>
            <div className={styles.qaN}>{stats.questions}</div>
            <div className={styles.qaT}>
              question{stats.questions === 1 ? '' : 's'} asked &amp; answered
            </div>
          </div>
          <div className={styles.qaSide}>
            <div className={styles.qaSideN}>
              {stats.minutes > 0 ? `${(Math.round((stats.highlights / (stats.minutes / 60)) * 10) / 10).toFixed(1)} / hr` : '—'}
            </div>
            <div className={styles.qaT}>highlights / hr</div>
          </div>
        </div>

        <div className={styles.depthLabel}>
          <span>
            {stats.chats} chat{stats.chats === 1 ? '' : 's'}
          </span>
          <span>chat depth</span>
        </div>
        <div className={styles.depthBar} aria-hidden="true">
          <i
            className={styles.depthSingle}
            style={{ width: stats.chats === 0 ? 0 : `${(stats.singleChats / stats.chats) * 100}%` }}
          />
          <i
            className={styles.depthDeep}
            style={{ width: stats.chats === 0 ? 0 : `${(stats.deepChats / stats.chats) * 100}%` }}
          />
        </div>
        <div className={styles.depthKey}>
          <span>
            <span className={styles.dot} style={{ background: 'var(--veda-lite)' }} />
            <b>{stats.singleChats}</b> single Q&amp;A
          </span>
          <span>
            <span className={styles.dot} style={{ background: 'var(--veda)' }} />
            <b>{stats.deepChats}</b> went deeper
          </span>
        </div>

        <div className={styles.vedaGrid}>
          <div>
            <div className={styles.vstatN}>{stats.concepts}</div>
            <div className={styles.vstatT}>concepts explored</div>
          </div>
          <div>
            <div className={styles.vstatN}>{stats.passages}</div>
            <div className={styles.vstatT}>passages explained</div>
          </div>
          <div>
            {/* Not the reference's "explain-backs done". That counted only the
                replies to Veda's own Socratic probes, which are rare — so the
                tile read zero on days full of conversation and taught the
                reader to distrust the card. */}
            <div className={styles.vstatN}>{stats.chaptersSummarised}</div>
            <div className={styles.vstatT}>chapters summarised</div>
          </div>
          <div>
            {/* Not the reference's "revision flags cleared" — nothing in the app
                sets or clears one. These are the tags Veda wrote when it
                summarised a chapter, which is what the reader takes to Obsidian. */}
            <div className={styles.vstatN}>{stats.tags}</div>
            <div className={styles.vstatT}>tags created</div>
          </div>
        </div>

        <div className={styles.vedaLine}>{vedaLine(stats)}</div>
      </div>

      {/* 6 — Books & time */}
      <BooksTimeChart points={stats.chart} suffix={chartSuffix(period)} now={now} finished={finished} />

      {/* 7 — The weekday rhythm. Independent of the toggle. */}
      {rhythm !== undefined && <WeekdayRhythm rhythm={rhythm} />}

      {/* 8 — Genres. Independent of the toggle. */}
      <GenreBars
        genres={allTime.genres}
        books={allTime.readBooks}
        uncounted={allTime.uncountedGenres}
        fiction={allTime.fiction}
        nonfiction={allTime.nonfiction}
        minutes={genreTime}
      />

      {calendarOpen && trackingStart !== undefined && (
        <RangeCalendar
          trackingStart={trackingStart}
          today={now}
          onCancel={() => setCalendarOpen(false)}
          onApply={(start, end) => {
            setCustom({ start, end })
            setScope('custom')
            setCalendarOpen(false)
          }}
        />
      )}
    </div>
  )
}

function Header() {
  return (
    // A plain div, not a <header>: `AppShell` already provides the page's
    // banner landmark, and a second one is a screen reader announcing two
    // headers for one screen.
    <div className={styles.header}>
      {/* No kicker. The app's name is already in the bar directly above this,
          and printing it twice makes the reader read it twice. */}
      <h1 className={styles.h1}>Statistics</h1>
    </div>
  )
}

/** `1h 12m`, or `47m`. The trio and the chart both want the compact form. */
function shortTime(minutes: number): string {
  const { hours, minutes: rest } = splitTime(minutes)
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`
}

function rangeLine(period: Period) {
  switch (period.scope) {
    case 'day':
      return (
        <>
          Today · <b>{weekdayLabel(period.start)}</b>
        </>
      )
    case 'week':
      return (
        <>
          This week · <b>{`${dayLabel(period.start)} – ${period.end.getDate()}`}</b>
        </>
      )
    case 'month':
      return (
        <>
          {MONTHS_LONG[period.start.getMonth()]} · <b>{`1 – ${period.through.getDate()}`}</b>
        </>
      )
    case 'year':
      return (
        <>
          {period.start.getFullYear()} · <b>year to date</b>
        </>
      )
    case 'custom':
      return (
        <>
          Custom · <b>{`${dayLabel(period.start)} – ${dayLabel(period.end)}`}</b>
        </>
      )
  }
}

/**
 * The line under the hero number.
 *
 * Exact time, not a percentage: "+18h 39m vs November". A percentage swings
 * wildly on small numbers, and "↓ 100% vs yesterday" at nine in the morning
 * reads as a failure when the day has not started. A day with nothing read yet
 * says so calmly, with yesterday's figure for reference.
 *
 * A custom range gets "over N days", because there is no honest previous
 * period for a hand-picked window.
 */
function deltaLine(period: Period, minutes: number, previous: number | undefined): string {
  if (period.scope === 'custom') {
    const days = spanDays(period)
    return `over ${days} day${days === 1 ? '' : 's'}`
  }

  const against =
    period.scope === 'day'
      ? 'yesterday'
      : period.scope === 'week'
        ? 'last week'
        : period.scope === 'month'
          ? MONTHS_LONG[(period.start.getMonth() + 11) % 12]
          : String(period.start.getFullYear() - 1)

  if (minutes === 0) {
    const label = against.charAt(0).toUpperCase() + against.slice(1)
    return previous !== undefined && previous > 0
      ? `Not started yet · ${label}: ${shortTime(previous)}`
      : 'Not started yet'
  }
  if (previous === undefined || previous === 0) return `nothing read ${period.scope === 'day' || period.scope === 'week' ? against : `in ${against}`}`
  const gap = minutes - previous
  return `${gap >= 0 ? '+' : '−'}${shortTime(Math.abs(gap))} vs ${against}`
}

/** The Veda card's one-line takeaway for the period. */
function vedaLine(stats: {
  questions: number
  chats: number
  deepChats: number
  vedaMinutes: number
  chaptersSummarised: number
}): string {
  if (stats.questions === 0 && stats.chaptersSummarised === 0) {
    return 'Ask Veda a question while you read, and this card tracks how deep you went.'
  }
  const parts: string[] = []
  if (stats.chats > 0) {
    const deep = Math.round((stats.deepChats / stats.chats) * 100)
    parts.push(
      stats.vedaMinutes > 0
        ? `${shortTime(stats.vedaMinutes)} with Veda across ${stats.chats} chat${stats.chats === 1 ? '' : 's'}`
        : `${stats.chats} chat${stats.chats === 1 ? '' : 's'} with Veda`,
    )
    if (stats.deepChats > 0) parts.push(`${deep}% went deeper than one question`)
  }
  if (stats.chaptersSummarised > 0) {
    parts.push(`${stats.chaptersSummarised} chapter${stats.chaptersSummarised === 1 ? '' : 's'} summarised`)
  }
  return `${parts.join(' · ')}.`
}

/** The streak's flame, drawn rather than an emoji so it takes the accent. */
function FlameIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.9 2.3c.3 2.5-.8 4.4-2.3 5.9-1.4 1.4-2.6 2.8-2.6 5.1 0 2.5 2 4.5 4.5 4.5s4.5-2 4.5-4.5c0-1.9-.9-3.6-2.3-4.9-.2 1.2-.8 2.1-1.6 2.7.5-2.6.5-5.6-.2-8.8zM12 22c-4.4 0-8-3.4-8-7.8 0-3.3 1.9-5.8 3.9-7.9 1.6-1.7 3.1-3.3 3.2-5.6 0-.5.6-.8 1-.5 3.6 2.4 7.9 6.6 7.9 13.8 0 4.5-3.6 8-8 8z" />
    </svg>
  )
}

function chartSuffix(period: Period): string {
  switch (period.scope) {
    case 'day':
      return 'today'
    case 'week':
      return 'this week'
    case 'month':
      return MONTHS_LONG[period.start.getMonth()]
    case 'year':
      return String(period.start.getFullYear())
    case 'custom':
      return `${dayLabel(period.start)}–${dayLabel(period.end)}`
  }
}
