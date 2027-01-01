// @vitest-environment jsdom
//
// The journal stream.
//
// The claims this screen makes are about *order and honesty*: newest first,
// cut by the day the reader spoke on, and every card saying plainly whether
// the words on it are the reader's own or a model's. Those are what is tested
// here, because those are what the design promised.
import 'fake-indexeddb/auto'

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { db } from '../storage/db.ts'
import { entryStore, notebookStore } from '../storage/index.ts'
import { askJournal } from '../journal/relay.ts'
import Journal from './Journal.tsx'

// No test here may reach a model. The recap test answers for one.
vi.mock('../journal/relay.ts', async (original) => ({
  ...(await original<typeof import('../journal/relay.ts')>()),
  askJournal: vi.fn(),
}))

afterEach(cleanup)

beforeEach(async () => {
  await db.entries.clear()
  await db.notebooks.clear()
  localStorage.clear()
  vi.mocked(askJournal).mockReset()
})

/** A date at a fixed hour, `daysBack` days before today, in local time. */
function dayBefore(daysBack: number, hour = 9): Date {
  const at = new Date()
  at.setDate(at.getDate() - daysBack)
  at.setHours(hour, 15, 0, 0)
  return at
}

function openJournal() {
  return render(
    <MemoryRouter initialEntries={['/journal']}>
      <Routes>
        <Route path="/journal" element={<Journal />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Journal', () => {
  it('shows the words of a shaped entry, not its markdown', async () => {
    await entryStore.addEntry({ raw: 'i had a dream last night' })
    const [row] = await db.entries.toArray()
    await db.entries.update(row!.id, {
      title: 'Dream notes',
      shaped: {
        level: 'unpack',
        model: 'a-free-model',
        at: '2026-10-19T21:30:00.000Z',
        text: '## Dream recollection\n\nI had a dream last night.',
      },
    })

    openJournal()

    expect(await screen.findByText('I had a dream last night.')).toBeTruthy()
    expect(screen.queryByText(/##/)).toBeNull()
  })

  it('says so plainly when there is nothing yet', async () => {
    openJournal()
    expect(await screen.findByText('Nothing yet')).toBeTruthy()
  })

  it('dates each card by the day the reader spoke on', async () => {
    await entryStore.addEntry({ raw: 'a thought from this morning', at: dayBefore(0) })
    await entryStore.addEntry({ raw: 'a thought from last night', at: dayBefore(1, 22) })

    openJournal()

    const today = await screen.findByRole('link', { name: /a thought from this morning/ })
    expect(today.textContent).toContain('Today')
    const yesterday = screen.getByRole('link', { name: /a thought from last night/ })
    expect(yesterday.textContent).toContain('Yesterday')
  })

  it('puts the newest entry first', async () => {
    await entryStore.addEntry({ raw: 'spoken first', at: dayBefore(0, 8) })
    await entryStore.addEntry({ raw: 'spoken second', at: dayBefore(0, 20) })

    openJournal()

    await screen.findByText('spoken second')
    // Only the entry cards: "Reading" is a link on this screen too.
    const cards = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.startsWith('/journal/'))
      .map((link) => link.textContent ?? '')
    expect(cards[0]).toContain('spoken second')
    expect(cards[1]).toContain('spoken first')
  })

  it('marks an unshaped entry as raw, and links to it', async () => {
    const entry = await entryStore.addEntry({ raw: 'nothing has touched these words' })

    openJournal()

    const card = await screen.findByRole('link', { name: /nothing has touched these words/ })
    expect(card.getAttribute('href')).toBe(`/journal/${entry.id}`)
    expect(card.textContent).toContain('Raw')
  })

  it('shows the shaped words on the card, and says they are shaped', async () => {
    const entry = await entryStore.addEntry({ raw: 'um so the thing is i was thinking' })
    await db.entries.update(entry.id, {
      shaped: {
        level: 'tidy',
        model: 'a-free-model',
        at: new Date().toISOString(),
        text: 'So the thing is, I was thinking.',
      },
    })

    openJournal()

    const card = await screen.findByRole('link', { name: /So the thing is/ })
    expect(card.textContent).toContain('Tidied')
    // The raw words are not on the stream — but they are not gone either, and
    // the entry screen is where both are kept.
    expect(screen.queryByText('um so the thing is i was thinking')).toBeNull()
  })

  // WP-69 — an entry the reader came back to.
  it('keeps an answered entry on its own day, and says on the card that it grew', async () => {
    const entry = await entryStore.addEntry({
      raw: 'i already booked it',
      at: new Date('2026-12-20T09:00:00.000Z'),
    })
    await db.entries.update(entry.id, {
      replies: [
        { id: 'r1', at: '2026-12-27T10:00:00.000Z', raw: 'myself, mostly' },
        { id: 'r2', at: '2026-12-27T10:05:00.000Z', raw: 'and another thing' },
      ],
    })

    openJournal()

    const card = await screen.findByRole('link', { name: /i already booked it/ })
    // The stream is a record of when the reader thought things, not of when
    // they last touched a row. So the card says it grew, and the entry does
    // not jump to the day it was answered on.
    expect(card.textContent).toContain('answered 2 times')
    expect(card.querySelector('time')?.getAttribute('datetime')).toBe(entry.at)
  })

  it('switches to the reading half from the top bar', async () => {
    openJournal()
    await screen.findByText('Nothing yet')
    expect(screen.getByRole('link', { name: 'Reading' }).getAttribute('href')).toBe('/')
  })

  it('shows one line per entry in the Index, one week at a time', async () => {
    await entryStore.addEntry({ raw: 'the words under the title', at: dayBefore(0) })
    const [row] = await db.entries.toArray()
    await db.entries.update(row!.id, { title: 'A titled thought' })
    await entryStore.addEntry({ raw: 'spoken three weeks ago', at: dayBefore(21) })

    openJournal()
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))

    const card = await screen.findByRole('link', { name: /A titled thought/ })
    expect(card.textContent).toContain('the words under the title')
    expect(screen.getByText('This week')).toBeTruthy()
    expect(screen.queryByText('spoken three weeks ago')).toBeNull()
    // Nothing to read in next week.
    expect(screen.getByRole('button', { name: 'Next week' }).hasAttribute('disabled')).toBe(true)

    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(screen.getByText('spoken three weeks ago')).toBeTruthy()
    expect(screen.queryByText('A titled thought')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Back to this week' }))
    expect(screen.getByText('A titled thought')).toBeTruthy()
  })

  it('shows a month as week tiles, and opens a week from its tile', async () => {
    await entryStore.addEntry({ raw: 'spoken today', at: dayBefore(0) })

    openJournal()
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    fireEvent.click(screen.getByRole('button', { name: 'Month' }))

    expect(screen.getByText(/^This month/)).toBeTruthy()
    // Tiles, not rows: the entry itself is one level down.
    expect(screen.queryByText('spoken today')).toBeNull()
    const tile = screen.getAllByRole('button', { name: /^Week \d, 1 entry$/ })
    expect(tile).toHaveLength(1)

    fireEvent.click(tile[0]!)
    expect(screen.getByRole('button', { name: 'Week' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('spoken today')).toBeTruthy()
  })

  it('shows a year as twelve month tiles, and opens a month from its tile', async () => {
    await entryStore.addEntry({ raw: 'spoken today', at: dayBefore(0) })

    openJournal()
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    fireEvent.click(screen.getByRole('button', { name: 'Year' }))

    expect(screen.getByText(/^This year/)).toBeTruthy()
    const thisMonth = new Date().toLocaleDateString(undefined, { month: 'long' })
    fireEvent.click(screen.getByRole('button', { name: `${thisMonth}, 1 entry` }))
    expect(screen.getByRole('button', { name: 'Month' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText(/^This month/)).toBeTruthy()
  })

  it('turns the Index page with a swipe, and stops at the present', async () => {
    await entryStore.addEntry({ raw: 'spoken today', at: dayBefore(0) })

    openJournal()
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    const page = screen.getByText('This week').closest('section')!.parentElement!
    const swipe = (fromX: number, toX: number) => {
      fireEvent.touchStart(page, { touches: [{ clientX: fromX, clientY: 300 }] })
      fireEvent.touchEnd(page, { changedTouches: [{ clientX: toX, clientY: 305 }] })
    }

    swipe(300, 100) // left: toward the future, and there is none
    expect(screen.getByText('This week')).toBeTruthy()

    swipe(100, 300) // right: back a week
    expect(screen.getByText('Last week')).toBeTruthy()
    expect(screen.queryByText('spoken today')).toBeNull()

    swipe(300, 100)
    expect(screen.getByText('This week')).toBeTruthy()
  })

  it('sums up a week only when asked, and keeps the recap', async () => {
    await entryStore.addEntry({ raw: 'spoken today', at: dayBefore(0) })
    vi.mocked(askJournal).mockResolvedValueOnce({ text: 'You wrote about today.', model: 'a-free-model' })

    const view = openJournal()
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    expect(askJournal).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Sum up this week' }))
    expect(await screen.findByText('You wrote about today.')).toBeTruthy()
    expect(vi.mocked(askJournal).mock.calls[0]![0]).toBe('recap')

    // Opened again, it reads the kept copy and asks nobody.
    view.unmount()
    openJournal()
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    expect(await screen.findByText('You wrote about today.')).toBeTruthy()
    expect(askJournal).toHaveBeenCalledTimes(1)
  })

  it('reopens on the page the reader left', async () => {
    await entryStore.addEntry({ raw: 'spoken today', at: dayBefore(0) })

    const first = openJournal()
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    fireEvent.click(screen.getByRole('button', { name: 'Month' }))
    first.unmount()

    // Back in through a bare /journal, as every door into the journal is.
    openJournal()
    await screen.findByText(/^This month/)
    expect(screen.getByRole('button', { name: 'Index' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Month' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('remembers the Feed too, once the reader goes back to it', async () => {
    const first = openJournal()
    await screen.findByText('Nothing yet')
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }))
    first.unmount()

    openJournal()
    await screen.findByText('Nothing yet')
    expect(screen.getByRole('button', { name: 'Feed' }).getAttribute('aria-pressed')).toBe('true')
  })

  // WP-64.
  it('makes a notebook from tags, and opens the entries that wear any of them', async () => {
    const a = await entryStore.addEntry({ raw: 'about the market today' })
    await entryStore.setTags(a.id, ['Trading'])
    const b = await entryStore.addEntry({ raw: 'about the budget' })
    await entryStore.setTags(b.id, ['Finance'])
    await entryStore.addEntry({ raw: 'about a dream' })

    openJournal()
    await screen.findByText('about a dream')
    fireEvent.click(screen.getByRole('button', { name: 'Notebooks' }))
    fireEvent.click(screen.getByRole('button', { name: /New notebook/ }))

    const sheet = screen.getByRole('dialog', { name: 'New notebook' })
    fireEvent.change(within(sheet).getByRole('textbox'), { target: { value: 'Money' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Trading' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Finance' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }))

    const tile = await screen.findByRole('button', { name: /^2 entries\s*Money/ })
    expect(tile.textContent).toContain('2 entries')
    fireEvent.click(tile)

    expect(screen.getByRole('button', { name: 'Feed' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('about the market today')).toBeTruthy()
    expect(screen.getByText('about the budget')).toBeTruthy()
    expect(screen.queryByText('about a dream')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close the notebook Money' }))
    expect(screen.getByText('about a dream')).toBeTruthy()
  })

  it('keeps a tag filter as a notebook', async () => {
    const a = await entryStore.addEntry({ raw: 'a dream about the sea' })
    await entryStore.setTags(a.id, ['Dreams'])

    openJournal()
    await screen.findByText('a dream about the sea')
    fireEvent.click(screen.getByRole('button', { name: 'Notebooks' }))
    fireEvent.click(screen.getByRole('button', { name: /^1 entry\s*Dreams/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save as notebook' }))

    expect(await screen.findByRole('button', { name: 'Close the notebook Dreams' })).toBeTruthy()
    expect((await notebookStore.listNotebooks()).map((n) => n.name)).toEqual(['Dreams'])
  })

  it('narrows the list as the reader searches, and lets go when search closes', async () => {
    await entryStore.addEntry({ raw: 'about the mountain' })
    await entryStore.addEntry({ raw: 'about the sea' })

    openJournal()
    await screen.findByText('about the sea')
    fireEvent.click(screen.getByRole('button', { name: 'Search entries' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search entries' }), {
      target: { value: 'MOUNTAIN' },
    })

    expect(screen.queryByText('about the sea')).toBeNull()
    expect(screen.getByText('about the mountain')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Search entries' }))
    expect(screen.getByText('about the sea')).toBeTruthy()
  })

  it('narrows the list to one day from the week strip, and lets go on a second tap', async () => {
    await entryStore.addEntry({ raw: 'spoken today', at: dayBefore(0) })
    await entryStore.addEntry({ raw: 'spoken two days ago', at: dayBefore(2) })

    openJournal()
    await screen.findByText('spoken today')
    const label = dayBefore(2).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    fireEvent.click(screen.getByRole('button', { name: label }))

    expect(screen.queryByText('spoken today')).toBeNull()
    expect(screen.getByText('spoken two days ago')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(screen.getByText('spoken today')).toBeTruthy()
  })

  it('opens the entries waiting on an answer from the Notebooks view', async () => {
    const waiting = await entryStore.addEntry({ raw: 'a thought the reading asked about' })
    await db.entries.update(waiting.id, {
      counsel: {
        model: 'a-free-model',
        at: new Date().toISOString(),
        text: '## Worth asking yourself\n\n- What would one small step be?',
      },
    })
    await entryStore.addEntry({ raw: 'a thought with no reading' })

    openJournal()
    await screen.findByText('a thought with no reading')
    // The feed card says a question is waiting.
    expect(screen.getByRole('link', { name: /asked about/ }).textContent).toContain('1 open question')

    fireEvent.click(screen.getByRole('button', { name: 'Notebooks' }))
    fireEvent.click(screen.getByRole('button', { name: /Needs reply/ }))

    expect(screen.getByRole('button', { name: 'Feed' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('a thought with no reading')).toBeNull()
    expect(screen.getByText('a thought the reading asked about')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Clear needs reply' }))
    expect(screen.getByText('a thought with no reading')).toBeTruthy()
  })

  it('marks the days with entries on the calendar', async () => {
    await entryStore.addEntry({ raw: 'spoken today', at: dayBefore(0) })

    openJournal()
    await screen.findByText('spoken today')
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }))

    const label = dayBefore(0).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(screen.getByText('That day')).toBeTruthy()
    expect(screen.getByRole('link', { name: /spoken today/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByText('This month')).toBeTruthy()
  })

  it('wears the journal palette, keeps the choice, and gives the page back on leaving', async () => {
    localStorage.removeItem('rb.journal.surface')
    const view = openJournal()
    await screen.findByText('Nothing yet')
    expect(document.documentElement.dataset.journalSurface).toBe('warm')

    fireEvent.click(screen.getByRole('button', { name: /Change palette/ }))
    expect(document.documentElement.dataset.journalSurface).toBe('ivory')
    expect(localStorage.getItem('rb.journal.surface')).toBe('ivory')
    expect(screen.getByText('Palette: Crisp Ivory')).toBeTruthy()

    view.unmount()
    expect(document.documentElement.dataset.journalSurface).toBeUndefined()
  })
})
