/**
 * The journal home — every thought the reader has spoken, newest first
 * (WP-61), in the "Elevated Paper" design of 2026-12-31.
 *
 * One stream, seen four ways: Feed (paper cards), Index (one line each),
 * Calendar (a month) and Notebooks (saved filters and tags, WP-64).
 * `decisions.md` settled that a notebook is a saved filter over this one
 * list, not a store of its own, and every view here is exactly that —
 * `journal/filters.ts` narrows the same rows for all four.
 *
 * The view, the day and the group live in the URL, not in state, so Back from
 * an entry lands where the reader left rather than on a reset Feed. Written
 * with `replace`, so switching views does not fill the history with stops.
 *
 * Outside `AppShell`, like the reading screen, and not a fifth tab in the swipe
 * row. The journal is half the app rather than a sibling of Settings. It wears
 * its own palette (`journal/surface.ts`), and the reader's theme is untouched.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import {
  applyFilter,
  daysWithEntries,
  inPeriod,
  localDay,
  monthsOfYear,
  needsReply,
  periodOf,
  shiftPeriod,
  tagCounts,
  weeksOfMonth,
  type Period,
  type PeriodKind,
} from '../journal/filters.ts'
import { FeedCard, IndexRow } from '../journal/home/Cards.tsx'
import { CloseIcon, SearchIcon } from '../journal/home/Icons.tsx'
import IndexPeriod from '../journal/home/IndexPeriod.tsx'
import PeriodRecap from '../journal/home/PeriodRecap.tsx'
import PeriodTiles from '../journal/home/PeriodTiles.tsx'
import { useSwipe } from '../journal/home/useSwipe.ts'
import MonthCalendar from '../journal/home/MonthCalendar.tsx'
import SpeakDock from '../journal/home/SpeakDock.tsx'
import NotebookEditor, { type NotebookDraft } from '../journal/home/NotebookEditor.tsx'
import NotebooksGrid from '../journal/home/NotebooksGrid.tsx'
import TopBar from '../journal/home/TopBar.tsx'
import WeekStrip from '../journal/home/WeekStrip.tsx'
import home from '../journal/home/home.module.css'
import SpeakSheet from '../journal/SpeakSheet.tsx'
import { SURFACE_LABELS, useJournalSurface } from '../journal/surface.ts'
import { entryStore, notebookStore, type StoredEntry, type StoredNotebook } from '../storage/index.ts'
import journal from './Journal.module.css'

const VIEWS = [
  { id: 'feed', label: 'Feed' },
  { id: 'index', label: 'Index' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'notebooks', label: 'Notebooks' },
] as const
type View = (typeof VIEWS)[number]['id']

const WEEK_KEY = 'rb.journal.weekStrip'
const LAST_PAGE_KEY = 'rb.journal.lastPage'

export default function Journal() {
  const [entries, setEntries] = useState<StoredEntry[] | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [surface, cycleSurface] = useJournalSurface()
  const [address, setParams] = useSearchParams()

  /*
   * The journal reopens on the page the reader left: the view, and the week,
   * month, day or group inside it. Every way back in is a bare `/journal`
   * (the front door, the ☰, the entry's back link), so a bare address means
   * "where I was". An address that names a page still wins.
   *
   * The saved page is drawn from the first frame, so the Feed never flashes
   * before it, and written into the address just after: the router ignores a
   * navigation made before its own effects have run.
   */
  const [saved] = useState(() => (address.toString() === '' ? readText(LAST_PAGE_KEY) : null))
  const arriving = useRef(Boolean(saved))
  const params = arriving.current && address.toString() === '' ? new URLSearchParams(saved ?? '') : address
  useEffect(() => {
    if (saved) setParams(new URLSearchParams(saved), { replace: true })
    // Once, on arrival.
  }, [])
  useEffect(() => {
    const page = address.toString()
    // Until the saved page reaches the address, the bare one is not the
    // reader's choice, and saving it would wipe the page they left.
    if (arriving.current) {
      if (page === '') return
      arriving.current = false
    }
    writeText(LAST_PAGE_KEY, page)
  }, [address])
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [weekOpen, setWeekOpen] = useState(() => readFlag(WEEK_KEY, true))
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  // `themes` is what the Notebooks view was called before WP-64; a saved page
  // from then still opens it.
  const viewParam = params.get('view') === 'themes' ? 'notebooks' : params.get('view')
  const view: View = VIEWS.some((v) => v.id === viewParam) ? (viewParam as View) : 'feed'
  const day = params.get('day') ?? undefined
  const tag = params.get('tag') ?? undefined
  const waitingOnly = params.get('need') === 'reply'
  const [notebooks, setNotebooks] = useState<StoredNotebook[]>([])
  const [editing, setEditing] = useState<StoredNotebook | 'new' | null>(null)
  // A notebook that was deleted since the address was saved filters nothing.
  const notebook = notebooks.find((n) => n.id === params.get('nb'))
  // The Index pages through the stream a week, a month or a year at a time.
  // `at` is any day inside the page; absent, the page that holds today.
  const byParam = params.get('by')
  const by: PeriodKind = byParam === 'month' || byParam === 'year' ? byParam : 'week'
  const at = params.get('at') ?? undefined

  const [month, setMonth] = useState(() => (day ? new Date(`${day}T12:00:00`) : new Date()))

  useEffect(() => {
    let cancelled = false
    void entryStore.listEntries().then((rows) => {
      if (!cancelled) setEntries(rows)
    })
    void notebookStore.listNotebooks().then((rows) => {
      if (!cancelled) setNotebooks(rows)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  // Put the new row straight on the list rather than re-reading the table. The
  // sheet already handed it over, and a second read would make the entry appear
  // a beat after the sheet dropped.
  const onSaved = useCallback((entry: StoredEntry) => {
    setEntries((rows) => [entry, ...(rows ?? [])])
  }, [])

  const update = useCallback(
    (patch: Record<string, string | undefined>) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          for (const [key, value] of Object.entries(patch)) {
            if (value === undefined) next.delete(key)
            else next.set(key, value)
          }
          if (next.get('view') === 'feed') next.delete('view')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const pickDay = (key: string) => update({ day: day === key ? undefined : key })

  const all = useMemo(() => entries ?? [], [entries])
  const marked = useMemo(() => daysWithEntries(all), [all])
  const shown = useMemo(
    () => applyFilter(all, { day, tag, anyTags: notebook?.tags, needsReply: waitingOnly, query }),
    [all, day, tag, notebook, waitingOnly, query],
  )

  const today = new Date()
  const period = periodOf(by, at ? new Date(`${at}T12:00:00`) : today)
  const currentPeriod = periodOf(by, today)
  // The day from the week strip belongs to the Feed; the Index has its own page.
  const filtered = useMemo(
    () => applyFilter(all, { tag, anyTags: notebook?.tags, needsReply: waitingOnly, query }),
    [all, tag, notebook, waitingOnly, query],
  )
  const periodStart = period.start.getTime()
  const indexRows = useMemo(
    () => filtered.filter((e) => inPeriod(e, period)),
    // `period` is a new object every render; its kind and start identify it.
    [filtered, by, periodStart],
  )
  // The recap reads the whole period, whatever filter is on: it is a recap of
  // the period, and it is kept per period.
  const periodAll = useMemo(
    () => all.filter((e) => inPeriod(e, period)),
    [all, by, periodStart],
  )
  const showPeriod = (kind: PeriodKind, start?: Date) => {
    const now = start && periodOf(kind, today).start.getTime() === periodOf(kind, start).start.getTime()
    update({ by: kind === 'week' ? undefined : kind, at: start && !now ? localDay(start) : undefined })
  }
  const shift = (steps: number) => {
    const next: Period = shiftPeriod(period, steps)
    if (next.start > today) return
    showPeriod(by, next.start)
  }
  const swipe = useSwipe((direction) => shift(direction === 'left' ? 1 : -1))

  const monthKey = localDay(month).slice(0, 7)
  const inMonth = useMemo(() => all.filter((e) => localDay(e.at).startsWith(monthKey)), [all, monthKey])
  const calendarRows = day ? shown : shown.filter((e) => localDay(e.at).startsWith(monthKey))

  const knownTags = useMemo(() => tagCounts(all).map(({ tag: t }) => t), [all])

  const say = (words: string) => {
    setToast(words)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2000)
  }

  const saveNotebook = async (draft: NotebookDraft) => {
    const saved = await notebookStore.saveNotebook(draft)
    setNotebooks(await notebookStore.listNotebooks())
    setEditing(null)
    return saved
  }

  /** A tag filter, kept as a notebook of that one tag, and opened as one. */
  const keepAsNotebook = async (t: string) => {
    const saved = await saveNotebook({ name: t, tags: [t] })
    update({ tag: undefined, nb: saved.id })
    say(`Notebook saved: ${saved.name}`)
  }

  const onCycle = () => {
    const next = cycleSurface()
    say(`Palette: ${SURFACE_LABELS[next]}`)
  }

  const closeSearch = () => {
    setSearchOpen(false)
    setQuery('')
  }

  const toggleWeek = () => {
    setWeekOpen((open) => {
      writeFlag(WEEK_KEY, !open)
      return !open
    })
  }

  const empty = entries !== null && entries.length === 0
  const nothingMatches = !empty && entries !== null && shown.length === 0

  return (
    <div className={`${journal.page} ${journal.home}`}>
      <header className={journal.head}>
        <TopBar
          searchOpen={searchOpen}
          onToggleSearch={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
          surface={surface}
          onCycleSurface={onCycle}
        />
        <h1 className={home.title}>Journal</h1>
        <p className={home.lede}>Speak a thought. The words are yours and they stay.</p>

        <div className={home.views} role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={home.view}
              aria-pressed={view === v.id}
              onClick={() => update({ view: v.id })}
            >
              {v.label}
            </button>
          ))}
        </div>

        {searchOpen && (
          <div className={home.search}>
            <SearchIcon />
            <input
              type="search"
              className={home.searchInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closeSearch()
              }}
              placeholder="Search thoughts, people, tags…"
              aria-label="Search entries"
              autoFocus
            />
            {query && (
              <button type="button" className={home.iconButton} onClick={() => setQuery('')} aria-label="Clear search">
                <CloseIcon />
              </button>
            )}
          </div>
        )}
      </header>

      {view === 'feed' && (
        <WeekStrip open={weekOpen} onToggle={toggleWeek} marked={marked} selected={day} onPick={pickDay} />
      )}

      {view !== 'calendar' && view !== 'notebooks' && ((view === 'feed' && day) || tag || notebook || waitingOnly) && (
        <div className={home.chips}>
          <span>Filtered:</span>
          {view === 'feed' && day && (
            <button type="button" className={home.chip} onClick={() => update({ day: undefined })} aria-label="Clear the day">
              {new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
              <CloseIcon />
            </button>
          )}
          {notebook && (
            <button type="button" className={home.chip} onClick={() => update({ nb: undefined })} aria-label={`Close the notebook ${notebook.name}`}>
              {notebook.name}
              <CloseIcon />
            </button>
          )}
          {tag && (
            <button type="button" className={home.chip} onClick={() => update({ tag: undefined })} aria-label={`Clear the tag ${tag}`}>
              {tag}
              <CloseIcon />
            </button>
          )}
          {tag && !notebook && !notebooks.some((n) => n.tags.length === 1 && n.tags[0] === tag) && (
            <button type="button" className={home.link} onClick={() => void keepAsNotebook(tag)}>
              Save as notebook
            </button>
          )}
          {waitingOnly && (
            <button type="button" className={home.chip} onClick={() => update({ need: undefined })} aria-label="Clear needs reply">
              Needs reply
              <CloseIcon />
            </button>
          )}
        </div>
      )}

      {empty && view !== 'calendar' && (
        <div className={`${home.card} ${home.empty}`}>
          <p className={home.emptyTitle}>Nothing yet</p>
          <p>Your first entry will sit here.</p>
        </div>
      )}

      {view === 'feed' && (
        <>
          {nothingMatches && <p className={`${home.card} ${home.empty}`}>No entries match this filter.</p>}
          <ul className={home.list}>
            {shown.map((entry) => (
              <li key={entry.id}>
                <FeedCard entry={entry} />
              </li>
            ))}
          </ul>
        </>
      )}

      {view === 'index' && !empty && (
        // Swipe anywhere on the page to turn it; the arrows do the same.
        <div {...swipe}>
          <IndexPeriod
            period={period}
            current={currentPeriod}
            onKind={(kind) => showPeriod(kind, at ? period.start : undefined)}
            onShift={shift}
            onToday={() => showPeriod(by)}
            count={indexRows.length}
            waiting={indexRows.filter(needsReply).length}
          />

          <PeriodRecap key={`${by}.${localDay(period.start)}`} period={period} entries={periodAll} />

          {by === 'week' ? (
            <>
              {indexRows.length === 0 && (
                <p className={`${home.card} ${home.empty}`}>
                  {tag || waitingOnly || query ? 'No entries match this filter' : 'Nothing spoken'} in this week.
                </p>
              )}
              <ul className={`${home.list} ${home.listTight}`}>
                {indexRows.map((entry) => (
                  <li key={entry.id}>
                    <IndexRow entry={entry} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <PeriodTiles
              tiles={by === 'month' ? weeksOfMonth(period) : monthsOfYear(period.start)}
              entries={filtered}
              onOpen={(tile) => showPeriod(tile.kind, tile.start)}
            />
          )}
        </div>
      )}

      {view === 'calendar' && (
        <>
          <MonthCalendar
            month={month}
            onMonth={setMonth}
            marked={marked}
            selected={day}
            onPick={pickDay}
            onClear={() => update({ day: undefined })}
            count={inMonth.length}
          />
          <h2 className={home.sectionLabel}>{day ? 'That day' : 'This month'}</h2>
          {calendarRows.length === 0 ? (
            <p className={`${home.card} ${home.empty}`}>
              Nothing spoken {day ? 'on this day' : 'this month'}. Tap Speak a thought to add one.
            </p>
          ) : (
            <ul className={`${home.list} ${home.listTight}`}>
              {calendarRows.map((entry) => (
                <li key={entry.id}>
                  <IndexRow entry={entry} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {view === 'notebooks' && (
        <NotebooksGrid
          notebooks={notebooks}
          counts={new Map(notebooks.map((n) => [n.id, applyFilter(all, { anyTags: n.tags }).length]))}
          waiting={all.filter(needsReply).length}
          tags={tagCounts(all)}
          onNotebook={(n) => update({ view: 'feed', nb: n.id, tag: undefined, need: undefined, day: undefined })}
          onEdit={(n) => setEditing(n)}
          onNew={() => setEditing('new')}
          onNeedsReply={() => update({ view: 'feed', need: 'reply', tag: undefined, nb: undefined, day: undefined })}
          onTag={(t) => update({ view: 'feed', tag: t, need: undefined, nb: undefined, day: undefined })}
        />
      )}

      {editing && (
        <NotebookEditor
          notebook={editing === 'new' ? undefined : editing}
          known={knownTags}
          onClose={() => setEditing(null)}
          onSave={(draft) => void saveNotebook(draft).then((saved) => say(`Notebook saved: ${saved.name}`))}
          onDelete={
            editing === 'new'
              ? undefined
              : () => {
                  const gone = editing
                  void notebookStore.deleteNotebook(gone.id).then(async () => {
                    setNotebooks(await notebookStore.listNotebooks())
                    setEditing(null)
                    if (params.get('nb') === gone.id) update({ nb: undefined })
                    say('Notebook deleted. Its entries are still in the journal.')
                  })
                }
          }
        />
      )}

      <SpeakDock onSpeak={() => setSpeaking(true)} />

      <div aria-live="polite">
        {toast && <div className={home.toast}>{toast}</div>}
      </div>

      <SpeakSheet open={speaking} onClose={() => setSpeaking(false)} onSaved={onSaved} />
    </div>
  )
}

function readText(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeText(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage off: the journal opens on the Feed next time.
  }
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : value === '1'
  } catch {
    return fallback
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    // Storage off: the strip keeps its state for this visit only.
  }
}
