/**
 * The tiles of a Month page (its weeks) and of a Year page (its months).
 * Each says how many entries it holds; tapping one opens it, one level down.
 * A stretch that has not begun yet cannot be opened — there is nothing in it.
 */

import { inPeriod, localDay, type Period } from '../filters.ts'
import type { StoredEntry } from '../../storage/index.ts'
import styles from './home.module.css'

export default function PeriodTiles({
  tiles,
  entries,
  onOpen,
  today = new Date(),
}: {
  tiles: Period[]
  entries: StoredEntry[]
  onOpen: (tile: Period) => void
  today?: Date
}) {
  const months = tiles[0]?.kind === 'month'
  return (
    <ul className={`${styles.tiles} ${months ? styles.tilesMonths : ''}`}>
      {tiles.map((tile, i) => {
        const count = entries.filter((e) => inPeriod(e, tile)).length
        const future = tile.start > today
        const current = tile.start <= today && today < tile.end
        const name = months
          ? tile.start.toLocaleDateString(undefined, { month: 'short' })
          : `Week ${i + 1}`
        return (
          <li key={localDay(tile.start)}>
            <button
              type="button"
              className={`${styles.card} ${styles.periodTile} ${current ? styles.periodTileNow : ''} ${count === 0 ? styles.periodTileEmpty : ''}`}
              onClick={() => onOpen(tile)}
              disabled={future}
              aria-label={`${months ? tile.start.toLocaleDateString(undefined, { month: 'long' }) : name}, ${count} ${count === 1 ? 'entry' : 'entries'}`}
            >
              <span className={styles.periodTileName}>{name}</span>
              {!months && <span className={styles.faint}>{range(tile)}</span>}
              <span className={styles.periodTileCount}>
                {count}
                <span className={styles.faint}> {count === 1 ? 'entry' : 'entries'}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function range(week: Period): string {
  const last = new Date(week.end.getFullYear(), week.end.getMonth(), week.end.getDate() - 1)
  const short = { day: 'numeric', month: 'short' } as const
  return `${week.start.toLocaleDateString(undefined, short)} – ${last.toLocaleDateString(undefined, short)}`
}
