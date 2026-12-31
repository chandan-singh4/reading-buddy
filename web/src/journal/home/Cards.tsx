/**
 * The two shapes an entry takes on the journal home: the paper card of the
 * Feed, and the one-line row of the Index and the Calendar.
 *
 * Both keep the promise the old stream made: every card says plainly whether
 * the words on it are the reader's own or a model's (`shapeMark`), and an
 * answered entry stays on the day it was spoken and says it grew.
 */

import { Link } from 'react-router'

import { excerptOf, openQuestions } from '../filters.ts'
import { shapeMark } from '../shapeMark.ts'
import type { StoredEntry } from '../../storage/index.ts'
import { CheckIcon, SparkleIcon } from './Icons.tsx'
import styles from './home.module.css'

export function FeedCard({ entry }: { entry: StoredEntry }) {
  const at = new Date(entry.at)
  return (
    <Link to={`/journal/${entry.id}`} className={`${styles.card} ${styles.feedCard}`}>
      <span className={styles.cardMeta}>
        <span>{dayMark(at)}</span>
        {entry.tags[0] && <span className={styles.tag}>{entry.tags[0]}</span>}
      </span>
      {entry.title && <span className={styles.cardTitle}>{entry.title}</span>}
      {/* Words, never notation — see `journal/plain.ts`. */}
      <p className={styles.cardExcerpt}>{excerptOf(entry)}</p>
      <span className={styles.cardFoot}>
        <time dateTime={entry.at}>{clock(entry.at)}</time>
        <span className={styles.pills}>
          <span className={entry.shaped ? styles.pill : styles.pillQuiet}>
            {entry.shaped && <SparkleIcon />}
            {shapeMark(entry)}
          </span>
          <ReplyState entry={entry} />
        </span>
      </span>
    </Link>
  )
}

export function IndexRow({ entry }: { entry: StoredEntry }) {
  const at = new Date(entry.at)
  const valid = !Number.isNaN(at.getTime())
  return (
    <Link to={`/journal/${entry.id}`} className={`${styles.card} ${styles.row}`}>
      <span className={styles.rowDate} aria-hidden={!valid}>
        <span className={styles.rowDay}>{valid ? at.getDate() : '–'}</span>
        <span className={styles.rowWeekday}>
          {valid ? at.toLocaleDateString(undefined, { weekday: 'short' }) : ''}
        </span>
      </span>
      <span className={styles.rowBody}>
        <span className={styles.rowTitle}>{entry.title ?? excerptOf(entry)}</span>
        {entry.title && <span className={styles.rowExcerpt}>{excerptOf(entry)}</span>}
        <span className={styles.rowMeta}>
          <time dateTime={entry.at}>{clock(entry.at)}</time>
          <span aria-hidden="true">·</span>
          <span>{shapeMark(entry)}</span>
          {entry.tags[0] && (
            <>
              <span aria-hidden="true">·</span>
              <span className={styles.tag}>{entry.tags[0]}</span>
            </>
          )}
          <span className={styles.rowState}>
            <ReplyState entry={entry} compact />
          </span>
        </span>
      </span>
    </Link>
  )
}

/**
 * How the conversation inside the entry stands (WP-69): answered, waiting on
 * an answer, or neither. "Neither" draws nothing — most entries have no
 * reading, and a card that said so would be noise.
 */
function ReplyState({ entry, compact = false }: { entry: StoredEntry; compact?: boolean }) {
  const replies = entry.replies?.length ?? 0
  if (replies > 0) {
    return (
      <span className={compact ? styles.stateText : styles.pillSoft}>
        <CheckIcon />
        {grewMark(replies)}
      </span>
    )
  }
  const open = openQuestions(entry).length
  if (open === 0) return null
  if (compact) {
    return <span className={styles.openDot} role="img" aria-label="Open question" />
  }
  return <span className={styles.pillOutline}>{open === 1 ? '1 open question' : `${open} open questions`}</span>
}

/** How many times the reader came back to this entry, in words. */
export function grewMark(count: number): string {
  return count === 1 ? 'answered once' : `answered ${count} times`
}

export function dayMark(at: Date): string {
  if (Number.isNaN(at.getTime())) return 'Undated'
  const today = new Date()
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (same(at, today)) return 'Today'
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (same(at, yesterday)) return 'Yesterday'
  return at.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
}

/** The reader's own locale, because this is the only clock they think in. */
export function clock(iso: string): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  return at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}
