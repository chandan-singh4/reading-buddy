/**
 * The entries grouped by what they are about, as paper tiles.
 *
 * "Needs reply" is always the first tile, because it is the one group the app
 * can make today. The rest are the reader's tags; until WP-64 has a model
 * propose them, most journals have none, and the grid says so rather than
 * inventing categories.
 */

import styles from './home.module.css'

export default function ThemesGrid({
  waiting,
  tags,
  onNeedsReply,
  onTag,
}: {
  waiting: number
  tags: Array<{ tag: string; count: number }>
  onNeedsReply: () => void
  onTag: (tag: string) => void
}) {
  return (
    <div className={styles.themes}>
      <p className={styles.themesLede}>Tap a group to see its entries in the feed.</p>
      <div className={styles.themesGrid}>
        <Tile name="Needs reply" detail="A reading asked something, and you have not answered" count={waiting} onOpen={onNeedsReply} />
        {tags.map(({ tag, count }) => (
          <Tile key={tag} name={tag} detail="A tag you kept" count={count} onOpen={() => onTag(tag)} />
        ))}
      </div>
      {tags.length === 0 && (
        <p className={styles.themesNote}>
          No tags yet. When the journal can suggest tags, your groups appear here.
        </p>
      )}
    </div>
  )
}

function Tile({ name, detail, count, onOpen }: { name: string; detail: string; count: number; onOpen: () => void }) {
  return (
    <button type="button" className={`${styles.card} ${styles.tile}`} onClick={onOpen}>
      <span className={styles.pill}>
        {count} {count === 1 ? 'entry' : 'entries'}
      </span>
      <span className={styles.tileName}>{name}</span>
      <span className={styles.tileDetail}>{detail}</span>
    </button>
  )
}
