> **What's in here (read at every startup).** A living snapshot of where the
> build stands — recently finished work, what's in flight, current blockers, and
> the immediate next moves. It's the "you are here" pin: read it first every
> session so you know the state without inspecting git history or the codebase.
> Kept deliberately short — only the last handful of done items survive, older
> history is dropped. Updated at the end of every session by `/wrap-session`. If
> this file and the code ever disagree, trust the code and fix this file.

---

**Current leg:** Leg 3 — The Tutor
**The walking skeleton is standing (2026-08-25).** Import → render → select →
Ask → a streamed answer works end to end. WP-17, 19, 20, 25 and 29 are closed.
Breadth is now allowed.

### In flight

- **Not tried on a phone: WP-69, the replies.** The reader spoke one answer
  into one entry on 2026-12-27 and found it. Nothing else has been used: the
  "Say more" door, correcting a reply, deleting one, and "read it again, with
  what I said after" are all built and all unproven.
- **One chore is still open from 2026-10-16:** run **Library → Update** one
  time. It moves the shelf to `PARSER_VERSION` 39 and brings back the marks
  that versions 37 and 38 stranded. Nothing was ever deleted.
- **Not proved yet: rows from the phone in `user_rows`.** WP-66 added a
  Backup card in Settings that answers this on the phone. `storage/sync/` copies
  eleven tables to Supabase. The reader ran `0008_user_rows.sql` and the table
  exists. Nobody has seen one row from the phone in it. This is the oldest open
  proof in the build.
- **Not proved yet: a longer free model list.** The roster asked each provider
  for tool-capable models only, which cut OpenRouter's free column to six rows.
  The filter is gone. This container has no provider keys, so only the phone can
  show whether the list grew.
- **OpenRouter has deprecated the `web` plugin.** "Still true?" uses
  `plugins: [{ id: 'web' }]`. The replacement is the `openrouter:web_search`
  server tool, which *does* need a tool-capable model. Nothing is broken today.
  It is a real ticking item and it is its own task, not a filter change.
- **Check the deploy, do not assume it.** A helper file under `api/` with no
  default export failed the Vercel build and five commits sat on `main`
  undeployed. To prove a deploy: fetch the live `index.html`, read the
  `assets/index-*.js` hash, and compare it with the one in `web/dist`.
- **Nothing mid-edit.** Everything is merged and pushed (`main` at
  `5b3f8f9`). Build green: 2,873 tests across 183 files.
- **Not tried on a phone: everything shipped on 2027-01-01.** WP-64 (tags,
  notebooks), the Statistics redesign and the night light. The first real tag
  proposals and the night light's strength are proved only on the phone.
- **A screen's layer numbers must be contained by that screen.** `.content` is
  positioned with no `z-index`, so it contains nothing, and a page root that
  stacks anything needs `isolation: isolate`. Two bugs came from this in one
  day. `.door` and `.page` now have it; no other screen leaks. Stacking needs
  a real layout engine, so jsdom cannot catch the next one.
- **One question open, waiting on the reader.** The ☰ drawer lists Home,
  Library, Stats and Settings. The reader asked whether those belong to the
  journal half at all. My counter-proposal: keep the ☰ where it is and let its
  list follow the open half — reading gives Home, Library, Stats, Settings; the
  journal gives Home, Archive, Settings; even gives all of them. Not answered,
  so not built.
- **No ceiling on spending — accepted, because every model is free.** Two
  models run unasked (the Scribe and the digest). The queue skips finished work
  and only the most recently opened book runs by itself. There is no cap beyond
  that. The reader deferred WP-27 on 2026-10-16 for this reason. **Watch two
  things:** Gemini 4 Argon is a paid model and it sits in the picker for a key
  that can pay, and a free tier caps requests, not money. If a quota starts to
  bite, reopen WP-27.
- **A book left open counts.** The idle rule was removed on the reader's
  instruction, so the only guard is a six-hour cap per session. If a forgotten
  book starts inflating the numbers, the fix is a smaller cap, not a new pause
  rule.
- **One Veda's Quote stays under Veda, by the reader's choice.** The vault held
  one kept line, and no thread matched it. Do not try to link it again.
- **A screen must import `repository` from `storage/index.ts`.** Four screens
  imported `storage/repository.ts`, which is the device store only. The reader's
  library is in the cloud, so every summary page read an empty database and
  showed nothing. `summary/repository.test.ts` reads the imports of every file
  in `summary/`, `pages/` and `tutor/` and fails on a new offender.
- **`api/tutor.ts` has no tests.** There is no test harness under `api/`. The
  client half is covered instead (`watched.test.ts`, `askMemory.test.ts`).
- **The update prompt now has a second door.** The reader reported that the
  prompt did not appear one time, which left the phone on old code with no way
  to move it. A waiting build is now the top line in the bell, and it keeps
  counting until the update is taken.
- **Define needs its keys wherever it runs.** `MW_COLLEGIATE_KEY` (required) and
  `MW_THESAURUS_KEY` (optional) are set locally and on Vercel. A new machine, or
  a new deploy target, needs them again. Two free and separate registrations at
  <https://dictionaryapi.com>. Never prefix either with `VITE_`.
- **Two test flakes, neither ours.** `HandDrawn.tsx` reports one unhandled error
  at jsdom teardown in a full run; it makes `npm test` exit non-zero although
  every test passes, and it reproduces on the commit before WP-16, so it is
  older than the work that found it. `Reader.test.tsx` → "crosses into the next
  chapter" failed one time on 2026-09-25 and has passed since. Cause not found
  for either. The first is worth a small task of its own.
  A third shape of the same thing: a full run fails exactly one test, and which
  test it is changes between runs (`tabHistory`, `Reader`). Each passes alone,
  and it reproduces on an untouched `HEAD`. It is load order, not the work.

### Recently done

- **Night light in the reader (shipped 2027-01-01).** Build green: 2,873
  tests across 183 files.
  - Aa → Themes → "Night light" switch. ⓘ opens a noon-to-noon chart, with
    tonight's sunset and sunrise, and a time zone picker.
  - The sun times come from a city for the time zone. No location is used.
  - **Not tried on a phone.**

- **Statistics redesign (shipped 2027-01-01).** Build green: 2,863 tests
  across 181 files.
  - The streak card keeps 🔥 and gains a row of personal bests.
  - The heatmap shows a year line and M / W / F. The closed week has
    dashed future days (no times in the squares) and "Expand year ▾".
  - The hero line uses exact time. The goal has a pace line. An empty day's
    focus window shows the usual 30-day curve.
  - The Veda card shows study depth, highlights an hour and one summary line.
  - Books & Time has bars and green book pins. Tap any bar to list its
    books and time. A gain is green and a drop is rust. There is a new weekday rhythm
    card, and Genres has "By books | By hours".
  - The old serif fonts stay, at the reader's choice. Digits are lining, so
    "0m" no longer reads as "om". The titles share the brown accent.
  - **Not tried on a phone.**

- **WP-64 — tags and notebooks (shipped 2027-01-01).** Build green: 2,848
  tests across 178 files.
  - After every shape, a new `tags` module proposes up to 3 tags. They show
    as dashed chips on the entry. A tap keeps one. "+ Add tag" and
    "Suggest tags" are beside them.
  - The Themes view is now **Notebooks**. A notebook is a name and some
    tags. "+ New notebook" and "Edit" open a sheet. "Save as notebook"
    turns a tag filter into one.
  - `notebooks` is a new Dexie table (v21) and a synced table.
  - **Not tried on a phone.** The tag prompt is proved only there.

- **WP-66 — the journal in the backup (shipped 2026-12-31).** Build green:
  2,835 tests across 177 files.
  - `entries` is in `SYNCED_TABLES`. Replies go with their entry.
  - The first upload now runs once for each table. A phone that synced
    before WP-66 uploads its old entries on its next sync.
  - Settings has a **Backup** card: the last backup, the last error, the
    changes waiting, and "Back up now".
  - The Obsidian export has a `Journal` folder. One note for each entry:
    your words, the shape, the model's reading, and your replies.
  - **Not tried on a phone.** The Backup card is now the proof. If it says
    "Backed up", rows are in `user_rows`.

- **The journal home is redesigned, "Elevated Paper" (2026-12-31).** Not a
  waypoint. Build green: 2,804 tests across 174 files.
  - The journal has its own three palettes: Warm Paper, Crisp Ivory and
    Evening Ink. They are on `<html data-journal-surface>` while a journal
    screen is open. The reader's 11 themes do not change.
  - A Reading | Journal switch replaces "← Reading". Search and the palette
    button sit at the top right.
  - Four views: Feed, Index, Calendar and Themes. The view, the day and the
    group are in the URL, so Back from an entry returns to the same view.
  - "Needs reply" means a reading asks questions and no reply exists.
  - Themes shows "Needs reply" and the tags. Tags stay empty until WP-64.
  - "Speak a thought" is a floating pill at the bottom.
  - **The Index shows one week or one month at a time (same day).** The
    reader found Feed and Index were the same list. The Feed stays the
    whole stream. The Index has a Week | Month switch and ‹ › arrows. The
    arrows stop at the current period. A week starts on Sunday, as in the
    calendar (`WEEK_STARTS_ON` in `journal/filters.ts`). The week strip is
    now in the Feed only.
  - **Year mode, tiles, swipe and a recap (same day).** Year shows 12
    month tiles. Month shows week tiles. A tap opens one level down. A
    week tile counts the whole week, also its days in the next or previous
    month. A left or right swipe turns the page, the same as the arrows.
  - **The Recap** is a new module, `recap`, in `api/tutor.ts`. It writes two
    or three sentences about a period, from the entries only. It runs only
    when the reader taps "Sum up this week". The answer stays in
    `localStorage` for each period. It is not synced. A card says when the
    entries changed after the recap was written. `api/tutor.ts` has no
    tests, so the prompt is proved only on the phone.
  - **The journal reopens on the page the reader left (same day).** The
    view and its week, month, day or group are kept in `localStorage`
    (`rb.journal.lastPage`). A bare `/journal` restores them. An address
    that names a page wins. The page is drawn from the saved value in the
    first frame, then the address is replaced. React Router ignores a
    navigation made in a layout effect on arrival, so the first try failed.

### Blockers
- **None.** Supabase's email allowance (a few sign-in messages an hour on the
  free mailer) bit once on 2026-08-09 and cleared itself; connect real SMTP
  under Authentication → Emails if it ever gets in the way again.

### Next up

**Nothing is in flight. The reader picks.** Leg 6 is closed: WP-64 and WP-66
shipped.

- **Prove the backup on the phone.** Settings → Backup shows the last save.
  No row from the phone has ever been seen in `user_rows`. It is the oldest
  open proof, and the journal now depends on it.
- **Move "Still true?" off OpenRouter's deprecated `web` plugin** to the
  `openrouter:web_search` server tool. Its own task.
- **The ☰ drawer question** (see In flight) is still waiting on the reader.
- **Tune from phone use:** the night light's amber (`MAX_WARMTH` in
  `reader/nightLight.ts`), and the tag prompt in `api/tutor.ts`.
- **Cheap follow-ons:** favourites, and rename or delete a folder from the
  filter sheet (`repository.renameFolder` and `deleteFolder` have no UI).

### Known parser limits (accepted, not bugs)
- **PDF is lossy by nature** — it stores positioned glyphs, not paragraphs.
  Publisher furniture that appears on only one or two pages (e.g. Springer's
  `Vol.:(0123456789)` sidebar) survives the repeat-based filter, which needs 3+
  pages to act. Not worth over-fitting to one publisher.
- **The bullet levels are fitted to one PDF.** `BULLET_LEVELS` maps `•` to
  level 1 and `o` or `◦` to level 2. A book that uses other marks, or the same
  mark at two depths, gets one flat level. The reader accepted this.
- **Scanned PDFs yield nothing.** No text layer, and OCR is out of scope — this
  surfaces as an empty book, so WP-11 should catch and explain it.
- **`.azw3` / `.kfx` declined** — DRM; see the note in `backlog.md`.

### Open items
- **Migration `0009`, agreed and deferred.** (`0008` is now `user_rows`.) Drop
  `subject`, `type` and `type_overridden`. **`title_overridden` and
  `repository.renameBook` are no longer on the list:** rename got a UI on
  2026-08-31, and `renameBook` sets `titleOverridden` so a later re-parse
  cannot put the old title back. The `healTitles` override skip stays for the
  same reason. Note `subject` (the app's own tag, being dropped) is **not**
  `subjects` (Google's BISAC headings, now displayed).
- **The live Anthropic key still sits in `Claude API/API.txt`**, on the
  reader's own machine, gitignored and never committed. `.env.example` is ready
  at the repo root; the key itself still needs a manual copy into a local
  `.env` for dev, and into Vercel's Environment Variables for production.
- **A garbled-diacritics report is open, waiting on the reader.** A book's
  title-page text was missing accented letters and a word-space; traced to the
  source epub's own SVG `<title>` markup (nothing in `web/src/parse/` strips
  non-ASCII), but unconfirmed without the file.
- **Pictures need a re-import to appear.** Fixed 2026-08-02 for new imports;
  books already on the shelf have no bytes stored, so "Update" fills them in.
  Storage grows by roughly the images again.
- **Not proved from this machine: a live MW answer under test.** Every parser
  is tested against captured JSON. The network path was proved by hand on the
  phone, not by a test.
