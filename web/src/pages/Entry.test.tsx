// @vitest-environment jsdom
//
// One entry.
//
// The decision this screen carries is that the raw transcript is canonical and
// a shape never replaces it. So the test that matters most is the one that
// fails if the reader's own words ever become unreachable — and the one that
// fails if a single press can delete them.
import 'fake-indexeddb/auto'

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { db, type EntryShaped } from '../storage/db.ts'
import { shapeEntry } from '../journal/shape.ts'
import { askCounsel } from '../journal/counsel.ts'
import { askTags } from '../journal/tags.ts'
import { entryStore } from '../storage/index.ts'
import Entry from './Entry.tsx'

vi.mock('../journal/shape.ts', async () => {
  const real = await vi.importActual<typeof import('../journal/shape.ts')>('../journal/shape.ts')
  return { ...real, shapeEntry: vi.fn() }
})

vi.mock('../journal/counsel.ts', async () => {
  const real = await vi.importActual<typeof import('../journal/counsel.ts')>(
    '../journal/counsel.ts',
  )
  return { ...real, askCounsel: vi.fn() }
})

// WP-64: every shape asks for tags. No test here may reach a model.
vi.mock('../journal/tags.ts', async () => {
  const real = await vi.importActual<typeof import('../journal/tags.ts')>('../journal/tags.ts')
  return { ...real, askTags: vi.fn(async () => []) }
})

const asked = vi.mocked(shapeEntry)
const tagged = vi.mocked(askTags)
const counselled = vi.mocked(askCounsel)

afterEach(cleanup)

/** jsdom has no `scrollIntoView`, so the screen's move is watched here. */
const went = vi.fn()

beforeEach(async () => {
  Element.prototype.scrollIntoView = went
  went.mockClear()
  await db.entries.clear()
  asked.mockReset()
  counselled.mockReset()
})

const READING = {
  angle: 'A decision already made, looking for permission',
  model: 'nvidia/nemotron-3-super-120b-a12b:free',
  at: '2026-10-19T10:00:00.000Z',
  text: '## One opinion\n\nYou are rehearsing a defence of it.',
}

/** A reading that ends in questions, so the answer doors appear. */
const ASKING = {
  ...READING,
  text: [
    '## One opinion',
    '',
    'You are rehearsing a defence of it.',
    '',
    '## Worth asking yourself',
    '',
    '- Who are you arguing with in this entry?',
    '- What would you have to admit if you cancelled it?',
  ].join('\n'),
}

const TIDY: EntryShaped = {
  level: 'tidy',
  model: 'nvidia/nemotron-3-super-120b-a12b:free',
  at: '2026-10-18T10:00:00.000Z',
  text: 'So the thing is, I was thinking.',
}

function openEntry(entryId: string) {
  return render(
    <MemoryRouter initialEntries={[`/journal/${entryId}`]}>
      <Routes>
        <Route path="/journal/:entryId" element={<Entry />} />
        <Route path="/journal" element={<p>the stream</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Entry', () => {
  it('shows the raw words, and offers no other copy, when nothing has shaped them', async () => {
    const entry = await entryStore.addEntry({ raw: 'um so the thing is i was thinking' })

    openEntry(entry.id)

    expect(await screen.findByText('um so the thing is i was thinking')).toBeTruthy()
    expect(screen.getByText('Exactly what you said')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Tidied' })).toBeNull()
  })

  it('opens on the shaped copy, and keeps the raw words one press away', async () => {
    const entry = await entryStore.addEntry({ raw: 'um so the thing is i was thinking' })
    await db.entries.update(entry.id, { shaped: TIDY })

    openEntry(entry.id)

    expect(await screen.findByText('So the thing is, I was thinking.')).toBeTruthy()
    // The slug is said the way a person would say it, not printed as a
    // package id. See `modelName` in `reader/tutor.ts`.
    expect(screen.getByText('Tidied by NVIDIA: Nemotron 3 Super')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Your words' }))

    expect(screen.getByText('um so the thing is i was thinking')).toBeTruthy()
    expect(screen.getByText('Exactly what you said')).toBeTruthy()
  })

  it('keeps the three shapes shut once the entry has one', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought to shape' })
    await db.entries.update(entry.id, { shaped: TIDY })

    openEntry(entry.id)

    // The entry is the screen. A decision already made does not get three
    // cards and a paragraph of it.
    expect(await screen.findByRole('button', { name: 'Give it a different shape' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Unpack/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Give it a different shape' }))

    expect(screen.getByRole('button', { name: /Unpack/ })).toBeTruthy()
  })

  it('corrects the words, and makes the shape again from them', async () => {
    const entry = await entryStore.addEntry({ raw: 'trying to say the word umm' })
    await db.entries.update(entry.id, { shaped: TIDY })
    asked.mockResolvedValue({ text: 'Trying to say the word Om.', model: 'a-free-model' })

    openEntry(entry.id)

    fireEvent.click(await screen.findByRole('button', { name: 'Your words' }))
    fireEvent.click(screen.getByRole('button', { name: 'Correct it' }))
    fireEvent.change(screen.getByLabelText('Your words'), {
      target: { value: 'trying to say the word Om' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Keep the change' }))

    await waitFor(async () => {
      expect((await db.entries.get(entry.id))?.raw).toBe('trying to say the word Om')
    })
    // The shape was made from words that no longer exist, so it is made again
    // at the same strength, from the corrected ones.
    expect(asked).toHaveBeenCalledWith('tidy', 'trying to say the word Om')
    await waitFor(async () => {
      expect((await db.entries.get(entry.id))?.shaped?.text).toBe('Trying to say the word Om.')
    })
  })

  it('keeps the correction even when the model will not answer', async () => {
    const entry = await entryStore.addEntry({ raw: 'the word umm' })
    await db.entries.update(entry.id, { shaped: TIDY })
    asked.mockRejectedValue(new Error('The free models are busy.'))

    openEntry(entry.id)

    fireEvent.click(await screen.findByRole('button', { name: 'Your words' }))
    fireEvent.click(screen.getByRole('button', { name: 'Correct it' }))
    fireEvent.change(screen.getByLabelText('Your words'), {
      target: { value: 'the word Om' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Keep the change' }))

    // The words are saved before the model is asked, so a model that will not
    // answer cannot cost the reader their edit.
    await waitFor(async () => {
      expect((await db.entries.get(entry.id))?.raw).toBe('the word Om')
    })
    expect(await screen.findByText(/still comes from the older words/)).toBeTruthy()
  })

  it('says the shaped copy is older than the words, and makes it again on one press', async () => {
    // The state a failed re-shape leaves behind — and the state an installed
    // app that never took the auto-re-shape build was always in.
    const entry = await entryStore.addEntry({ raw: 'i had a vivid dream last night' })
    await db.entries.update(entry.id, {
      shaped: { ...TIDY, level: 'unpack', text: '## What you said\n\nFrom the older words.' },
      editedAt: '2026-10-19T09:00:00.000Z',
    })
    asked.mockResolvedValue({ text: '## What you said\n\nFrom the corrected words.', model: 'a/b:free' })

    openEntry(entry.id)

    expect(await screen.findByText('Unpacked from your earlier words')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Make it again' }))

    // Made again at the same strength, from the words as they now stand.
    expect(asked).toHaveBeenCalledWith('unpack', 'i had a vivid dream last night')
    await waitFor(async () => {
      expect((await db.entries.get(entry.id))?.shaped?.text).toContain('From the corrected words.')
    })
    // And once it is current again the line stops warning about it.
    expect(screen.queryByText('Unpacked from your earlier words')).toBeNull()
  })

  it('draws a heading in the shaped copy as a heading', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought with parts' })
    await db.entries.update(entry.id, {
      shaped: { ...TIDY, level: 'unpack', text: '## What you said you would do\n\nTest it again.' },
    })

    openEntry(entry.id)

    // The style hook. `Entry.module.css` dresses `[data-md='heading']`, so a
    // heading that arrives as a plain paragraph is a heading nobody can see.
    const head = await screen.findByText('What you said you would do')
    expect(head.getAttribute('data-md')).toBe('heading')
  })

  it('does not delete on one press', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought worth keeping' })

    openEntry(entry.id)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete this entry' }))

    // Asked, not done.
    expect(screen.getByRole('button', { name: 'Delete for good' })).toBeTruthy()
    expect(await db.entries.get(entry.id)).toBeTruthy()
  })

  it('deletes on the second press, and goes back to the stream', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought to let go of' })

    openEntry(entry.id)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete this entry' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }))

    expect(await screen.findByText('the stream')).toBeTruthy()
    expect(await db.entries.get(entry.id)).toBeUndefined()
  })

  it('backs out of the question without deleting', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought worth keeping' })

    openEntry(entry.id)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete this entry' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))

    expect(screen.getByRole('button', { name: 'Delete this entry' })).toBeTruthy()
    expect(await db.entries.get(entry.id)).toBeTruthy()
  })

  // WP-63 — an entry told to the Scribe from a page.
  it('shows the passage it grew from, and names the book', async () => {
    await db.books.put({
      id: 'book-1' as never,
      title: 'Science and Sanity',
      source: 'epub' as never,
      type: 'nonfiction' as never,
    } as never)
    const entry = await entryStore.addEntry({
      raw: 'this is the thing i keep forgetting',
      link: {
        bookId: 'book-1' as never,
        anchor: 'c1/p4' as never,
        quote: 'The map is not the territory.',
      },
    })

    openEntry(entry.id)

    expect(await screen.findByText('The map is not the territory.')).toBeTruthy()
    // Named by reading the book, not by a copy of its title — a renamed book
    // must not leave a wrong name on the entry.
    expect(await screen.findByRole('link', { name: 'Science and Sanity' })).toBeTruthy()
  })

  it('keeps the passage readable after the book is deleted', async () => {
    // `decisions.md`: a highlight dies with its book, because it is part of
    // the book. A thought the reader had while reading is not.
    const entry = await entryStore.addEntry({
      raw: 'the thought outlives the book',
      link: {
        bookId: 'a-book-long-gone' as never,
        anchor: 'c1/p4' as never,
        quote: 'The map is not the territory.',
      },
    })

    openEntry(entry.id)

    expect(await screen.findByText('The map is not the territory.')).toBeTruthy()
    expect(await screen.findByText('A book that is no longer on the shelf')).toBeTruthy()
  })

  it('says nothing about a book for an entry that came from none', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought from nowhere' })

    openEntry(entry.id)

    await screen.findByText('a thought from nowhere')
    expect(screen.queryByLabelText('The passage this came from')).toBeNull()
  })

  // WP-67 — the Counsel.
  describe('a reading of the entry', () => {
    it('asks about the reader’s own words, not the shaped copy', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, { shaped: TIDY })
      counselled.mockResolvedValue(READING)

      openEntry(entry.id)

      fireEvent.click(await screen.findByRole('button', { name: /Read it back to me/ }))

      // An opinion on a model's rewrite of what the reader said is an opinion
      // on the wrong text.
      await waitFor(() => {
        expect(counselled).toHaveBeenCalledWith('i already booked it')
      })
      await waitFor(async () => {
        expect((await db.entries.get(entry.id))?.counsel?.text).toBe(READING.text)
      })
    })

    it('shows the angle the model chose, and opens the body on a press', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, { counsel: READING })

      openEntry(entry.id)

      // The frame is the opinion, so it shows whether or not the body is open.
      const head = await screen.findByRole('button', {
        name: /A decision already made, looking for permission/,
      })
      expect(head.getAttribute('aria-expanded')).toBe('false')
      expect(screen.queryByText('You are rehearsing a defence of it.')).toBeNull()

      fireEvent.click(head)

      expect(screen.getByText('You are rehearsing a defence of it.')).toBeTruthy()
      // Who wrote it, and what it is not — under every reading, not once in a
      // settings screen.
      expect(
        screen.getByText(/NVIDIA: Nemotron 3 Super\. One reading, not advice from a professional\./),
      ).toBeTruthy()
    })

    it('says a reading came from earlier words, and never remakes it by itself', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, { counsel: { ...READING, stale: true } })

      openEntry(entry.id)

      fireEvent.click(
        await screen.findByRole('button', { name: /A decision already made/ }),
      )

      expect(screen.getByText(/comes from your earlier words/)).toBeTruthy()
      // An opinion costs a model call the reader did not ask for twice, so it
      // waits to be asked again.
      expect(counselled).not.toHaveBeenCalled()
    })

    it('removes the reading without touching the words', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, { counsel: READING })

      openEntry(entry.id)

      fireEvent.click(
        await screen.findByRole('button', { name: /A decision already made/ }),
      )
      fireEvent.click(screen.getByRole('button', { name: 'Remove this reading' }))

      await waitFor(async () => {
        expect((await db.entries.get(entry.id))?.counsel).toBeUndefined()
      })
      expect((await db.entries.get(entry.id))?.raw).toBe('i already booked it')
      expect(await screen.findByRole('button', { name: /Read it back to me/ })).toBeTruthy()
    })

    // WP-68 — the reader steers one reading.
    it('hands the typed angle to that one request, and stores nothing of it', async () => {
      const entry = await entryStore.addEntry({ raw: 'i had the same dream again' })
      await db.entries.update(entry.id, { counsel: READING })
      counselled.mockResolvedValue(READING)

      openEntry(entry.id)

      fireEvent.click(await screen.findByRole('button', { name: /A decision already made/ }))
      // The field starts empty, by the reader's choice: a prefilled angle
      // would steer them back to the frame the model already picked.
      const field = screen.getByLabelText(/Read it from a particular angle/)
      expect((field as HTMLInputElement).value).toBe('')

      fireEvent.change(field, { target: { value: 'from a Jungian angle' } })
      fireEvent.click(screen.getByRole('button', { name: 'Read it again' }))

      await waitFor(() => {
        expect(counselled).toHaveBeenCalledWith('i had the same dream again', 'from a Jungian angle')
      })

      // Nothing about the angle reaches the row. A stored angle is the fixed
      // lens list this feature exists to avoid, arrived at by accident.
      const saved = await db.entries.get(entry.id)
      expect(JSON.stringify(saved)).not.toContain('Jungian')
      // And the field is empty again for the next request.
      await waitFor(() => {
        expect((screen.getByLabelText(/Read it from a particular angle/) as HTMLInputElement).value)
          .toBe('')
      })
    })

    it('keeps the typed angle when no model would answer', async () => {
      const entry = await entryStore.addEntry({ raw: 'i had the same dream again' })
      await db.entries.update(entry.id, { counsel: READING })
      counselled.mockRejectedValue(new Error('The free models are busy.'))

      openEntry(entry.id)

      fireEvent.click(await screen.findByRole('button', { name: /A decision already made/ }))
      fireEvent.change(screen.getByLabelText(/Read it from a particular angle/), {
        target: { value: 'from a Jungian angle' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Read it again' }))

      expect(await screen.findByText('The free models are busy.')).toBeTruthy()
      // A reader whose model would not answer must not also lose what they
      // typed.
      expect(
        (screen.getByLabelText(/Read it from a particular angle/) as HTMLInputElement).value,
      ).toBe('from a Jungian angle')
    })

    it('offers each question the reading ended on, and keeps the answer in the entry', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, { counsel: ASKING })

      openEntry(entry.id)

      fireEvent.click(await screen.findByRole('button', { name: /A decision already made/ }))

      // Each question is the button, because the question is what is being
      // answered.
      const question = screen.getByRole('button', {
        name: 'Who are you arguing with in this entry?',
      })
      fireEvent.click(question)

      // The sheet rises, with the question still on screen above the box: the
      // reader is answering a line they must be able to read.
      const sheet = await screen.findByRole('dialog', { name: 'Say more' })
      expect(sheet.textContent).toContain('Who are you arguing with in this entry?')

      fireEvent.change(screen.getByLabelText(/your words|transcript|Your words/i), {
        target: { value: 'myself, mostly' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Keep' }))

      // The sheet goes first, so the words matched below are the entry's own
      // copy of them and not the box they were typed into.
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      // On the screen, without a reload. The reader pressed Keep and has to
      // see where their words went.
      const answer = screen.getByText('myself, mostly')
      expect(answer.closest('article')).toBeTruthy()
      // And the screen goes to it. The answer lands with the reader's own
      // words, two screens above the question they pressed, so without this
      // the press reads as nothing happening at all.
      expect(went).toHaveBeenCalled()
      expect(answer.closest('article')?.className).toMatch(/replyNew/)

      await waitFor(async () => {
        const row = await db.entries.get(entry.id)
        expect(row?.replies?.[0]?.raw).toBe('myself, mostly')
        // A copy of the question, so removing the reading cannot strand it.
        expect(row?.replies?.[0]?.question).toBe('Who are you arguing with in this entry?')
        // The whole promise: the first speaking is untouched.
        expect(row?.raw).toBe('i already booked it')
      })
    })

    it('keeps the answer readable after the reading it came from is removed', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, {
        counsel: ASKING,
        replies: [
          {
            id: 'r1',
            at: '2026-12-27T10:00:00.000Z',
            raw: 'myself, mostly',
            question: 'Who are you arguing with in this entry?',
          },
        ],
      })

      openEntry(entry.id)

      expect(await screen.findByText('myself, mostly')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /A decision already made/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Remove this reading' }))

      await waitFor(async () => {
        expect((await db.entries.get(entry.id))?.counsel).toBeUndefined()
      })
      // The answer and its question both survive the reading that asked it.
      // Found, not got: the screen redraws a beat after the row is written, and
      // under a loaded test run that beat is long enough to miss.
      expect(await screen.findByText('myself, mostly')).toBeTruthy()
      expect(await screen.findByText('Who are you arguing with in this entry?')).toBeTruthy()
    })

    it('reads the whole conversation only when the reader asks for that', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, {
        counsel: ASKING,
        replies: [{ id: 'r1', at: '2026-12-27T10:00:00.000Z', raw: 'myself, mostly' }],
      })
      counselled.mockResolvedValue(READING)

      openEntry(entry.id)

      fireEvent.click(await screen.findByRole('button', { name: /A decision already made/ }))

      // The plain button still reads the original thought on its own.
      fireEvent.click(screen.getByRole('button', { name: 'Read it again' }))
      await waitFor(() => {
        expect(counselled).toHaveBeenCalledWith('i already booked it')
      })

      counselled.mockClear()
      // Found rather than got: while the first reading is in flight both
      // buttons say "Reading…", so this waits for it to land.
      fireEvent.click(
        await screen.findByRole('button', { name: /Read it again, with what I said after/ }),
      )
      await waitFor(() => {
        const sent = String(counselled.mock.calls[0]?.[0])
        expect(sent).toContain('i already booked it')
        expect(sent).toContain('myself, mostly')
      })
    })

    it('corrects one answer and deletes another, and never touches the words', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      await db.entries.update(entry.id, {
        replies: [
          { id: 'r1', at: '2026-12-27T10:00:00.000Z', raw: 'umm not om' },
          { id: 'r2', at: '2026-12-27T10:05:00.000Z', raw: 'and another thing' },
        ],
      })

      openEntry(entry.id)

      // Correct the first.
      fireEvent.click((await screen.findAllByRole('button', { name: 'Correct it' }))[1]!)
      fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Om, not umm' } })
      fireEvent.click(screen.getByRole('button', { name: 'Keep the change' }))

      await waitFor(async () => {
        expect((await db.entries.get(entry.id))?.replies?.[0]?.raw).toBe('Om, not umm')
      })

      // Delete the second. Asked twice, as the entry is.
      fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1]!)
      fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }))

      await waitFor(async () => {
        const row = await db.entries.get(entry.id)
        expect(row?.replies?.map((reply) => reply.raw)).toEqual(['Om, not umm'])
      })
      expect((await db.entries.get(entry.id))?.raw).toBe('i already booked it')
    })

    it('says so when no model will answer, and stores nothing', async () => {
      const entry = await entryStore.addEntry({ raw: 'i already booked it' })
      counselled.mockRejectedValue(new Error('The free models are busy.'))

      openEntry(entry.id)

      fireEvent.click(await screen.findByRole('button', { name: /Read it back to me/ }))

      expect(await screen.findByText('The free models are busy.')).toBeTruthy()
      // An apology stored as an opinion would be read a month later as
      // something the model actually thought.
      expect((await db.entries.get(entry.id))?.counsel).toBeUndefined()
    })
  })

  it('says so when the entry is not there', async () => {
    openEntry('an-id-that-was-never-written')

    expect(await screen.findByText('That entry is gone')).toBeTruthy()
  })

  it('offers the three shapes, and stores the one the reader picks', async () => {
    const entry = await entryStore.addEntry({ raw: 'um so the thing is i was thinking' })
    asked.mockResolvedValue({ text: 'So the thing is, I was thinking.', model: 'a-free-model' })

    openEntry(entry.id)

    // The three cards live in a drawer now, on an unshaped entry too — the
    // entry is the screen, and a new entry is the one that most needs it.
    fireEvent.click(await screen.findByRole('button', { name: 'Give it a shape' }))
    fireEvent.click(screen.getByRole('button', { name: /Tidy/ }))

    await waitFor(async () => {
      expect((await db.entries.get(entry.id))?.shaped?.level).toBe('tidy')
    })
    expect(asked).toHaveBeenCalledWith('tidy', 'um so the thing is i was thinking')
    expect(await screen.findByText('So the thing is, I was thinking.')).toBeTruthy()
  })

  it('never writes over the reader’s own words', async () => {
    const entry = await entryStore.addEntry({ raw: 'um so the thing is i was thinking' })
    asked.mockResolvedValue({
      text: 'So the thing is, I was thinking.',
      model: 'nvidia/nemotron-3-super-120b-a12b:free',
      title: 'A thought',
    })

    openEntry(entry.id)
    fireEvent.click(await screen.findByRole('button', { name: 'Give it a shape' }))
    fireEvent.click(screen.getByRole('button', { name: /Shape/ }))

    await waitFor(async () => {
      expect((await db.entries.get(entry.id))?.shaped).toBeTruthy()
    })
    // The whole promise of the feature, in one assertion.
    expect((await db.entries.get(entry.id))?.raw).toBe('um so the thing is i was thinking')
    expect((await db.entries.get(entry.id))?.title).toBe('A thought')
  })

  it('keeps the words when the model will not answer', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought to shape' })
    asked.mockRejectedValue(new Error('The free models are busy. Try again in a minute.'))

    openEntry(entry.id)
    fireEvent.click(await screen.findByRole('button', { name: 'Give it a shape' }))
    fireEvent.click(screen.getByRole('button', { name: /Unpack/ }))

    expect(await screen.findByText(/The free models are busy/)).toBeTruthy()
    expect((await db.entries.get(entry.id))?.shaped).toBeUndefined()
    expect((await db.entries.get(entry.id))?.raw).toBe('a thought to shape')
  })

  it('keeps the three shapes shut on a new entry too', async () => {
    // Reported from the phone: on a new entry the block filled the screen and
    // there was nothing to close. The entry is the screen.
    const entry = await entryStore.addEntry({ raw: 'a thought spoken a minute ago' })

    openEntry(entry.id)

    expect(await screen.findByRole('button', { name: 'Give it a shape' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Unpack/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Give it a shape' }))
    expect(screen.getByRole('button', { name: /Unpack/ })).toBeTruthy()

    // And it shuts again, which it never did before.
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('button', { name: /Unpack/ })).toBeNull()
  })

  it('removes a shape without touching the words', async () => {
    const entry = await entryStore.addEntry({ raw: 'a thought to shape' })
    await db.entries.update(entry.id, { shaped: TIDY, title: 'A thought' })

    openEntry(entry.id)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove the shape' }))

    await waitFor(async () => {
      expect((await db.entries.get(entry.id))?.shaped).toBeUndefined()
    })
    expect((await db.entries.get(entry.id))?.raw).toBe('a thought to shape')
    expect(await screen.findByText('a thought to shape')).toBeTruthy()
  })

  // WP-64.
  describe('tags', () => {
    it('proposes tags after a shape, and keeps one only when the reader taps it', async () => {
      await entryStore.addEntry({ raw: 'an older entry' }).then((e) => entryStore.setTags(e.id, ['Family']))
      const entry = await entryStore.addEntry({ raw: 'um i called home today' })
      asked.mockResolvedValue({ text: 'I called home today.', model: 'a-free-model' })
      tagged.mockResolvedValueOnce(['Family', 'Phone calls'])

      openEntry(entry.id)
      fireEvent.click(await screen.findByRole('button', { name: 'Give it a shape' }))
      fireEvent.click(screen.getByRole('button', { name: /Tidy/ }))

      const keep = await screen.findByRole('button', { name: 'Keep the suggested tag Family' })
      // The model was told the tags already in use.
      expect(tagged).toHaveBeenCalledWith('I called home today.', ['Family'])
      expect((await db.entries.get(entry.id))?.tags).toEqual([])

      fireEvent.click(keep)
      await waitFor(async () => expect((await db.entries.get(entry.id))?.tags).toEqual(['Family']))
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss the suggested tag Phone calls' }))
      await waitFor(async () => expect((await db.entries.get(entry.id))?.proposedTags).toBeUndefined())
      expect(screen.getByRole('button', { name: 'Remove the tag Family' })).toBeTruthy()
    })

    it('adds a tag by hand, and removes it', async () => {
      const entry = await entryStore.addEntry({ raw: 'a dream about the sea' })

      openEntry(entry.id)
      fireEvent.click(await screen.findByRole('button', { name: '+ Add tag' }))
      fireEvent.change(screen.getByRole('combobox', { name: 'New tag' }), { target: { value: 'Dreams' } })
      fireEvent.submit(screen.getByRole('combobox', { name: 'New tag' }))

      await waitFor(async () => expect((await db.entries.get(entry.id))?.tags).toEqual(['Dreams']))
      fireEvent.click(await screen.findByRole('button', { name: 'Remove the tag Dreams' }))
      await waitFor(async () => expect((await db.entries.get(entry.id))?.tags).toEqual([]))
    })
  })
})
