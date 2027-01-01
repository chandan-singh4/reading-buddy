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
- **Nothing mid-edit.** Everything below is merged and pushed. Build green:
  2,785 tests across 172 files.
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

- **The summaries page opens where the reader is (2026-12-27).** Not a
  waypoint. Build green: 2,785 tests across 172 files.
  - It used to open on the first chapter that had a summary, which in most
    books is the introduction. A reader on chapter 8 arrived at chapter 1 and
    scrolled. Worse in a book whose running text never names the chapter: they
    had to go back into the book to learn their own chapter number first.
  - **It now opens on the nearest thing behind them.** `lastFinished` in
    `summary/queue.ts` answers it, and the answer has two shapes.
    1. Inside a chapter the author divided and named, the **previous part** of
       that chapter. Reading part 3 means part 2 is behind them, and the
       previous chapter is further back than where they stand.
    2. Everywhere else, the **previous chapter**, whole. That includes a reader
       at the first part of a chapter, where nothing in this chapter is behind
       them yet.
  - It reuses `readSections` and `finishedChapters` rather than reading the
    anchor again. Both already hold the rules about unnamed parts, a lone named
    part, and a book at 100 percent, so the page cannot disagree with the bell.
  - **The landing is written into the URL, once, as a replacement.** Left as a
    default it would fight the rail: pressing "The whole chapter" deletes the
    part from the URL and the default would put it straight back.
  - **A chapter named in the link still wins.** Every button that arrives here
    with `?chapter=` is unaffected.
  - **Nothing behind the reader keeps the old rule.** A book opened at its
    first page still lands on the first chapter with something in it, because
    an empty chapter 1 reads as a feature that does not work.
  - A chapter with no summary yet is a fine place to land: the rail is built
    from the whole spine, so the chapter has a tab, and a chapter behind the
    reader is finished, so the page offers the Summarise button.

- **The bell panel is no longer cut by the bridge (2026-12-27).** Not a
  waypoint. Reported from a phone: the open notification list had the home
  page's "write about your last mark" strip drawn across it, over one row's
  "Read the summary".
  - **The cause was a leak, not a number.** `.door` holds three layers of its
    own — the surface 0, the face 1, the bridge 2 — and they are only meant to
    mean anything against each other. But `.content` is positioned with no
    `z-index`, so it makes no stacking context, and those numbers went out into
    the shell's own layer. The bridge's 2 met the top bar's 2. Equal numbers,
    and the bridge is later in the document, so the bridge won.
  - **The fix is `isolation: isolate` on `.door`.** It makes the door a
    stacking context, so its three layers sort themselves out inside it and the
    door as a whole sits under the shell's chrome.
  - **Why not raise the top bar.** That is a number picked against every
    z-index on every other screen — the library's filter sheet is 6 and 7, the
    reader's chrome is 5 — and it would be wrong again the next time one of
    them moved.
  - **Every other layer was then checked, and one more was the same bug.** The
    audit covered all 28 stylesheets with a z-index of 3 or more. Everything in
    the 5-to-7 band is safe: four are portalled into `<body>`, two sit inside
    the reader's `.chrome`, which is a stacking context of its own at 10, and
    the page decks are in the Reader, which renders outside `AppShell`
    altogether. From 8 to 100 everything is either portalled, in the Reader, or
    a deliberate full-screen fixed overlay.
  - **`library/SelectionBar` was the one real find, and is fixed.** Its own
    comment said a fixed bar must never cover the app's top bar, "which is
    where the reader goes to leave the screen". Then it set `top: 0`, the line
    the top bar sticks to, and `z-index: 20` against the top bar's 2. So
    selecting books and scrolling put the bar over the ☰ menu. It now sticks at
    `--top-bar-height` with a local `z-index: 2`, which is what `.searchDock`
    in the same page had been doing correctly all along, and `.page` isolates
    the shelf the way `.door` isolates the front door. The search dock is
    covered while the shelf is scrolled and selection is on; both bars are in
    view at the top of the shelf.
  - **The rule this leaves.** A screen's own layer numbers must be contained by
    that screen. `.content` is positioned with no z-index, so it contains
    nothing — a page root that stacks anything needs `isolation: isolate`.
  - **Not testable here.** Stacking and sticky both need a real layout engine,
    and jsdom has none. This was proved by reading the rules and on the phone.

- **WP-69 — answer the Counsel, inside the same entry (shipped 2026-12-27).**
  Build green: 2,774 tests across 172 files.
  - An entry is now a short conversation the reader has with themselves. They
    spoke, the reading asked, they spoke again.
  - `StoredEntry.replies` is a list of `EntryReply`. Each one holds its own
    time, the reader's words, and **a copy of the question it answers**. A copy,
    for the reason `EntryLink.quote` is one: the reader can remove the reading,
    and the answer still reads.
  - `raw` never moves. `addReply` appends beside it. `setReply` writes one
    reply's words and `deleteReply` removes one reply; neither can reach the
    entry's own words.
  - **Three things `addReply` does not do, each on purpose.** It does not stamp
    `editedAt`, because `raw` has not moved and the shape is still true. It does
    not mark the reading stale, because the reading asked the question and is
    the answer's parent. It does not ask for a new reading, because the journal
    is not a chat with a model.
  - **Two doors.** Each question the reading ended on is a button under it.
    "Say more" is beside "Read it again" for the thought that answers nothing in
    particular. `journal/questions.ts` pulls the questions out of the reading's
    markdown — it reads one named heading and is not a parser.
  - **A new reading asks which words to read.** "Read it again" sends the entry
    alone. "Read it again, with what I said after" sends the whole conversation,
    labelled so the model can tell the first speaking from the answers.
    `conversation()` in `journal/counsel.ts` writes it.
  - **The entry keeps its own day** in the stream. The card says "answered N
    times". The archive stays a record of when the reader thought things.
  - `SpeakSheet` takes a `replyTo`. Still one component for all three doors.
    Note the difference it holds: a `prompt` is shown and never saved, and a
    `replyTo.question` is saved, because an answer without its question cannot
    be read.
  - `api/tutor.ts` did not change. The Counsel prompt reads a labelled
    conversation as well as it reads one entry.
  - **After the first try on a phone, same day.** The reader answered a
    question at the foot of the reading and thought the answer was lost. It was
    not: it landed with their own words, two screens up, and the card already
    said "answered once". The placement is right and stays — a month later the
    entry and everything the reader said about it read as one piece of writing.
    What was missing was any sign of where the words went. The screen now moves
    to the new answer and marks it for a moment. The mark is colour only, and
    it fades by itself.
  - **A test that passed for the wrong reason, found on the way.** The check
    for "the answer appears without a reload" matched the speak sheet's own
    transcript, not the entry's copy of it. It now waits for the sheet to close
    first. Worth remembering: on this screen the same words are on the page
    twice for a moment.
  - **Not in it: the journal in the backup.** `entries` is still not in
    `SYNCED_TABLES`, so no reply reaches Supabase yet. That is WP-66. A reply is
    part of its entry, so WP-66 will carry them with no extra work.

- **WP-68 — steer the Counsel, once (shipped 2026-12-27).** Build green: 2,754
  tests across 171 files.
  - The reading drawer now holds one optional text box above "Read it again".
    The reader types the angle they want for that one reading.
  - The box starts empty, by the reader's choice. A prefilled angle would steer
    them back to the frame the model already picked.
  - The angle rides in the one user message. `askCounsel` takes it as a second
    argument, and `request()` in `journal/counsel.ts` builds the message.
  - **The angle is a steer, not a command.** The model still names the frame it
    read from. It still says so when the angle does not fit the entry. Every
    guard rail in the module prompt stands. An angle that could overrule them
    would be a way to ask the Counsel for a diagnosis by the back door.
  - **Nothing about the angle is stored.** Not on the entry, not in settings,
    not in the sync. It is state on one screen. A stored angle is the fixed lens
    list this feature exists to avoid, arrived at by accident.
  - The box empties when a reading comes back. It keeps the words when no model
    would answer, because a failed request must not also cost the reader their
    line.
  - `api/tutor.ts` did not change. The Counsel module prompt was already right.

- **Six PDF reading faults repaired, from a scanned textbook (2026-12-01 and
  2026-12-02).** Not a waypoint. This work went straight to `main` while WP-68
  waited on a branch.
  - Running heads are stripped by where they sit on the page, not by their
    words.
  - The gutter is found by looking for it, and is no longer assumed to sit at
    the middle of the page.
  - The contents list of a scanned book now reads.
  - A subtitle is cut at the colon that a filename could not hold.
  - A heading has to say something, and the catalogue may name a book.
  - One commit unbroke the Vercel build.

### Blockers
- **None.** Supabase's email allowance (a few sign-in messages an hour on the
  free mailer) bit once on 2026-08-09 and cleared itself; connect real SMTP
  under Authentication → Emails if it ever gets in the way again.

### Next up

**Nothing is in flight. The reader picks.** Leg 6 has two waypoints open.

- **WP-66, the journal in the backup.** The one that matters most. `entries` is
  not in `SYNCED_TABLES`, so no entry and no reply has ever left the phone.
  WP-69 leans on it: a journal that lives on one device is one dropped phone
  from gone. A reply sits inside its entry, so WP-66 carries the replies with
  no extra work.
- **WP-64, tags and saved filters.** One stream, tags a model proposes and the
  reader keeps, filters that read like notebooks. `decisions.md` settles that
  Shape proposes the tags.

**Still unproven, and older than both.** No row from the phone has ever been
seen in `user_rows`. Until that is proved, WP-66 is building on a backup nobody
has watched work. See the chore list in `active-task.md`.

**Cheap follow-ons the library redesign made cheap**, if the reader wants them:
favourites (a boolean, one filter clause, one chip) and renaming or deleting a
folder from the filter sheet — `repository.renameFolder` and `deleteFolder`
both exist and have no UI yet.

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
