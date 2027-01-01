/**
 * The journal — thoughts the reader speaks, and the shapes a model gives them.
 *
 * ## Why this is not on `Repository`
 *
 * The same reason `notes.ts` is not, set out there in full: `Repository` is a
 * type three implementations are checked against, so a method on it is a cloud
 * table, a cached read, an outbox entry and a migration — not a method.
 *
 * Entries are device-local until WP-66 does that work, and this module is the
 * whole cost of the decision. When the cloud gains an entries table these
 * functions move onto `Repository` and every caller keeps the signature it
 * already has.
 */

import {
  db as defaultDb,
  type EntryCounsel,
  type EntryLink,
  type EntryReply,
  type EntryShaped,
  type ReadingBuddyDB,
  type StoredEntry,
  type StoredNotebook,
} from './db.ts'

/** Everything an entry needs that isn't invented in here. */
export interface NewEntry {
  /** The transcript, as the recogniser settled it. */
  raw: string
  /** Set where the entry grew out of a passage of a book (WP-63). */
  link?: EntryLink
  /** When the reader started speaking. Defaults to now. */
  at?: Date
}

/** Built against a database so tests can hand it a scratch one. */
export function createEntryStore(database: ReadingBuddyDB = defaultDb) {
  return {
    /**
     * Write an entry. Returns the row, as `addNote` does, because the id is
     * invented in here and the caller has to be able to name it again.
     */
    async addEntry(entry: NewEntry): Promise<StoredEntry> {
      const row: StoredEntry = {
        id: crypto.randomUUID(),
        // The moment the reader began speaking, not the moment they stopped.
        // A ten-minute ramble belongs to the hour it started in.
        at: (entry.at ?? new Date()).toISOString(),
        raw: entry.raw,
        // Always an array, never absent. `*tags` is a multiEntry index, and a
        // row whose indexed field is missing is in no entry of that index at
        // all — an untagged entry would be invisible to every tag query.
        tags: [],
        // Written only when it exists: an undefined field on a Dexie row is
        // stored as a present key holding nothing, which `link.bookId` would
        // then have to tell apart from a real tie to a book.
        ...(entry.link ? { link: entry.link } : {}),
      }
      await database.entries.put(row)
      return row
    },

    /**
     * Entries, newest first.
     *
     * The one order the journal is ever drawn in — unlike notes, whose order is
     * the book's rather than the clock's. A thought has no page to sit on.
     */
    async listEntries(limit?: number): Promise<StoredEntry[]> {
      const newestFirst = database.entries.orderBy('at').reverse()
      return limit === undefined ? newestFirst.toArray() : newestFirst.limit(limit).toArray()
    },

    async getEntry(id: string): Promise<StoredEntry | undefined> {
      return database.entries.get(id)
    },

    /**
     * Store a shape beside the reader's words (WP-62).
     *
     * Note what this cannot do: it cannot write `raw`. `decisions.md` settles
     * that the raw transcript is canonical and a shape is derived from it, so
     * no shaping path may touch the reader's own words. The one function that
     * writes `raw` is `setRaw`, and it is only ever called by the reader's own
     * hand on the keyboard.
     *
     * A second call replaces the shape. The reader asked for a different
     * strength, or asked again for the same one, and two shapes of one entry
     * is a choice nobody wanted to be offered.
     */
    async setShaped(id: string, shaped: EntryShaped, title?: string): Promise<void> {
      await database.entries.update(id, {
        shaped,
        // The shape has caught up with the words, so the "older words" mark
        // comes off. See `editedAt` on `StoredEntry` for why this is a flag
        // and not a date the screen compares.
        editedAt: undefined,
        // Only the two stronger levels write one, and a title from a shape the
        // reader has just replaced must not outlive it.
        ...(title ? { title } : { title: undefined }),
      })
    },

    /**
     * The reader corrected their own words (2026-10-19).
     *
     * The only function in this file that writes `raw`, and the rule it sits
     * under is "a model may not overwrite the reader", not "nobody may". The
     * recogniser mishears, and a transcript the reader cannot fix is not their
     * words either.
     *
     * The shape is deliberately left alone here. It is now derived from words
     * that no longer exist, and the caller is the one that knows whether it can
     * make a new one — see `Entry.tsx`, which re-shapes at the same strength
     * and says so when it cannot.
     *
     * `editedAt` is stamped so that "cannot" is never silent. A re-shape can
     * fail, and a reader on an older build never had one, so the screen has to
     * be able to see for itself that a shape is older than the words under it.
     */
    async setRaw(id: string, raw: string): Promise<void> {
      /*
       * Read first, because a reading has to be marked and Dexie's `update`
       * cannot write a field that depends on the row it is writing to.
       *
       * The shape and the reading go stale in the same moment and are treated
       * differently on purpose. `Entry.tsx` makes the shape again by itself:
       * it is the same words in a better order, and the reader already asked
       * for that order. An opinion is not the same words — remaking it spends
       * a model call on an answer the reader did not ask for twice, and may
       * come back saying something different. So it is marked, and the reader
       * decides.
       */
      const row = await database.entries.get(id)
      await database.entries.update(id, {
        raw,
        editedAt: new Date().toISOString(),
        ...(row?.counsel ? { counsel: { ...row.counsel, stale: true } } : {}),
      })
    },

    /**
     * Keep a model's reading of the entry (WP-67).
     *
     * Beside the words, never over them, exactly as `setShaped` is. Writing a
     * reading clears `stale`: this one was made from the words as they now
     * stand.
     */
    async setCounsel(id: string, counsel: EntryCounsel): Promise<void> {
      await database.entries.update(id, { counsel })
    },

    /** Throw the reading away. The words and the shape are untouched. */
    async clearCounsel(id: string): Promise<void> {
      await database.entries.update(id, { counsel: undefined })
    },

    /**
     * The reader answered a question the reading asked (WP-69).
     *
     * Appended, never merged into `raw`. The transcript is what the reader
     * said before anything asked them anything, and that boundary is the point
     * of keeping the two apart.
     *
     * Three things this deliberately does not do.
     *
     * 1. It does not stamp `editedAt`. That flag means "the shape is older
     *    than the words under it", and `raw` has not moved, so the shape is
     *    still a true shape of it.
     * 2. It does not mark the reading stale. The reading *caused* this answer,
     *    so it is the parent of it and not out of date. `setRaw` marks a
     *    reading stale because the words it read have changed; these have not.
     * 3. It does not ask for a new reading. The journal is not a chat with a
     *    model. A follow-up question arrives only when the reader presses for
     *    one.
     */
    async addReply(
      id: string,
      reply: { raw: string; question?: string; at?: Date },
    ): Promise<EntryReply> {
      const row: EntryReply = {
        id: crypto.randomUUID(),
        // When they began speaking, as `addEntry` does and for the same
        // reason: Keep is a separate tap from Stop.
        at: (reply.at ?? new Date()).toISOString(),
        raw: reply.raw,
        // Written only when it exists, so an absent key is never stored as a
        // present key holding nothing.
        ...(reply.question ? { question: reply.question } : {}),
      }
      /*
       * Read, append, write. Dexie's `update` cannot add to a list it is
       * writing to, and two answers spoken in one minute must not lose one
       * another.
       */
      const entry = await database.entries.get(id)
      if (!entry) throw new Error('that entry is not there')
      await database.entries.update(id, { replies: [...(entry.replies ?? []), row] })
      return row
    },

    /**
     * The reader corrected one of their own answers (WP-69).
     *
     * The second function in this file that writes a reader's words, and it
     * sits under the same rule as `setRaw`: the recogniser mishears, and words
     * the reader cannot fix are not their words either. It writes one reply's
     * `raw` and touches nothing else — not the entry's `raw`, not the shape,
     * not the reading.
     */
    async setReply(id: string, replyId: string, raw: string): Promise<void> {
      const entry = await database.entries.get(id)
      if (!entry?.replies) return
      await database.entries.update(id, {
        replies: entry.replies.map((reply) => (reply.id === replyId ? { ...reply, raw } : reply)),
      })
    },

    /**
     * Throw one answer away (WP-69).
     *
     * It can reach exactly one reply and nothing else. The entry's own words
     * are not reachable from here at all, which is the point: a reader tidying
     * up their answers must never be one mis-tap from losing the thought those
     * answers hang off.
     */
    async deleteReply(id: string, replyId: string): Promise<void> {
      const entry = await database.entries.get(id)
      if (!entry?.replies) return
      const left = entry.replies.filter((reply) => reply.id !== replyId)
      // Back to absent when the last one goes, rather than an empty list: that
      // is the state every entry that was never answered is in.
      await database.entries.update(id, { replies: left.length > 0 ? left : undefined })
    },

    /** Throw the shape away. The reader's own words are untouched. */
    async clearShaped(id: string): Promise<void> {
      await database.entries.update(id, { shaped: undefined, title: undefined })
    },

    /** Every tag the reader has kept, once each, A to Z. */
    async allTags(): Promise<string[]> {
      const keys = await database.entries.orderBy('tags').uniqueKeys()
      return unique(keys.map(String)).sort((a, b) => a.localeCompare(b))
    },

    /** The reader's own tags, as they left them (WP-64). */
    async setTags(id: string, tags: string[]): Promise<void> {
      await database.entries.update(id, { tags: unique(tags) })
    },

    /**
     * A model's proposals. Only the ones the entry does not already wear are
     * kept, and they replace any earlier proposals: a new shape is a new
     * reading of the words, and the old guesses were about the old one.
     */
    async proposeTags(id: string, proposals: string[]): Promise<string[]> {
      const row = await database.entries.get(id)
      if (!row) return []
      const worn = new Set(row.tags.map(fold))
      const fresh = unique(proposals).filter((tag) => !worn.has(fold(tag)))
      await database.entries.update(id, { proposedTags: fresh.length > 0 ? fresh : undefined })
      return fresh
    },

    /** Keep one proposal: it moves into the reader's tags. */
    async keepTag(id: string, tag: string): Promise<void> {
      const row = await database.entries.get(id)
      if (!row) return
      const left = (row.proposedTags ?? []).filter((t) => fold(t) !== fold(tag))
      await database.entries.update(id, {
        tags: unique([...row.tags, tag]),
        proposedTags: left.length > 0 ? left : undefined,
      })
    },

    async dismissTag(id: string, tag: string): Promise<void> {
      const row = await database.entries.get(id)
      if (!row) return
      const left = (row.proposedTags ?? []).filter((t) => fold(t) !== fold(tag))
      await database.entries.update(id, { proposedTags: left.length > 0 ? left : undefined })
    },

    async deleteEntry(id: string): Promise<void> {
      await database.entries.delete(id)
    },
  }
}

/** The app-wide entry store. */
export const entryStore = createEntryStore()

/** Tags compare without case: "family" and "Family" are one tag. */
function fold(tag: string): string {
  return tag.trim().toLowerCase()
}

/** Trimmed, empty ones dropped, and the first spelling of each tag kept. */
function unique(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags) {
    const tag = raw.trim().replace(/\s+/gu, ' ')
    if (!tag || seen.has(fold(tag))) continue
    seen.add(fold(tag))
    out.push(tag)
  }
  return out
}

/** Saved filters over the journal, drawn as notebooks (WP-64). */
export function createNotebookStore(database: ReadingBuddyDB = defaultDb) {
  return {
    async listNotebooks(): Promise<StoredNotebook[]> {
      return (await database.notebooks.toArray()).sort((a, b) => a.name.localeCompare(b.name))
    },

    async saveNotebook(notebook: { id?: string; name: string; tags: string[] }): Promise<StoredNotebook> {
      const before = notebook.id ? await database.notebooks.get(notebook.id) : undefined
      const row: StoredNotebook = {
        id: notebook.id ?? crypto.randomUUID(),
        name: notebook.name.trim() || 'Untitled notebook',
        tags: unique(notebook.tags),
        createdAt: before?.createdAt ?? new Date().toISOString(),
      }
      await database.notebooks.put(row)
      return row
    },

    async deleteNotebook(id: string): Promise<void> {
      await database.notebooks.delete(id)
    },
  }
}

export const notebookStore = createNotebookStore()
