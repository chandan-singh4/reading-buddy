# Active task

**What's in here:** the one task in flight and the exact files to open for it.
Read this first every session. Add a path to "Files in scope" before you open
it.

## Task

**WP-68 is shipped (2026-12-27).** It is merged into `main` and deployed. See
`docs/progress.md` for what it does.

**Next: WP-69 — answer the Counsel, inside the same entry.** No ticket yet, and
no code. The reader asked for it on 2026-12-27:

> "I used the Read it back to me, and then it gave me questions. And those
> questions are really insightful... I want to actually journal on those
> questions, but I don't want to make a new journal entry. I want it to be part
> of the same journal entry."

So an entry stops being one block of speaking. It becomes a short conversation
the reader has with themselves: they spoke, the Counsel asked, they spoke again.

### The shape we agreed, in brainstorm

A `replies` list on the entry row.

- `raw` never moves. The promise holds.
- Each reply keeps its own time, and a **copy of the question it answers**. A
  copy survives the thing it came from, for the same reason `link.quote` and
  `StoredNote.quote` are copies. The reader can remove the reading, or read the
  entry again from a new angle, and the answer still makes sense.
- The replies sit inside the entry row, so `storage/sync/` copies them to
  Supabase with no new work.

Three builds were ruled out. Adding the reply to the end of `raw` breaks the
promise and loses the line between what the reader said before a question and
after it. A general `turns` list is the most honest long-run shape and the most
expensive now; `replies` can grow into it. A separate entry with a `parent` is
still a new row in the stream, which is the thing the reader did not want.

Two pieces are already built and fit this. `SpeakSheet` takes a `prompt`, which
it shows and never saves (WP-65). `SpeakSheet` takes a `link`, which proved the
pattern of tying one speaking to a source and copying that source's words
(WP-63). The sheet needs one addition: a reply must keep a copy of its question.

### Five questions for the reader — answer these before the ticket

1. **Reply to one question, or to the whole reading?** Beside each question in
   "Worth asking yourself" is sharper. A single "Say more" under the reading is
   simpler and vaguer. My lean: per question, and a plain "Say more" as well.
2. **Does a reply change the shaped copy?** My lean: no. The reader already
   approved that shape, and a reply must not rewrite it behind them.
3. **Does a reply make the reading stale?** My lean: no. The reading caused the
   reply, so it is the parent and not out of date. A separate press — "read it
   again, with what I said after" — is worth building in the same task.
4. **Which day does the entry sit on in the stream?** It was spoken on one day
   and answered on another. My lean: the entry keeps its own day, and the card
   says it grew. This one is taste, and it is the reader's.
5. **Can a reply be corrected and deleted?** My lean: yes, each on its own, and
   deleting a reply must never be able to touch `raw`.

### One thing to watch

Nothing stops this from becoming a chat with a model. The journal is not that.
Keep the asking manual: the app never asks a follow-up by itself, and a new
question arrives only when the reader presses for a new reading.

### Files in scope — once the ticket exists

- `web/src/storage/db.ts` — `StoredEntry`, and the new field.
- `web/src/storage/journal.ts` — the store. Only `setRaw` writes `raw`.
- `web/src/pages/Entry.tsx` — where a reply is shown and asked for.
- `web/src/journal/SpeakSheet.tsx` — it takes `prompt` today and drops it.
- `docs/backlog.md` — where the WP-69 ticket goes.

## Open question, waiting on the reader — no code yet

**What the ☰ drawer should list.** It lists Home, Library, Stats and Settings.
The reader asked whether those belong to the journal half at all. My
counter-proposal, not answered: keep the ☰ where it is and let its list follow
the open half — reading gives Home, Library, Stats, Settings; the journal gives
Home, Archive, Settings; the even door gives all of them.

## Three chores for the reader — none needs code, none blocks WP-68

1. **Run Library → Update.** It moves the shelf to `PARSER_VERSION` 39 and
   brings back the marks that versions 37 and 38 stranded.
2. **Prove the backup on the phone.** Open the app with a signal, wait 10
   seconds, then look in Supabase → Table Editor → `user_rows` for rows with
   `tbl` = `notes` and `tbl` = `tutor`. Make one new highlight; a new `notes`
   row must appear in a minute. If the table stays empty, look at
   `storage/sync/remote.ts` first: `userId()` returns nothing without a live
   session, and every push error is swallowed, so an empty table proves
   nothing by itself.
3. **Open the model picker** and say whether the free list grew past six.
