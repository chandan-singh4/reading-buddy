# Active task

**What's in here:** the one task in flight and the exact files to open for it.
Read this first every session. Add a path to "Files in scope" before you open
it.

## Task

**Shipped, not tried on a phone: the Journal home redesign ("Elevated
Paper").** Not a waypoint. The reader approved the plan on 2026-12-31 and
it is on `main`. WP-66 and WP-64 wait.

- Three palettes (Warm Paper, Crisp Ivory, Evening Ink) for the journal
  only. The reader keeps its own themes.
- Literata as the serif. No new font.
- Four views: Feed, Index, Calendar, Themes. Themes shows "Needs reply"
  and any tags until WP-64 fills the tags.
- A floating "Speak a thought" dock at the bottom.

### Files in scope

- `web/src/pages/Journal.tsx`, `Journal.module.css`, `Journal.test.tsx` — the screen.
- `web/src/pages/Entry.tsx` — one line, so the entry screen uses the palette.
- `web/src/journal/surface.ts`, `surface.css` (new) — the palettes.
- `web/src/journal/filters.ts` (new) — search, day and "needs reply".
- `web/src/journal/home/*` (new) — header, week strip, calendar, cards.
- `web/src/storage/db.ts` — read only, for `StoredEntry`.
- `web/src/styles/theme.css`, `fonts.css` — read only, for token names.

## Earlier: nothing was in flight

**Nothing is in flight.** Everything from 2026-12-27 is merged into `main` and
deployed. Build green: 2,785 tests across 172 files.

**The reader picks the next one.** Two waypoints are open in Leg 6, and one of
them is the one that matters.

### WP-66 — the journal in the backup (recommended)

`entries` is not in `SYNCED_TABLES`. No entry and no reply has ever left the
phone. The journal now holds spoken thoughts, model readings of them, and the
reader's answers to those readings — all of it on one device, one dropped phone
from gone. WP-69 leans on this directly.

A reply sits inside its entry row, so WP-66 carries the replies with no extra
work. That was chosen for this reason.

**Read before building:** `storage/sync/sync.ts` (`SYNCED_TABLES` and the dirty
hook), `storage/sync/remote.ts` (`userId()` returns nothing without a live
session, and every push error is swallowed), `docs/decisions.md` on the journal,
2026-10-18.

**Blocked on a proof, not on code.** See chore 2 below. Nobody has seen one row
from the phone in `user_rows`, so WP-66 would be built on a backup nobody has
watched work.

### WP-64 — tags and saved filters

One stream, tags a model proposes and the reader keeps, filters that read like
notebooks. `decisions.md` settles that Shape proposes the tags. `backlog.md`
holds the ticket.

## Not tried on a phone — WP-69

The reader spoke one answer into one entry on 2026-12-27 and found it. Four
things are built and unproven:

1. "Say more", the door for a thought that answers no question.
2. "Correct it" on a reply.
3. "Remove" on a reply, which asks twice.
4. "Read it again, with what I said after".

## Open question, waiting on the reader — no code yet

**What the ☰ drawer should list.** It lists Home, Library, Stats and Settings.
The reader asked whether those belong to the journal half at all. My
counter-proposal, not answered: keep the ☰ where it is and let its list follow
the open half — reading gives Home, Library, Stats, Settings; the journal gives
Home, Archive, Settings; the even door gives all of them.

## Three chores for the reader — none needs code

1. **Run Library → Update.** It moves the shelf to `PARSER_VERSION` 39 and
   brings back the marks that versions 37 and 38 stranded. Open since
   2026-10-16.
2. **Prove the backup on the phone.** The oldest open proof in the build, and
   the thing WP-66 waits on. Open the app with a signal, wait 10 seconds, then
   look in Supabase → Table Editor → `user_rows` for rows with `tbl` = `notes`
   and `tbl` = `tutor`. Make one new highlight; a new `notes` row must appear
   in a minute. If the table stays empty, look at `storage/sync/remote.ts`
   first: `userId()` returns nothing without a live session, and every push
   error is swallowed, so an empty table proves nothing by itself.
3. **Open the model picker** and say whether the free list grew past six.
