// @vitest-environment jsdom
//
// The journal store.
//
// One rule is worth a test of its own: correcting the words must mark a
// model's reading as stale, and must not quietly throw it away or quietly
// leave it looking current. A shape is remade automatically; an opinion is
// not, because remaking it spends a model call the reader did not ask for.
import 'fake-indexeddb/auto'

import { beforeEach, expect, it } from 'vitest'

import { db } from './db.ts'
import { entryStore, notebookStore } from './index.ts'

beforeEach(async () => {
  await db.entries.clear()
})

const READING = {
  angle: 'A decision already made, looking for permission',
  model: 'a/b:free',
  at: '2026-10-19T10:00:00.000Z',
  text: 'You are rehearsing a defence of it.',
}

it('marks a reading stale when the reader corrects the words', async () => {
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })
  await entryStore.setCounsel(entry.id, READING)

  await entryStore.setRaw(entry.id, 'i already booked it and i keep thinking about it')

  const row = await db.entries.get(entry.id)
  expect(row?.raw).toBe('i already booked it and i keep thinking about it')
  // Kept, and marked. Throwing it away would lose something the reader asked
  // for; leaving it unmarked would let an opinion on words that no longer
  // exist read as current.
  expect(row?.counsel?.stale).toBe(true)
  expect(row?.counsel?.text).toBe(READING.text)
})

it('clears the mark when a new reading is made', async () => {
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })
  await entryStore.setCounsel(entry.id, { ...READING, stale: true })

  await entryStore.setCounsel(entry.id, READING)

  expect((await db.entries.get(entry.id))?.counsel?.stale).toBeUndefined()
})

it('leaves an entry with no reading alone', async () => {
  const entry = await entryStore.addEntry({ raw: 'a thought' })

  await entryStore.setRaw(entry.id, 'a corrected thought')

  const row = await db.entries.get(entry.id)
  expect(row?.counsel).toBeUndefined()
  expect(row?.editedAt).toBeTruthy()
})

it('removes a reading without touching the words or the shape', async () => {
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })
  await entryStore.setShaped(entry.id, {
    level: 'tidy',
    model: 'a/b:free',
    at: '2026-10-19T09:00:00.000Z',
    text: 'I already booked it.',
  })
  await entryStore.setCounsel(entry.id, READING)

  await entryStore.clearCounsel(entry.id)

  const row = await db.entries.get(entry.id)
  expect(row?.counsel).toBeUndefined()
  expect(row?.raw).toBe('i already booked it')
  expect(row?.shaped?.text).toBe('I already booked it.')
})

// WP-69 — answers the reader spoke back into an entry.

it('appends an answer beside the words, and never into them', async () => {
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })

  await entryStore.addReply(entry.id, {
    raw: 'myself i think',
    question: 'Who are you arguing with in this entry?',
  })
  await entryStore.addReply(entry.id, { raw: 'and another thing' })

  const row = await db.entries.get(entry.id)
  // In the order they were spoken, each with its own id.
  expect(row?.replies?.map((reply) => reply.raw)).toEqual(['myself i think', 'and another thing'])
  expect(row?.replies?.[0]?.question).toBe('Who are you arguing with in this entry?')
  // A free "say more" carries no question, rather than an empty one.
  expect(row?.replies?.[1]?.question).toBeUndefined()
  // The whole point: the transcript is exactly as it was.
  expect(row?.raw).toBe('i already booked it')
})

it('leaves the shape current and the reading fresh when an answer arrives', async () => {
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })
  await entryStore.setShaped(entry.id, {
    level: 'tidy',
    model: 'a/b:free',
    at: '2026-10-19T09:00:00.000Z',
    text: 'I already booked it.',
  })
  await entryStore.setCounsel(entry.id, READING)

  await entryStore.addReply(entry.id, { raw: 'myself i think' })

  const row = await db.entries.get(entry.id)
  // `raw` has not moved, so the shape is still a true shape of it.
  expect(row?.editedAt).toBeUndefined()
  // And the reading asked the question, so it is this answer's parent rather
  // than something out of date.
  expect(row?.counsel?.stale).toBeUndefined()
})

it('lets the reader correct one answer, and only that one', async () => {
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })
  const first = await entryStore.addReply(entry.id, { raw: 'myself i think' })
  await entryStore.addReply(entry.id, { raw: 'umm not om' })

  await entryStore.setReply(entry.id, first.id, 'myself, I think')

  const row = await db.entries.get(entry.id)
  expect(row?.replies?.map((reply) => reply.raw)).toEqual(['myself, I think', 'umm not om'])
  expect(row?.raw).toBe('i already booked it')
})

it('deletes one answer and cannot reach the words behind it', async () => {
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })
  const first = await entryStore.addReply(entry.id, { raw: 'myself i think' })
  await entryStore.addReply(entry.id, { raw: 'and another thing' })

  await entryStore.deleteReply(entry.id, first.id)

  const row = await db.entries.get(entry.id)
  expect(row?.replies?.map((reply) => reply.raw)).toEqual(['and another thing'])
  expect(row?.raw).toBe('i already booked it')
})

it('goes back to no replies at all when the last one is deleted', async () => {
  // Absent, not an empty list: that is the state every unanswered entry is in,
  // and two states that mean the same thing are two states to get wrong.
  const entry = await entryStore.addEntry({ raw: 'i already booked it' })
  const only = await entryStore.addReply(entry.id, { raw: 'myself i think' })

  await entryStore.deleteReply(entry.id, only.id)

  expect((await db.entries.get(entry.id))?.replies).toBeUndefined()
})

it('refuses to answer an entry that is not there', async () => {
  await expect(entryStore.addReply('no-such-entry', { raw: 'hello' })).rejects.toThrow(/not there/)
})

// WP-64 — tags a model proposes and the reader keeps.
it("keeps a model's proposals apart from the reader's tags until one is kept", async () => {
  const entry = await entryStore.addEntry({ raw: 'a call home' })
  await entryStore.setTags(entry.id, ['Family'])

  // A tag the entry already wears, in any case, is not proposed again.
  expect(await entryStore.proposeTags(entry.id, ['family', 'Boundaries', 'Home'])).toEqual(['Boundaries', 'Home'])
  let row = await entryStore.getEntry(entry.id)
  expect(row?.tags).toEqual(['Family'])

  await entryStore.keepTag(entry.id, 'Boundaries')
  await entryStore.dismissTag(entry.id, 'Home')
  row = await entryStore.getEntry(entry.id)
  expect(row?.tags).toEqual(['Family', 'Boundaries'])
  expect(row?.proposedTags).toBeUndefined()
})

it('keeps one spelling of a tag, and no empty ones', async () => {
  const entry = await entryStore.addEntry({ raw: 'x' })
  await entryStore.setTags(entry.id, ['  Dreams ', 'dreams', '', 'Work  life'])
  expect((await entryStore.getEntry(entry.id))?.tags).toEqual(['Dreams', 'Work life'])
})

it('saves, renames and deletes a notebook', async () => {
  await db.notebooks.clear()
  const money = await notebookStore.saveNotebook({ name: 'Money', tags: ['Finance', 'Trading'] })
  await notebookStore.saveNotebook({ name: 'Dreams', tags: ['Dreams'] })
  expect((await notebookStore.listNotebooks()).map((n) => n.name)).toEqual(['Dreams', 'Money'])

  const renamed = await notebookStore.saveNotebook({ ...money, name: 'Markets' })
  expect(renamed.createdAt).toBe(money.createdAt)
  await notebookStore.deleteNotebook(money.id)
  expect((await notebookStore.listNotebooks()).map((n) => n.name)).toEqual(['Dreams'])
})
