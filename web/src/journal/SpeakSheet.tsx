/**
 * Speak a thought, and keep it (WP-60).
 *
 * A sheet over the page rather than a screen of its own: a thought arrives in
 * the middle of something else, and taking the reader somewhere to write it
 * down is the friction this feature exists to remove.
 *
 * What is saved is the raw transcript and nothing else. No audio is stored —
 * there is none to store, because the recogniser returns words.
 *
 * ## Told to the Scribe, from a book (WP-63)
 *
 * The same sheet serves both doors. Given a `link` it rises over the page the
 * reader is holding, shows the passage above the circle, and ties it to the
 * entry — so the one difference between a thought from nowhere and a thought
 * about a sentence is the sentence.
 *
 * The passage is shown because the reader is about to speak about it and will
 * have lost the words behind the sheet. It is not editable: the book's words
 * are the book's, and `EntryLink.quote` is a copy that is never edited.
 *
 * ## The words are editable the moment the reader stops
 *
 * While the recogniser is listening the transcript is read-only: a cursor in a
 * field that is rewriting itself is a fight the reader cannot win. The moment
 * they stop, the same words become a text box. They can fix what was misheard
 * — "Om" comes back as "umm" — and then press the circle again, and the next
 * sentence is added after their correction.
 *
 * This takes nothing away from "the raw transcript is canonical"
 * (`decisions.md`, 2026-10-18). That rule says a *model* may not overwrite the
 * reader's words. Here there is no entry yet, and the hand on the keyboard is
 * the reader's own.
 *
 * ## Answering a reading, inside an entry (WP-69)
 *
 * Given a `replyTo` the sheet saves an answer onto an entry that exists,
 * instead of making a new one. Still one component: a thought from nowhere, a
 * thought about a sentence, and an answer to a question are the same act of
 * speaking, and three sheets would be three places for the dictation bugs to
 * be fixed.
 *
 * Note which question is *kept*. `prompt` is shown and never saved, because it
 * is a nudge the reader may ignore. A `replyTo.question` is saved with the
 * answer, because the answer is unreadable without it.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { entryStore, type EntryLink, type StoredEntry } from '../storage/index.ts'
import { useDictation, type DictationFault } from './useDictation.ts'
import { useWakeLock } from './useWakeLock.ts'
import styles from './SpeakSheet.module.css'

/** Said plainly, and with what the reader can do about it. */
const FAULT_WORDS: Record<DictationFault, string> = {
  unsupported: 'This browser cannot listen. You can still type an entry.',
  blocked: 'The microphone is blocked. Allow it in your browser settings, then try again.',
  'no-microphone': 'No microphone was found.',
  network: 'Listening needs a signal, and there isn’t one right now.',
  unavailable: 'The recogniser kept stopping. Try again in a moment.',
}

const BAR_COUNT = 9

/** What the sheet calls itself, by which of the three doors opened it. */
function sheetTitle(link: unknown, replyTo: unknown): string {
  if (replyTo) return 'Say more'
  return link ? 'Tell the Scribe' : 'Speak a thought'
}

/** As much of the passage as is a reminder rather than a second page. */
const QUOTE_LIMIT = 220

function elide(quote: string): string {
  const words = quote.trim().replace(/\s+/g, ' ')
  if (words.length <= QUOTE_LIMIT) return words
  // Cut at a word, not mid-word. A hard slice reads as a bug.
  const cut = words.slice(0, QUOTE_LIMIT)
  const space = cut.lastIndexOf(' ')
  return `${(space > QUOTE_LIMIT - 40 ? cut.slice(0, space) : cut).trimEnd()}…`
}

export interface SpeakSheetProps {
  open: boolean
  onClose: () => void
  /** Called with the saved row, so a list can show it without re-reading. */
  onSaved?: (entry: StoredEntry) => void
  /**
   * The passage this entry grows out of, when it grows out of one (WP-63).
   * Absent for an entry spoken from the journal, which is most of them.
   */
  link?: EntryLink
  /**
   * The question the reader tapped to get here (WP-65).
   *
   * Shown, and never saved. It is a nudge, not content: the raw words are the
   * reader's and they have to stand on their own, including on the day they
   * answer a different question than the one on screen. Given a prompt the
   * sheet puts the cursor in the box rather than on the circle, because a
   * reader who tapped a question is already reaching for the keyboard.
   */
  prompt?: string
  /**
   * The entry this answers, when it answers one (WP-69).
   *
   * Given this, the sheet appends to that entry rather than making a new one,
   * and `question` is stored with the answer as a copy. Absent for a thought
   * that stands on its own, which is most of them.
   */
  replyTo?: { entryId: string; question?: string }
  /**
   * Begin listening the moment the sheet opens (WP-65).
   *
   * The front door's circle promises recording, not a second circle to press.
   * Off everywhere else: a sheet that starts listening when the reader only
   * wanted the box is a sheet that listens to the room.
   */
  listenAtOnce?: boolean
}

export default function SpeakSheet({
  open,
  onClose,
  onSaved,
  link,
  prompt,
  replyTo,
  listenAtOnce,
}: SpeakSheetProps) {
  const { settled, guess, listening, supported, fault, start, stop, replace, reset } =
    useDictation()
  /*
   * What the box holds. It follows `settled` while the recogniser is working,
   * and leads it the moment the reader types — which is why it is state here
   * and not read straight off the hook.
   */
  const [draft, setDraft] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [saving, setSaving] = useState(false)
  /*
   * When the reader began, not when they stopped. A ten-minute ramble belongs
   * to the hour it started in — and `stop` and `save` are two separate taps,
   * so the clock at save time can be a minute adrift of the thought.
   */
  const startedAtRef = useRef<Date | null>(null)
  const circleRef = useRef<HTMLButtonElement | null>(null)
  const boxRef = useRef<HTMLTextAreaElement | null>(null)
  /*
   * Whether this opening has already been acted on.
   *
   * The effect below reads `supported`, which can turn from false to true once
   * the recogniser reports in. Without this it would start listening a second
   * time, or move the cursor out of a box the reader is already typing in.
   */
  const begunRef = useRef(false)

  useWakeLock(open && listening)

  // Fresh every time the sheet opens. A half-finished thought from an entry
  // the reader abandoned must not turn up at the top of the next one.
  useEffect(() => {
    if (!open) return
    reset()
    setDraft('')
    setSeconds(0)
    setSaving(false)
    startedAtRef.current = null
  }, [open, reset])

  /*
   * Where the sheet puts the reader, once per opening.
   *
   * Three doors into one sheet, and each of them has already said what it is
   * going to do: the journal's button offers a circle to press, the front
   * door's circle promises recording at once, and the front door's question
   * promises a box to answer it in. Landing anywhere else would take back a
   * promise the reader has already acted on.
   */
  useEffect(() => {
    if (!open) {
      begunRef.current = false
      return
    }
    if (begunRef.current) return
    begunRef.current = true
    if (listenAtOnce && supported) {
      startedAtRef.current = new Date()
      start()
      return
    }
    if (prompt) {
      boxRef.current?.focus()
      return
    }
    circleRef.current?.focus()
  }, [listenAtOnce, open, prompt, start, supported])

  // The recogniser has heard more. The box shows it, unless the reader has
  // taken the words over — in which case `settled` is their text already.
  useEffect(() => {
    setDraft(settled)
  }, [settled])

  useEffect(() => {
    if (!listening) return
    const tick = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(tick)
  }, [listening])

  const close = useCallback(() => {
    stop()
    onClose()
  }, [onClose, stop])

  /*
   * A tap on the scrim, or Escape, closes an empty sheet and does nothing to a
   * full one. Losing a spoken thought to a stray tap is the one failure that
   * would teach the reader not to trust this, and Discard is right there.
   */
  const closeIfEmpty = useCallback(() => {
    if (draft.trim() || guess.trim()) return
    close()
  }, [close, draft, guess])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeIfEmpty()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [closeIfEmpty, open])

  if (!open) return null

  const words = draft.trim()
  /*
   * Not while listening. Pressing Keep mid-sentence would save the words the
   * recogniser had settled and throw away the phrase still in its mouth —
   * `stop()` is what makes that last phrase final, and it does not finish
   * before this handler reads `settled`. The circle is how a thought ends.
   */
  const canKeep = words.length > 0 && !saving && !listening

  /**
   * Hand the typed words to the hook before anything else happens to them.
   *
   * Speaking again adds to whatever the box holds, so the correction has to be
   * the base before the next session opens — otherwise the recogniser's own
   * older copy is still the base, and the correction is lost on the next word.
   */
  function commit(): void {
    if (draft !== settled) replace(draft)
  }

  function toggle(): void {
    if (listening) {
      stop()
      return
    }
    commit()
    startedAtRef.current ??= new Date()
    start()
  }

  async function keep(): Promise<void> {
    if (!canKeep) return
    setSaving(true)
    stop()
    commit()
    try {
      const at = startedAtRef.current ?? new Date()
      if (replyTo) {
        await entryStore.addReply(replyTo.entryId, {
          raw: words,
          at,
          ...(replyTo.question ? { question: replyTo.question } : {}),
        })
        // The whole entry, so a screen showing it can redraw without
        // stitching the new answer in itself.
        const row = await entryStore.getEntry(replyTo.entryId)
        if (row) onSaved?.(row)
      } else {
        const row = await entryStore.addEntry({
          raw: words,
          at,
          ...(link ? { link } : {}),
        })
        onSaved?.(row)
      }
      onClose()
    } catch {
      // The words are still on screen, so nothing is lost yet. Letting the
      // reader press Keep again is a better answer than a dialog they cannot
      // act on.
      setSaving(false)
    }
  }

  /*
   * Portalled to the body, as the study lamp is.
   *
   * The scrim is `position: fixed`, and the reader page scales its column box
   * with a transform when the toolbar comes up. "Fixed" inside a transformed
   * box is fixed to *that box*, not to the screen — see the long note in
   * `Reader.module.css`. A sheet rendered in place would be scaled and
   * clipped with the page it rose over.
   */
  return createPortal(
    <div
      className={styles.scrim}
      // Only when the tap is on the scrim itself: a tap that began inside the
      // sheet and drifted out must not count.
      onClick={(event) => {
        if (event.target === event.currentTarget) closeIfEmpty()
      }}
    >
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={sheetTitle(link, replyTo)}
      >
        <span className={styles.handle} aria-hidden="true" />

        <div className={styles.head}>
          <h2 className={styles.title}>{sheetTitle(link, replyTo)}</h2>
          {listening && <span className={styles.awake}>Screen stays awake</span>}
          <span className={styles.timer}>{clock(seconds)}</span>
        </div>

        {/*
         * The passage, when there is one. The sheet covers the page it came
         * from, so without this the reader is speaking about a sentence they
         * can no longer see. Elided rather than scrolled: this is a reminder
         * of what they are holding, not the book.
         */}
        {link && <blockquote className={styles.quote}>{elide(link.quote)}</blockquote>}

        {/* The question the reader answered, kept on screen while they answer
            it. A `prompt` is not saved; a `replyTo.question` is — see both on
            the props. Shown the same way, because to the reader answering it
            they are the same thing: the line they are talking to. */}
        {(replyTo?.question ?? prompt) && (
          <p className={styles.prompt}>{replyTo?.question ?? prompt}</p>
        )}

        {!supported && <p className={styles.fault}>{FAULT_WORDS.unsupported}</p>}
        {supported && fault && <p className={styles.fault}>{FAULT_WORDS[fault]}</p>}

        {/*
         * Two states of one thing, not two things. While the recogniser is
         * working the words are read-only, because a cursor in a field that
         * rewrites itself cannot be held. The moment it stops, the same words
         * in the same place become a box the reader can type in.
         *
         * The live one is announced politely rather than assertively: a
         * transcript that interrupts a screen reader on every word is
         * unusable, and the reader knows they are speaking.
         */}
        {listening ? (
          <p className={styles.transcript} aria-live="polite">
            {words || guess ? (
              <>
                {words}
                {guess && (
                  <>
                    {words ? ' ' : ''}
                    <span className={styles.guess}>{guess}</span>
                  </>
                )}
              </>
            ) : (
              <span className={styles.waiting}>Listening…</span>
            )}
          </p>
        ) : (
          <textarea
            ref={boxRef}
            className={styles.editor}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            placeholder="Press the circle and talk, or type here."
            aria-label="Your words"
            rows={4}
          />
        )}

        <div className={styles.controls}>
          <button
            ref={circleRef}
            type="button"
            className={listening ? `${styles.circle} ${styles.on}` : styles.circle}
            onClick={toggle}
            disabled={!supported || fault === 'blocked' || fault === 'no-microphone'}
            aria-pressed={listening}
            aria-label={listening ? 'Stop listening' : 'Start listening'}
          >
            <span aria-hidden="true" />
          </button>

          <span className={listening ? `${styles.bars} ${styles.on}` : styles.bars} aria-hidden="true">
            {Array.from({ length: BAR_COUNT }, (_, i) => (
              <i key={i} />
            ))}
          </span>

          <span className={styles.actions}>
            <button type="button" className={styles.button} onClick={close}>
              {words ? 'Discard' : 'Close'}
            </button>
            <button
              type="button"
              className={`${styles.button} ${styles.keep}`}
              onClick={() => void keep()}
              disabled={!canKeep}
            >
              Keep
            </button>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** m:ss. Minutes do not pad, because a one-digit minute is a real minute. */
function clock(total: number): string {
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}
