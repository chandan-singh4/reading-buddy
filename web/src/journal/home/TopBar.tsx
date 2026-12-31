/**
 * The journal's top bar: the Reading | Journal switch on the left, and the two
 * actions that work in every view on the right.
 *
 * No calendar button: the Calendar view is one tap away in the view switch,
 * and a second door to it would only be a second thing to read.
 */

import { Link } from 'react-router'

import { SURFACE_LABELS, type Surface } from '../surface.ts'
import { PaletteIcon, SearchIcon } from './Icons.tsx'
import styles from './home.module.css'

export default function TopBar({
  searchOpen,
  onToggleSearch,
  surface,
  onCycleSurface,
}: {
  searchOpen: boolean
  onToggleSearch: () => void
  surface: Surface
  onCycleSurface: () => void
}) {
  return (
    <div className={styles.topBar}>
      <nav className={styles.switch} aria-label="Half of the app">
        {/* `/` is the front door, which is where the reading half begins. */}
        <Link to="/" className={styles.switchOption}>
          Reading
        </Link>
        <span className={`${styles.switchOption} ${styles.switchOn}`} aria-current="page">
          Journal
        </span>
      </nav>

      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.iconButton} ${searchOpen ? styles.iconButtonOn : ''}`}
          onClick={onToggleSearch}
          aria-pressed={searchOpen}
          aria-label="Search entries"
        >
          <SearchIcon />
        </button>
        <button
          type="button"
          className={styles.iconButton}
          onClick={onCycleSurface}
          aria-label={`Palette: ${SURFACE_LABELS[surface]}. Change palette`}
        >
          <PaletteIcon />
        </button>
      </div>
    </div>
  )
}
