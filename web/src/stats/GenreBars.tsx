import { useState } from 'react'
import { Link } from 'react-router'

import { genreOf, type GenreCount } from './genres.ts'
import type { BookMeta } from '../structure/index.ts'
import styles from './stats.module.css'

/**
 * What you read about, as book counts per genre.
 *
 * Counts the books that have a recorded session, not everything imported.
 * An unopened book is a plan, and a chart of plans is not a picture of what
 * somebody reads.
 *
 * Independent of the scope toggle even so: a reading history is a history.
 * Slicing it to "this week" would answer a different and much less interesting
 * question, and on a quiet week it would answer nothing at all.
 *
 * The five hues carry no meaning — they separate adjacent bars and stop there.
 * The one colour on this screen that *does* mean something is violet, and it is
 * kept off this card entirely.
 */

const HUES = ['var(--g5)', 'var(--g2)', 'var(--g3)', 'var(--g4)', 'var(--g1)']

export default function GenreBars({
  genres,
  books,
  uncounted,
  fiction,
  nonfiction,
  minutes,
}: {
  genres: readonly GenreCount[]
  books: readonly BookMeta[]
  uncounted: number
  fiction: number
  nonfiction: number
  /** Minutes read per genre. With it, the card offers "By hours" as well. */
  minutes?: ReadonlyMap<string, number>
}) {
  const [open, setOpen] = useState<string | undefined>()
  const [byHours, setByHours] = useState(false)

  const split = fiction + nonfiction
  const value = (name: string, books: number): number => (byHours ? (minutes?.get(name) ?? 0) : books)
  // Each genre keeps its hue when the bars re-sort, so a colour still means
  // the same genre after a tap on the toggle.
  const hueOf = new Map(genres.map((g, i) => [g.name, HUES[i % HUES.length]]))
  const rows = byHours
    ? [...genres].sort((a, b) => value(b.name, b.books) - value(a.name, a.books) || a.name.localeCompare(b.name))
    : genres
  const max = Math.max(1, ...rows.map((g) => value(g.name, g.books)))
  const label = (name: string, books: number): string => {
    if (!byHours) return String(books)
    const hours = (minutes?.get(name) ?? 0) / 60
    return `${hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours)}h`
  }

  return (
    <div className={styles.card}>
      <div className={styles.cardTop}>
        <div className={styles.cardLabel}>Genres</div>
        {minutes !== undefined && genres.length > 0 && (
          <div className={styles.miniSeg} role="group" aria-label="Measure genres">
            <button type="button" aria-pressed={!byHours} onClick={() => setByHours(false)}>
              By books
            </button>
            <button type="button" aria-pressed={byHours} onClick={() => setByHours(true)}>
              By hours
            </button>
          </div>
        )}
      </div>

      {split > 0 && (
        <>
          <div className={styles.split} aria-hidden="true">
            <span
              className={styles.splitNf}
              style={{ width: `${(nonfiction / split) * 100}%` }}
            />
            <span className={styles.splitFi} style={{ width: `${(fiction / split) * 100}%` }} />
          </div>
          <div className={styles.splitKey}>
            Nonfiction {Math.round((nonfiction / split) * 100)}% · Fiction{' '}
            {Math.round((fiction / split) * 100)}%
          </div>
        </>
      )}

      {genres.length === 0 ? (
        <p className={styles.empty}>
          Nothing to count yet. Genres appear once you have read a book the catalogue
          recognises.
        </p>
      ) : (
        rows.map((genre) => (
          <div key={genre.name}>
            <button
              type="button"
              className={styles.gbar}
              aria-expanded={open === genre.name}
              onClick={() => setOpen(open === genre.name ? undefined : genre.name)}
            >
              <span className={styles.gbarLab}>{genre.name}</span>
              <span className={styles.gbarTrack}>
                <span
                  className={styles.gbarFill}
                  style={{
                    width: `${(value(genre.name, genre.books) / max) * 100}%`,
                    background: hueOf.get(genre.name),
                  }}
                />
              </span>
              <span className={styles.gbarVal}>{label(genre.name, genre.books)}</span>
            </button>

            {open === genre.name && (
              <ul className={styles.gbarBooks}>
                {books
                  .filter((book) => genreOf(book) === genre.name)
                  .map((book) => (
                    <li key={book.id}>
                      <Link to={`/book/${book.id}/info`}>
                        <em>{book.title}</em>
                      </Link>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        ))
      )}

      <div className={styles.cap}>
        Books you have read · from Google Books subject tags · tap a bar to see them.
        {/* Said out loud rather than folded into an "Other" bar: an unmatched
            book is a gap in the catalogue, not a reading habit. */}
        {uncounted > 0 && ` ${uncounted} book${uncounted === 1 ? '' : 's'} uncounted.`}
      </div>
    </div>
  )
}
