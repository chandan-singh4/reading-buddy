/**
 * The Dexie/IndexedDB database. Declares tables and their indexes — nothing
 * else. All reads and writes go through `repository.ts`; no other module in the
 * app may import this file.
 *
 * Storage mirrors the WP-05 structure: the path *is* the address, realised here
 * as a key. A section lives in its own row keyed `[bookId+path]`, so
 * `ch02/s03` is a direct lookup rather than a scan — which is what lets a
 * 600-page book stay cheap to read on a phone.
 */

import Dexie, { type Table } from 'dexie'

import type { StoredMiss, StoredQuestionBank } from '../challenge/types.ts'

import type {
  Anchor,
  BookId,
  BookMeta,
  ChapterIndex,
  Manifest,
  Section,
  SectionPath,
} from '../structure/index.ts'

/** A chapter index as stored: tagged with its book so tables stay flat. */
export interface StoredChapterIndex extends ChapterIndex {
  bookId: BookId
}

/** A section as stored — the atom of both retrieval and persistence. */
export interface StoredSection extends Section {
  bookId: BookId
}

/**
 * Where the reader stopped, one row per book.
 *
 * A table of its own rather than two more fields on `BookMeta`, for two
 * reasons. This is the only row in the database that is written *while reading*
 * — every few seconds, in the middle of the thing that has to stay smooth — and
 * putting it on the book row would mean rewriting the whole book record, title,
 * fingerprints and all, each time. It also keeps a reading habit separate from
 * what a book *is*: "forget where I was" should not be able to damage the book.
 */
export interface ReadingPosition {
  bookId: BookId
  /** The paragraph at the top of the screen when reading stopped. */
  anchor: Anchor
  /** ISO 8601 — what "Continue reading" and a recently-opened list sort on. */
  at: string
  /**
   * Whole-number percent through the book, 0–100, when it was known at save
   * time. `undefined` on a position saved before this existed, or before the
   * book's spine had built — the Home screen treats either as "still reading"
   * rather than guessing.
   */
  percent?: number
  /**
   * How many pages past the start of `anchor` the reader actually was.
   *
   * The anchor names the paragraph the visible page *begins in*, which is the
   * right thing to write down and the wrong thing to reopen on: a paragraph
   * long enough to run over several columns starts pages earlier than the one
   * being read. Without this, finishing a book and reopening it landed eight
   * pages short of the end — every time, because the last page of a book is
   * usually deep inside its longest closing paragraph.
   *
   * `undefined` on a position saved before this existed, which is treated as
   * zero: the old behaviour, for a place that has no better answer stored.
   */
  within?: number
}

/**
 * The file a book was imported from, kept so it can be parsed again.
 *
 * Until now the original was read once and dropped, on the reasoning that the
 * text is the book and the file is just how it arrived. That was wrong in one
 * specific, repeatedly painful way: a parsed book is a *snapshot*, so every
 * improvement to the parser leaves the existing shelf untouched, and the only
 * way to benefit was to delete each book and find its file again. Keeping the
 * bytes turns that into one tap.
 *
 * Stored as a `Blob`, which IndexedDB persists natively — no base64, no string
 * conversion, and the browser is free to keep it out of memory until asked. The
 * cost is real (roughly the size of the library again) and is why `deleteBook`
 * cascades here, and why the shelf can offer to drop them.
 */
export interface StoredSource {
  bookId: BookId
  /** The original bytes, exactly as imported. */
  file: Blob
  /** What the reader called it — the parser is chosen by this extension. */
  filename: string
  /** Bytes, denormalised so "how much is this costing me?" needs no blob read. */
  size: number
}

/**
 * One picture from a book — a figure, a plate, a diagram.
 *
 * Kept as its own row rather than inlined into the paragraph that mentions it,
 * for the reason every other table here is split the way it is: a section is
 * read on the reading screen's critical path, and a section carrying a
 * megabyte of base64 inside its JSON would be read in full every time the
 * reader turned onto it, image or no image. Here the picture is fetched only
 * by the page that actually shows it.
 *
 * `path` is the archive path the parser recorded in `image.src`
 * (`OEBPS/images/fig1.png`) — the same string the block carries, so the
 * lookup needs nothing resolved at read time.
 */
export interface StoredAsset {
  bookId: BookId
  path: string
  /** The bytes, with their media type, exactly as they were in the file. */
  data: Blob
}

/**
 * A favorite passage, saved from the book detail page (WP-48).
 *
 * Typed in by hand for now rather than selected from the reading screen —
 * the reader's anchors are paragraph-level (see `structure/types.ts`), and a
 * true in-text selection needs a character range *within* an anchor, which is
 * WP-17's job, not this one's. This table's shape doesn't change when that
 * lands; it just gains a second way to be filled.
 */
export interface StoredQuote {
  bookId: BookId
  id: string
  text: string
  /** ISO 8601 — newest first is how the detail page lists them. */
  addedAt: string
}

/**
 * A shelf of the reader's own making — "Philosophy", "For the course", "Lent
 * out". A book can belong to any number of them (`BookMeta.folderIds`).
 *
 * This shipped as "at most one", on the reasoning that a book in three folders
 * is a *tag* and tags are a different feature. The reader asked for many, so
 * many it is — and the one property that keeps it a folder rather than a tag is
 * kept deliberately: **the shelf shows each book once**, however many folders it
 * is in. The folder list narrows the library; it never duplicates it.
 *
 * The cost, paid knowingly: "sort by folder" no longer has a single answer per
 * book, so it sorts on the first of a book's folders alphabetically. That is a
 * real approximation and it is written down in `filter.ts` where it happens.
 *
 * Reading status ("Unread", "Finished") is deliberately **not** stored here.
 * Those two behave like folders on screen but are worked out from progress every
 * time they are asked for — see `library/systemFolders.ts` for why a computed
 * answer is the only one that cannot go stale.
 *
 * `name` is indexed so the library can sort and search by folder without
 * loading every book first.
 */
export interface StoredFolder {
  id: string
  name: string
  /** ISO 8601 — ties a "recently added" ordering to folders too. */
  createdAt: string
}

/**
 * A place the reader marked on purpose (WP-14).
 *
 * Deliberately *not* the same thing as `ReadingPosition`, though both are an
 * anchor in a book. A position is written for you, constantly, and there is one;
 * a bookmark is written by you, rarely, and there are as many as you like. The
 * one that matters: a position is always being overwritten, so storing a
 * bookmark alongside it would put something the reader chose to keep in a row
 * designed to be clobbered every few seconds.
 *
 * `anchor` is the paragraph at the top of the page when the ribbon was tapped,
 * which is what makes a bookmark survive a font change — a stored page *number*
 * would not, since the pages are re-laid-out whenever the type does. The same
 * reasoning as `position.ts`, and the reason there is no `page` field here.
 *
 * The chapter and section are not stored either: they are already inside the
 * anchor (`ch02-s03-p013`), and `reader/bookmarks.ts` reads them back out. A
 * denormalised copy is a second answer to the same question, free to drift.
 *
 * `label` is always a real string — the reader's own words if they gave any, and
 * the opening of the marked paragraph if they didn't. Never empty, because an
 * unnamed row in a list is a row you cannot tell from its neighbours.
 */
export interface StoredBookmark {
  bookId: BookId
  id: string
  /** The paragraph the marked page began on. */
  anchor: Anchor
  /** The reader's name for it, or the paragraph's opening words. */
  label: string
  /** ISO 8601. Kept for "when did I mark this", not for ordering — see below. */
  addedAt: string
}

/**
 * Who wrote a note. Two authors, and the reader can always tell which is which.
 *
 * Kept as a stored field rather than worked out from the text, because the
 * whole point of the distinction is that it must not be guessable: a note the
 * reader wrote and a note the tutor wrote look nothing alike on screen, and a
 * heuristic that got it wrong would put words in someone's mouth.
 */
export type NoteAuthor = 'you' | 'claude'

/**
 * A note against one paragraph — the reader's own, or the tutor's answer.
 *
 * Anchored, not paged, for the reason written out at length on `StoredBookmark`:
 * the page a note sits on changes with the type size, and the paragraph does
 * not. Chapter and section come back out of the anchor the same way too, so
 * they are not copied here.
 *
 * Device-local for now. The cloud backend has no notes table, so `Repository`
 * is deliberately untouched — see `storage/notes.ts` for the whole of that
 * decision.
 */
export interface StoredNote {
  bookId: BookId
  id: string
  /** The paragraph the note is about. */
  anchor: Anchor
  author: NoteAuthor
  text: string
  /** ISO 8601 — shown on the note, not used for ordering. */
  createdAt: string
  /**
   * The words the note is about, where it was made from a selection.
   *
   * Copied rather than pointed at. The anchor names the paragraph, and a
   * paragraph is often long; without this a highlight could not be shown as the
   * sentence the reader marked. It is a copy of the book's own text, so it is
   * never edited.
   */
  quote?: string
  /**
   * The tutor conversation these words were said in.
   *
   * Present only on an excerpt of one of Veda's answers — a line the reader
   * picked out of what she said and kept. With `author: 'claude'`, its presence
   * is what tells a kept line apart from a whole conversation, and its absence
   * is what tells the reader's own highlight apart from nothing at all.
   *
   * It is a thread id and not a copy of the exchange, so the quote can send the
   * reader back to the place the line was said. A line is worth keeping because
   * of what it answered, and a reader who cannot get back to that has kept a
   * fortune-cookie slip.
   *
   * Unindexed, like `colour`, so no schema version is needed — Dexie declares
   * only the keys it searches by, and no query asks for notes by thread.
   */
  fromThread?: string
  /**
   * A highlight's colour, as CSS — `#f2df6b`.
   *
   * Present only on a highlight. Stored rather than derived, because readers
   * put meaning in the colour: yellow for "important", blue for "look this up".
   * A theme change must not rewrite what somebody meant.
   *
   * Unindexed, so no schema version is needed for it — Dexie only declares the
   * keys it has to search by, and no query asks for notes by colour.
   */
  colour?: string
}

/**
 * One conversation with the tutor about one passage (WP-17's tail).
 *
 * The passage is stored the way every mark in this app is stored: the
 * paragraph's anchor plus the exact words, never offsets — offsets die on the
 * first re-parse, the words are re-found with `rangeOfQuote`. `excerpt` also
 * makes "is there already a thread about these words?" a plain comparison,
 * which is what keeps it to one thread per passage.
 *
 * `messages` ride inside the row rather than in a table of their own. A
 * conversation is only ever read whole — the lamp opens it, the lamp appends
 * to it — and rows that are always fetched together should travel together.
 *
 * Device-local, like notes, and for the same reason — see `storage/tutor.ts`.
 */
export interface StoredTutorThread {
  bookId: BookId
  id: string
  /** The paragraph the passage starts in. */
  anchor: Anchor
  /** The exact words the thread is about, copied from the book. */
  excerpt: string
  /**
   * How the passage is shown under the lamp: one line, a shadowed block, or a
   * figure — a plate the reader tapped, whose `excerpt` is its caption.
   *
   * A thread about a figure stores no picture. The plate is already in the
   * `assets` table, and the thread's anchor finds it again; a copy of it in
   * every thread would put the largest data in the book into the table that is
   * read most often.
   */
  kind: 'sentence' | 'paragraph' | 'figure'
  messages: {
    role: NoteAuthor
    text: string
    /** The tutor asking back rather than telling — drawn differently. */
    isProbe?: boolean
    /**
     * The model that actually produced this message, as the relay read it off
     * the response — not the one that was asked for. The two differ whenever a
     * failover happened, which is exactly when the reader wants to know.
     *
     * Absent on the reader's own messages, and on every message stored before
     * v13. Absent means "unknown", never "the current model".
     */
    model?: string
    /** Epoch milliseconds. */
    ts: number
  }[]
  /** ISO 8601. */
  createdAt: string
  updatedAt: string
}

/**
 * What one chapter left behind — a recap of the material, and an index of what
 * the reader got stuck on in it.
 *
 * Keyed `[bookId+chapterId]`, so one row per chapter and a direct lookup, the
 * same shape as every other per-book table here. `chapterId` is the chapter's
 * path (`ch02`) rather than its number, because the path is already the address
 * everywhere else in this app.
 *
 * Two fields that look alike and are not. `contentRecap` is built from the book
 * and changes only when the book does. `conversationDigest` is built from the
 * reader's tutor threads and changes every time they ask something new, which
 * is why `coversNConversations` sits beside it: it is the whole staleness test.
 * Rebuild when the chapter has gained threads since, and never otherwise — a
 * digest is a paid call, and rebuilding one that nothing changed is money for
 * the same words back.
 *
 * Device-local, like `tutor` and `notes`, and for the reason written at the top
 * of `storage/notes.ts`: the cloud backend has no table for it yet.
 */
export interface StoredDigest {
  bookId: BookId
  /** The chapter's path — `ch02`. */
  chapterId: string
  /**
   * The map step's output, one entry per digested block, in reading order.
   *
   * Kept rather than thrown away after stitching, and this is the field that
   * makes a long chapter affordable. Reading further digests only the one new
   * block and stitches the stored ones again; without it, every boundary would
   * digest the whole chapter from the beginning. See `tutor/digest.ts`.
   */
  blocks: string[]
  /** The stitched recap of the chapter — what the reader is actually shown. */
  contentRecap: string
  /** One line per confusion, `problem → resolution`. Empty when there were none. */
  conversationDigest: string
  /**
   * How many tutor threads in this chapter the digest above accounts for.
   *
   * The count, not the ids, because the only question ever asked of it is "have
   * there been more since?" — and a count answers that in an integer compare.
   */
  coversNConversations: number
  /**
   * The last section number the recap reaches.
   *
   * The recap may be built while the reader is still inside the chapter, so it
   * deliberately stops short of where they are — see `tutor/digest.ts`. This
   * says where it stops, so the screen can say "up to here" honestly rather
   * than implying the whole chapter is covered.
   */
  coversThroughSection: number
  /** ISO 8601 — when the recap was last built. */
  generatedAt: string
}

/**
 * What the Librarian and the Scribe made of one chapter.
 *
 * Keyed `[bookId+chapterId]`, the same shape as `digests` beside it, and for
 * the same reason: it is the exact address, and the loose `bookId` lets
 * `deleteBook` drop a book's summaries without listing them first.
 *
 * ## Why this is not `digests`
 *
 * The two look alike and are aimed at different places. A digest is written for
 * *this app* — it feeds "Last time", it is terse on purpose, and it exists so a
 * reader coming back after a fortnight does not have to reread. A summary is
 * written for *export*: the recap is meant to be read months later by someone
 * who no longer remembers the book, and the concepts are meant to become links
 * between notes in Obsidian.
 *
 * That is why the concepts are kept whole rather than flattened into the recap.
 * A concept name is a filename in the reader's vault. `anchor` on an item is
 * how they check the source. Neither is shown in the app today; both are the
 * whole point of the export that comes later.
 */
export interface StoredChapterSummary {
  bookId: BookId
  /**
   * The path of the thing summarised — `ch02` for a chapter, `ch02-s03` for one
   * titled section inside it.
   *
   * Two levels share one table, and one key tells them apart, because a section
   * summary *is* a chapter summary in every way that matters here: same two
   * models, same shape of result, same staleness rule. A second table would be
   * this one with a different name.
   *
   * `section` below is what a reader of the row checks. A row with no `section`
   * covers the whole chapter.
   */
  chapterId: string
  chapter: number
  chapterTitle: string
  /**
   * Which titled section this covers, 1-based, when it covers one.
   *
   * Absent on a chapter-wide summary. The two live side by side on purpose: the
   * chapter recap ties the whole thing together, and the section summaries go
   * under it. The reader asked for both.
   */
  section?: number
  /** The section's own title. Present exactly when `section` is. */
  sectionTitle?: string
  /** The Librarian's plain-language recap of the chapter. */
  recap: string
  /**
   * The concepts the Librarian found, each marked as it marked them.
   *
   * `new-addition` means the name was not on the canonical list when the
   * chapter ran, and has since been added to it. Kept per chapter as well as in
   * the `concepts` table, because the export needs to know which chapter first
   * raised an idea.
   */
  concepts: { name: string; status: 'existing-match' | 'new-addition' }[]
  /**
   * The Scribe's items, one per piece of knowledge worth keeping from the
   * reader's conversation about this chapter.
   *
   * Absent when the reader asked nothing. That is not a gap and must not be
   * treated as one — most chapters are read without a single question.
   */
  items?: {
    claim: string
    concept: string
    /** `candidate` means the Scribe proposed a name that is not yet canonical. */
    status: 'linked' | 'candidate'
    anchor: string
  }[]
  /**
   * How many tutor threads in this chapter the items above account for.
   *
   * The staleness test, exactly as `coversNConversations` is on a digest: the
   * Scribe is a paid call, so it reruns when the chapter has gained threads and
   * never otherwise.
   */
  coversNConversations: number
  /** ISO 8601 — when the Librarian last ran. */
  recapAt: string
  /**
   * The model that actually wrote the recap, as the relay reported it.
   *
   * Kept for the same reason a tutor message keeps one: the relay walks a
   * fallback chain, so the model that answered is often not the model that was
   * asked. Absent on rows written before this was recorded — that is the
   * correct state for them, not a gap to fill in with today's model.
   */
  recapModel?: string
  /** ISO 8601 — when the Scribe last ran. Absent until it has. */
  itemsAt?: string
  /** The model that wrote the items. Absent for the same reasons. */
  itemsModel?: string
}

/**
 * The canonical concept list — the controlled vocabulary both prompts read.
 *
 * Library-wide, not per book, and that is the entire value. A concept met in a
 * memoir and again in a neuroscience book must arrive at the same name both
 * times, or the reader's vault grows two notes for one idea. Both golden
 * prompts are built around this: the Librarian is told to reuse an existing
 * name exactly rather than invent a better one, and the Scribe may not invent
 * one at all.
 *
 * Not keyed by book and it does not cascade when a book is deleted. The
 * vocabulary outlives any one book, the same way `vocabulary` does for words.
 */
export interface StoredConcept {
  /** The canonical name, lowercase and singular. The primary key. */
  name: string
  /** ISO 8601 — when it entered the vocabulary. */
  addedAt: string
  /** The book whose chapter first raised it, for the export's provenance. */
  firstBookId: BookId
}

/**
 * One line in the bell on the Home screen.
 *
 * A table rather than component state, because the work that creates these runs
 * in the background and may finish while the reader is on another screen, or
 * not looking at all. An alert the app forgot because a page unmounted is an
 * alert the reader never sees.
 *
 * Two kinds, and they are opposites. `ready` is news: a summary landed, go and
 * look. `approval` is a question: this book is not the one you are reading, so
 * say whether to spend a call on it. That split is the reader's own rule — the
 * book they opened last runs on its own, everything else waits to be asked.
 */
export interface StoredAlert {
  /**
   * `${bookId}:${chapterId}`, and `chapterId` is a chapter path or a section
   * path. One line per thing summarised, and a chapter never collides with a
   * section inside it.
   */
  id: string
  /**
   * `approval` is a question. `pending` is a yes the reader has already given,
   * waiting on a model that refused. `ready` is a summary they can go and read.
   *
   * `pending` exists because a yes used to be spent in one attempt: if every
   * model was busy the call threw, the line stayed a question, and nothing
   * tried again until the reader next launched the app. The reader's answer to
   * a busy model is not to ask them again — it is to wait and try later.
   */
  kind: 'ready' | 'approval' | 'pending'
  /** ISO 8601 — when a `pending` line last tried a model. Absent until it has. */
  triedAt?: string
  /** How many times a `pending` line has been refused. Shown after a few. */
  tries?: number
  bookId: BookId
  bookTitle: string
  chapterId: string
  chapter: number
  chapterTitle: string
  /** Set when this line is about one titled section rather than the chapter. */
  section?: number
  /** The section's title. Present exactly when `section` is. */
  sectionTitle?: string
  /** ISO 8601 — the bell lists newest first. */
  at: string
  /** Whether the reader has seen it. The count on the bell is of unseen ones. */
  seen: boolean
}

/**
 * A word the reader looked up, already parsed.
 *
 * The *parsed* entry, not MW's JSON. Parsing once and keeping the result is
 * what makes a second tap on the same word instant and makes it work with no
 * signal at all — the etymology chain in particular is real work, and it is the
 * same work every time.
 *
 * Keyed by the lowercased word alone, with no book attached. A word is a word
 * wherever it was met, and looking "fundamental" up in a second book should
 * find what the reader already read about it rather than spending another of
 * the day's thousand lookups.
 *
 * No expiry. The Collegiate Dictionary does not change under us in a way that
 * matters to a reader, and a personal shelf will never hold enough words for
 * the size to be worth a sweep.
 */
export interface StoredDefinition {
  /** The lowercased headword. The primary key. */
  word: string
  /** The parsed entry, as `DefineEntry` in `reader/dictionary.ts`. */
  entry: unknown
  /** ISO 8601 — when it was looked up, so a stale entry can be refreshed. */
  fetchedAt: string
  /**
   * The parser that produced `entry`. Absent on every row written before
   * 2026-08-25, which is exactly what makes those rows re-fetchable.
   *
   * See `DEFINITION_VERSION` in `storage/words.ts` for why this exists.
   */
  v?: number
}

/**
 * A word the reader chose to keep.
 *
 * Separate from `definitions` on purpose: the cache is a copy of something MW
 * said and may be dropped at any time, while this is the reader's own decision
 * and may not. The word is the key, so saving it twice is saving it once.
 *
 * `bookId` and `anchor` record where it was met rather than what it belongs
 * to — a saved word outlives the book it was found in, so this does not
 * cascade on delete the way notes and bookmarks do.
 */
export interface StoredWord {
  word: string
  /** Where the reader was when they saved it. */
  bookId?: BookId
  anchor?: Anchor
  /** The one-line meaning, so a list can be read without a lookup each. */
  gloss?: string
  /** ISO 8601. What a vocabulary list sorts on. */
  savedAt: string
}

/**
 * One stretch of *active* reading, on this device.
 *
 * The source of truth for nearly everything on the Stats screen, and the reason
 * it can exist at all: nothing before this recorded that reading happened, only
 * where it stopped.
 *
 * `activeMs` is the time the book was open: the session starts when the book
 * opens and stops when it closes. There is no idle detector, on the reader's
 * instruction — a half-hour spent arguing with Veda about one paragraph is
 * reading, and an idle rule would have discarded it for looking like an idle
 * phone. The one guard is a per-session cap (`stats/clock.ts`), so a book left
 * open overnight is credited with a long sitting rather than a whole night.
 *
 * There is still no idle detector. What there is now is a question: after a
 * long silence the app asks whether the reader is there, and time the reader
 * says they were away — or never answers for — comes off `activeMs` and is
 * kept in `awayMs`. The app never decides this on its own without asking.
 *
 * `day` is the local calendar day the session *started*, as `YYYY-MM-DD`. A
 * session that crosses midnight is filed under the day it began. That is one
 * row on one side of a boundary rather than two rows split by arithmetic
 * nobody can verify, and the streak reads better for it: you read on Tuesday
 * night, so Tuesday is lit.
 *
 * Stored as a string rather than a Date because it is an *index* the heatmap
 * and the streak both range over, and a local calendar day is not a moment —
 * deriving it from an epoch at read time would silently move a session when
 * the reader flies somewhere.
 *
 * Device-local, like `tutor` and `notes`, and for the reason written at the top
 * of `storage/notes.ts`: the cloud backend has no such table, and adding one is
 * a Supabase table, a cached read and an outbox entry, not one method. The cost
 * is real and accepted — these numbers do not follow the reader to a second
 * device.
 */
/**
 * Which screen of a book a session was spent on.
 *
 * Declared with the row rather than with the timer that writes it, because the
 * shape of a stored row belongs to the store. `stats/timer.ts` re-exports it.
 */
export type SessionActivity =
  | 'reading'
  | 'details'
  | 'notes'
  | 'contents'
  | 'bookmarks'
  | 'chapters'
  | 'recap'
  | 'veda'

export interface StoredSession {
  id: string
  bookId: BookId
  /** Local calendar day the session started, `YYYY-MM-DD`. */
  day: string
  /** Epoch milliseconds. */
  startedAt: number
  /** Epoch milliseconds — when the book was closed, not when reading stopped. */
  endedAt: number
  /** Milliseconds of reading, capped. See `stats/clock.ts`. */
  activeMs: number
  /*
   * Where the reader had got to when this row was last written.
   *
   * Denormalised titles rather than a `SectionRef`, on purpose. The heatmap tip
   * has to name the place months later, and a book can be deleted or reimported
   * between then and now — a stored chapter *number* would need a manifest that
   * may no longer exist to become words. The words are the fact worth keeping.
   *
   * Both optional, and rows written before this existed have neither. Anything
   * reading them has to survive their absence.
   */
  chapterTitle?: string
  sectionTitle?: string
  /*
   * What the reader spent most of the visit doing, when it was not the pages.
   *
   * A visit to a book is one session across all of its screens, so a session
   * that was entirely the book details used to be filed as "Reading" with no
   * chapter. Absent means the pages, which is both the common case and what
   * every row written before this says.
   */
  activity?: SessionActivity
  /*
   * The last moment the reader touched the phone during this session.
   *
   * The clock counts time in the book and cannot tell reading from a book left
   * face-up on a table — deliberately, see `stats/clock.ts`. This is the fact
   * that tells them apart later: a session whose last touch was forty minutes
   * before it ended was not being read for those forty minutes.
   *
   * Nothing reads it to change a total yet. It is recorded now so that when the
   * check-in arrives there is a history behind it. Absent on every row written
   * before it existed, and on a session with no touch at all.
   */
  lastSeenAt?: number
  /*
   * Time inside this session that the reader was not there for.
   *
   * It is already subtracted from `activeMs`, so nothing downstream has to know
   * this field exists — a day total, a streak, a heatmap shade and a pace all
   * read `activeMs` and are right. The raw time in the book is `activeMs +
   * awayMs`, which is what makes the trim undoable: the day log can give it
   * back. See `stats/vigil.ts`.
   */
  awayMs?: number
  /*
   * Milliseconds of this session with the study lamp open — the real length of
   * the conversations, measured while they happened.
   *
   * It replaces an estimate. Before this, time with Veda was worked out
   * afterwards from the gaps between messages (`stats/vedaTime.ts`), which
   * cannot see the reader thinking about the last answer and drops any gap
   * longer than five minutes. Absent on every session recorded before this, and
   * those still fall back to the estimate.
   */
  vedaMs?: number
}

/**
 * A folder on this device that the reader imported books from.
 *
 * The `handle` is a live `FileSystemDirectoryHandle`, not a path. There is no
 * way to turn it back into a path and no way to make one from a path — the
 * browser gives it out once, at the picker, and it is the only key to that
 * folder the app will ever hold. It survives here because IndexedDB stores it
 * by structured clone; `localStorage` cannot, because a handle is not text.
 *
 * It is device-local by nature, so it never goes to the cloud. The same handle
 * on the reader's other phone would point at nothing.
 */
export interface StoredHandle {
  /** There is one folder, so there is one row: `'importFolder'`. */
  id: string
  handle: FileSystemDirectoryHandle
  /** What to call it on screen. A handle's `name` is the last path part only. */
  name: string
  /** ISO 8601. When it was last read, so the button can say "last checked …". */
  at: string
}

/**
 * How a model was asked to shape an entry, and what it wrote.
 *
 * A second copy, never a replacement. `StoredEntry.raw` is the reader's own
 * voice; this is made from it, and can be made again or thrown away. The model
 * and the level are kept because a re-shape a month later will not be the same
 * model, and the reader is owed the means to tell.
 */
export interface EntryShaped {
  /** How hard the model was asked to work — see `docs/decisions.md`. */
  level: 'tidy' | 'shape' | 'unpack'
  /** The OpenRouter slug that wrote it. */
  model: string
  /** ISO 8601 — when it was written, not when the entry was spoken. */
  at: string
  text: string
}

/**
 * A model's considered opinion on an entry (WP-67).
 *
 * Stored beside the reader's words and beside `shaped`, and the reason is the
 * same one: it is a second thing, never a replacement. The difference from a
 * shape is what it is allowed to do. Tidy, Shape and Unpack reorganise the
 * reader's own words and add nothing. This *adds* — so it is named apart, it
 * is drawn apart, and it never touches `raw`.
 */
export interface EntryCounsel {
  /**
   * How the model chose to read the entry, in its own words. Absent when it
   * wrote no heading, which is a model that disobeyed and costs nothing.
   *
   * Kept because the frame is the opinion: the same entry read as a dream and
   * read as a decision gives two different answers, and a reader who is not
   * told the frame cannot weigh what sits inside it.
   */
  angle?: string
  /** The OpenRouter slug that wrote it. */
  model: string
  /** ISO 8601 — when it was written, not when the entry was spoken. */
  at: string
  text: string
  /**
   * True when the reader has corrected `raw` since this was written.
   *
   * Set by `setRaw`, and absent on a reading that is current. A shape is made
   * again by itself after a correction; a reading is not, because an opinion
   * costs a model call the reader did not ask for. So it is marked instead,
   * and the reader decides.
   */
  stale?: boolean
}

/**
 * One answer the reader spoke back into an entry (WP-69).
 *
 * The Counsel's reading ends in questions, and the reader wanted to answer
 * them inside the entry rather than start a new one. So an entry is a short
 * conversation they have with themselves: they spoke, it asked, they spoke
 * again.
 *
 * These sit beside `raw` and never in it. Appending an answer to the
 * transcript would lose the line between what the reader said *before* a
 * question and *after* it, which is the part worth keeping.
 */
export interface EntryReply {
  /** Invented here, so one reply of many can be named again. */
  id: string
  /** ISO 8601 — when the reader started speaking this answer. */
  at: string
  /**
   * The reader's own words, as the recogniser settled them.
   *
   * Under the same rule as `StoredEntry.raw`: only the reader rewrites this.
   * No model may.
   */
  raw: string
  /**
   * A copy of the question this answers. Absent on a free "say more".
   *
   * Copied rather than referenced, for the reason `EntryLink.quote` is copied:
   * the reading it came from can be removed, or made again from a new angle,
   * and an answer whose question has gone is unreadable a year later.
   */
  question?: string
}

/**
 * The passage an entry grew out of.
 *
 * Stores the book's own words rather than an offset, for the reason set out on
 * `StoredNote.quote`: a re-parse moves offsets and does not move words.
 * `relocate` carries this across a parser fix exactly as it carries a
 * highlight.
 */
export interface EntryLink {
  bookId: BookId
  anchor: Anchor
  /** The selected words, copied. Never edited. */
  quote: string
}

/**
 * One journal entry — spoken, transcribed, kept.
 *
 * Not keyed by a book, and usually not about one. An entry about a dream
 * belongs to nobody but the reader, and even an entry that *did* grow from a
 * passage outlives the book: deleting a book clears `link` and keeps the
 * thought. A highlight dies with its book because a highlight is part of the
 * book. A thought the reader had while reading is not.
 *
 * One table rather than two. An entry is a couple of kilobytes, written once
 * and then read — unlike a reading position, which is written every few
 * seconds, or an asset, which can be a megabyte. Both of those earned a table
 * of their own; this has not.
 */
export interface StoredEntry {
  id: string
  /** ISO 8601 — when the reader started speaking. The archive's own order. */
  at: string
  /**
   * The transcript, as the recogniser settled it.
   *
   * **Only the reader ever rewrites this.** It is the whole promise of the
   * feature: their words stay theirs. Everything a model produces goes into
   * `shaped`, beside it.
   */
  raw: string
  /**
   * ISO 8601 — set when the reader corrects `raw`, and cleared again when a
   * shape is made from the corrected words. Absent on an entry nobody has
   * corrected, which is most of them.
   *
   * So its presence *beside* a `shaped` is the fact that the shape is older
   * than the words under it. Deliberately a flag that is set and cleared,
   * rather than two dates the screen compares: `shaped.at` and this one come
   * from different moments on a phone whose clock may move, and a shape that
   * is current must never read as stale because of a clock.
   */
  editedAt?: string
  shaped?: EntryShaped
  counsel?: EntryCounsel
  /**
   * What the reader said *after* a reading asked them something (WP-69).
   *
   * Absent on most entries, as `shaped` and `counsel` are. Not indexed, so it
   * needs no Dexie version of its own.
   */
  replies?: EntryReply[]
  /** Theirs, and a model's proposals once they have kept them (WP-64). */
  tags: string[]
  /**
   * Tags a model proposed and the reader has not yet kept or dismissed
   * (WP-64). Apart from `tags` on purpose: `tags` is the reader's, and a
   * notebook must never fill up with a model's guesses nobody agreed to. Not
   * indexed, so it needs no Dexie version. Absent when nothing is waiting.
   */
  proposedTags?: string[]
  /** Theirs, or one `shaped` proposed and they kept. */
  title?: string
  link?: EntryLink
}

/**
 * A saved filter over the journal, drawn as a notebook (WP-64).
 *
 * Not a store of its own: `decisions.md` settled that a notebook is a filter
 * over the one stream, so the reader never chooses one before speaking. It
 * holds an entry when the entry wears any of its tags.
 */
export interface StoredNotebook {
  id: string
  name: string
  /** An entry with any of these tags is in the notebook. */
  tags: string[]
  /** ISO 8601. */
  createdAt: string
}

export const DB_NAME = 'reading-buddy'

/**
 * Declared as an intersection rather than a `class … { books!: Table<…> }`
 * subclass on purpose: with `useDefineForClassFields` (on by default at our
 * target), class fields would emit `books = undefined` at construction and
 * clobber the tables Dexie assigns. This is Dexie's documented way around it.
 */
export type ReadingBuddyDB = Dexie & {
  books: Table<BookMeta, BookId>
  manifests: Table<Manifest, BookId>
  chapters: Table<StoredChapterIndex, [BookId, string]>
  sections: Table<StoredSection, [BookId, SectionPath]>
  positions: Table<ReadingPosition, BookId>
  sources: Table<StoredSource, BookId>
  assets: Table<StoredAsset, [BookId, string]>
  quotes: Table<StoredQuote, [BookId, string]>
  folders: Table<StoredFolder, string>
  bookmarks: Table<StoredBookmark, [BookId, string]>
  notes: Table<StoredNote, [BookId, string]>
  tutor: Table<StoredTutorThread, [BookId, string]>
  digests: Table<StoredDigest, [BookId, string]>
  definitions: Table<StoredDefinition, string>
  vocabulary: Table<StoredWord, string>
  summaries: Table<StoredChapterSummary, [BookId, string]>
  concepts: Table<StoredConcept, string>
  alerts: Table<StoredAlert, string>
  sessions: Table<StoredSession, string>
  questionBanks: Table<StoredQuestionBank, [BookId, string]>
  misses: Table<StoredMiss, string>
  handles: Table<StoredHandle, string>
  entries: Table<StoredEntry, string>
  notebooks: Table<StoredNotebook, string>
}

/**
 * Schema history. Never edit a shipped version — add a new `.version(n)` block
 * instead, so existing installs migrate rather than lose data.
 *
 * In each store string the first entry is the primary key; the rest are
 * secondary indexes. `[bookId+path]` is a compound key — the exact address.
 */
function defineSchema(db: Dexie): void {
  db.version(1).stores({
    books: 'id, title, type, importedAt',
    manifests: 'bookId',
    chapters: '[bookId+chapter], bookId',
    sections: '[bookId+path], bookId, chapter',
  })

  // v2 — `contentHash` indexed, so "have I already got this file?" is a direct
  // lookup at import rather than a scan of every book. Books imported under v1
  // simply have no hash; they are never reported as duplicates, which is the
  // right way round — a false "already on your shelf" is worse than a missed one.
  db.version(2).stores({
    books: 'id, title, type, importedAt, contentHash',
  })

  // v3 — `textSignature` indexed. Unlike `contentHash` this one can be filled
  // in for books that predate it, because it is derived from the stored text
  // rather than from the original file, which we never keep.
  db.version(3).stores({
    books: 'id, title, type, importedAt, contentHash, textSignature',
  })

  // v4 — where you stopped reading (WP-15). `at` is indexed rather than left as
  // a plain field so "continue reading" and a recently-opened list can be an
  // ordered read of a few rows instead of a scan of every book on the shelf.
  db.version(4).stores({
    positions: 'bookId, at',
  })

  // v5 — the file each book was imported from, so a parser fix can be applied
  // without the reader deleting the book and hunting down the file again. Only
  // `bookId` is indexed: this table is never searched, only fetched by book.
  // Books imported before v5 have no row here and can only be brought up to
  // date the old way — which the shelf says out loud rather than leaving the
  // reader to discover.
  db.version(5).stores({
    sources: 'bookId',
  })

  // v6 — the pictures inside a book (WP-39). Addressed exactly like a section,
  // `[bookId+path]`, because that is how a figure names its image; `bookId`
  // alone is indexed too, so deleting a book can drop all of its pictures
  // without listing them. Books imported before v6 have no rows here and show
  // captions only, until they are re-imported.
  db.version(6).stores({
    assets: '[bookId+path], bookId',
  })

  // v7 — favorite quotes (WP-48). `[bookId+id]` matches every other per-book
  // table's shape; `bookId` alone is indexed too, so deleting a book can drop
  // its quotes without listing them first, same as `assets`.
  db.version(7).stores({
    quotes: '[bookId+id], bookId',
  })

  // v8 — folders the reader makes themselves, and `folderId` indexed on a book
  // so "show me this folder" is a lookup rather than a scan of the shelf.
  //
  // No migration step: a book with no `folderId` is loose in the library, which
  // is exactly what every book already is. Nothing has to be rewritten, and a
  // reader who never makes a folder never sees one.
  db.version(8).stores({
    folders: 'id, name, createdAt',
    books: 'id, title, type, importedAt, contentHash, textSignature, folderId',
  })

  // v9 — a book may be in several folders. `*folderIds` is a *multiEntry* index:
  // one index entry per id in the array, so `where('folderIds').equals(id)` is
  // still a direct lookup rather than a scan, exactly as the single `folderId`
  // was. The old index is dropped in the same breath — leaving both would mean
  // two answers to "which folder is this in" and no rule about which wins.
  //
  // This one *does* need a migration, where v8 didn't: a book filed under v8
  // carries `folderId` and nothing else, so without the upgrade below every
  // folder the reader had made would read as empty. `upgrade` runs once, inside
  // the version change transaction, over the books table only.
  db.version(9)
    .stores({
      books: 'id, title, type, importedAt, contentHash, textSignature, *folderIds',
    })
    .upgrade((tx) =>
      tx
        .table<BookMeta & { folderId?: string }>('books')
        .toCollection()
        .modify((book) => {
          if (book.folderId === undefined) return
          // Written before the old field is removed, and never merged with an
          // existing `folderIds` — under v8 there cannot be one.
          book.folderIds = [book.folderId]
          delete book.folderId
        }),
    )

  // v10 — bookmarks (WP-14). `[bookId+id]` and a plain `bookId`, the same shape
  // as `quotes` and `assets`, for the same two reasons: the compound key is the
  // exact address, and the loose index is what lets `deleteBook` drop a book's
  // bookmarks without listing them first.
  //
  // No migration and nothing to backfill. A book with no bookmark rows has no
  // bookmarks, which is true of every book there has ever been.
  db.version(10).stores({
    bookmarks: '[bookId+id], bookId',
  })

  db.version(11).stores({
    notes: '[bookId+id], bookId',
  })

  // v12 — conversations with the tutor. The same shape as notes and for the
  // same reasons: `[bookId+id]` is the exact address, and the loose `bookId`
  // is what lets `deleteBook` drop a book's threads without listing them.
  // The passage's words are a plain field, not an index — "which thread is
  // about these words?" scans one book's few threads, and an index over long
  // strings would cost more than it saves.
  db.version(12).stores({
    tutor: '[bookId+id], bookId',
  })

  // v13 — the model that wrote each tutor message.
  //
  // No `stores` change: the field rides inside `messages`, which is already a
  // plain field on the row, so there is nothing to index and nothing to
  // migrate. The version bump exists to mark the shape change for anyone
  // reading this list.
  //
  // Old messages have no `model`, and that is the correct state for them
  // rather than a gap to backfill — nothing recorded which model answered, so
  // any value written in now would be a guess presented as a fact. They draw
  // with no label. See `StudyLamp`.
  db.version(13).stores({})

  // v14 — what a chapter left behind (stage D). The same key shape as `tutor`
  // and `notes`, for the same two reasons: `[bookId+chapterId]` is the exact
  // address, and the loose `bookId` is what lets `deleteBook` drop a book's
  // digests without listing them first.
  //
  // No migration and nothing to backfill. A chapter with no row here has no
  // digest yet, which is true of every chapter in every book today. The rows
  // fill in as the reader reads.
  db.version(14).stores({
    digests: '[bookId+chapterId], bookId',
  })

  /*
   * v15 — the dictionary. Two tables, and the split is the point.
   *
   * `definitions` is a cache: a copy of what Merriam-Webster said, keyed by the
   * word so a second tap anywhere in the shelf is free and works offline. It
   * may be dropped at any time and nothing is lost but a lookup.
   *
   * `vocabulary` is the reader's own list and may not be dropped. Same key, so
   * saving a word twice saves it once, and `savedAt` is indexed because a
   * vocabulary list is read newest first.
   *
   * Neither is keyed by book, and neither cascades when a book is deleted. A
   * word met in a book is not part of the book.
   */
  db.version(15).stores({
    definitions: 'word',
    vocabulary: 'word, savedAt',
  })

  /*
   * v16 — the Librarian and the Scribe.
   *
   * `summaries` is per chapter and cascades with its book, like `digests`.
   *
   * `concepts` does not. It is the controlled vocabulary the two prompts read,
   * and it is library-wide on purpose: the same idea met in two books must come
   * back with the same name, or the reader's vault grows a second note for it.
   * Deleting a book must not take the vocabulary down with it.
   *
   * `alerts` is what the bell shows. Indexed on `at`, because the bell lists
   * newest first. `seen` is deliberately not an index — Dexie cannot index a
   * boolean, and the unseen count is a filter over a handful of rows, not a
   * query worth an index anyway.
   *
   * No migration and nothing to backfill. A chapter with no summary has not
   * been through the two models, which is true of every chapter today.
   */
  db.version(16).stores({
    summaries: '[bookId+chapterId], bookId',
    concepts: 'name, addedAt',
    alerts: 'id, at, bookId',
  })

  /*
   * `sessions` — every stretch of active reading (WP: the Stats screen).
   *
   * Indexed on `day` because that is what the heatmap, the streak and every
   * period on the Stats screen range over; on `startedAt` because the chart's
   * Day scope buckets by hour and needs the moment, not the day; and on
   * `bookId` so deleting a book can take its sessions with it.
   *
   * No migration and nothing to backfill. Reading before this existed left no
   * record anywhere, so there is nothing to derive a session from. The
   * heatmap is empty before the first session and fills forward.
   */
  db.version(17).stores({
    sessions: 'id, day, startedAt, bookId',
  })

  /*
   * v18 — Veda's Examination.
   *
   * `questionBanks` is per chapter and cascades with its book, like `summaries`
   * and `digests`. It is a cache of written work: dropping it costs money to
   * rebuild but loses nothing the reader owns.
   *
   * `misses` does not cascade, and that is deliberate. It is keyed by concept
   * name, library-wide, exactly like `concepts` — the same idea met in two
   * books carries one name, and a reader who confuses the anima with the shadow
   * confuses them everywhere. Deleting the book they first met it in must not
   * clear the record that they are still working on it.
   *
   * `flagged` is not an index. Dexie cannot index a boolean, and the unresolved
   * set is a filter over a handful of rows.
   *
   * No migration and nothing to backfill. Nobody has sat an examination yet.
   */
  db.version(18).stores({
    questionBanks: '[bookId+chapterId], bookId',
    misses: 'concept, bookId, lastSeen',
  })

  /*
   * v19 — the folder the reader imports from (WP-43).
   *
   * One row, and no index but the key. Nothing queries this table; it is asked
   * one question — "is there a folder?" — and the answer is a single `get`.
   *
   * Nothing to migrate. A reader who imported a folder before this existed did
   * so through a file input, which hands over files and no handle. Their folder
   * is unrecoverable and the button stays hidden until they import one again.
   */
  db.version(19).stores({
    handles: 'id',
  })

  /*
   * v20 — the journal (WP-60).
   *
   * `at` is indexed because the archive is drawn newest first, and that is the
   * only order it is ever asked for. `*tags` is multiEntry: an entry wears
   * several tags, and the saved filters (WP-64) ask which entries wear one.
   * `link.bookId` is a dotted path, so a book can show the thoughts it started
   * without reading every entry in the journal.
   *
   * The indexes for WP-63 and WP-64 are declared now although nothing reads
   * them yet. A field costs a line; a second migration costs every install.
   *
   * Nothing to migrate. No entry has ever been written.
   */
  db.version(20).stores({
    entries: 'id, at, *tags, link.bookId',
  })

  // v21 — WP-64. Saved filters over the journal, drawn as notebooks. A new
  // table and nothing to migrate.
  db.version(21).stores({
    notebooks: 'id, name',
  })

  /*
   * No schema change for `StoredSession.chapterTitle` / `sectionTitle`. Dexie only
   * declares *indexes*, and neither field is one — nothing queries by chapter.
   * A version block with an unchanged store string would migrate every install
   * to say nothing. Old rows simply have the fields missing, which is a state
   * the heatmap tip already has to handle for other reasons.
   */
}

export function createDb(name: string = DB_NAME): ReadingBuddyDB {
  const db = new Dexie(name) as ReadingBuddyDB
  defineSchema(db)
  return db
}

/** The app-wide instance. Tests build their own via `createDb`. */
export const db: ReadingBuddyDB = createDb()
