# Active task

**What's in here:** the one task in flight and the exact files to open for it.
Read this first every session. Add a path to "Files in scope" before you open
it.

## Task

**Nothing is in flight.** WP-68 and WP-69 both shipped on 2026-12-27 and are
merged into `main`. See `docs/progress.md` for what each one does.

**WP-69 is not tried on the phone yet.** The reader must speak one answer into
a real entry. Two things only a phone can show: the sheet rises over the entry
and the question stays readable above the box, and the answer appears under the
entry with the question above it.

**Also shipped 2026-12-27, none of them waypoints.** The bell panel is no
longer cut by the home page's bridge, the library's selection bar no longer
covers the ☰ menu, and the summaries page opens on the chapter — or the part —
the reader last finished.

**Next, when the reader picks one.** `docs/backlog.md` has WP-64 (tags and
saved filters) and WP-66 (the journal in the backup) open in Leg 6. WP-66 is
the one WP-69 leans on: no entry and no reply reaches Supabase until it is
built, so the journal lives on one device.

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
