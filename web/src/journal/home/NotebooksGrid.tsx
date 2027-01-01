/**
 * The Notebooks view (WP-64): the reader's notebooks first, then the entries
 * waiting on an answer, then every tag.
 *
 * A notebook is a saved filter over the one stream (`decisions.md`,
 * 2026-10-18), so every tile here opens the same Feed, narrowed. Nothing is
 * filed anywhere: an entry is in a notebook because of its tags, and it is in
 * two notebooks when its tags say so.
 */

import type { StoredNotebook } from '../../storage/index.ts'
import styles from './home.module.css'

export default function NotebooksGrid({
  notebooks,
  counts,
  waiting,
  tags,
  onNotebook,
  onEdit,
  onNew,
  onNeedsReply,
  onTag,
}: {
  notebooks: StoredNotebook[]
  /** Entries in each notebook, by id. */
  counts: Map<string, number>
  waiting: number
  tags: Array<{ tag: string; count: number }>
  onNotebook: (notebook: StoredNotebook) => void
  onEdit: (notebook: StoredNotebook) => void
  onNew: () => void
  onNeedsReply: () => void
  onTag: (tag: string) => void
}) {
  return (
    <div className={styles.themes}>
      <h2 className={styles.sectionLabel}>Notebooks</h2>
      <div className={styles.themesGrid}>
        {notebooks.map((notebook) => (
          <div key={notebook.id} className={styles.notebookCell}>
            <Tile
              name={notebook.name}
              detail={notebook.tags.length > 0 ? notebook.tags.join(' · ') : 'No tags yet'}
              count={counts.get(notebook.id) ?? 0}
              onOpen={() => onNotebook(notebook)}
            />
            <button
              type="button"
              className={styles.tileEdit}
              onClick={() => onEdit(notebook)}
              aria-label={`Edit the notebook ${notebook.name}`}
            >
              Edit
            </button>
          </div>
        ))}
        <button type="button" className={`${styles.card} ${styles.tile} ${styles.tileNew}`} onClick={onNew}>
          <span className={styles.tileName}>+ New notebook</span>
          <span className={styles.tileDetail}>Pick the tags it holds</span>
        </button>
      </div>

      <h2 className={styles.sectionLabel}>Waiting and tags</h2>
      <div className={styles.themesGrid}>
        <Tile
          name="Needs reply"
          detail="A reading asked something, and you have not answered"
          count={waiting}
          onOpen={onNeedsReply}
        />
        {tags.map(({ tag, count }) => (
          <Tile key={tag} name={tag} detail="A tag" count={count} onOpen={() => onTag(tag)} />
        ))}
      </div>
      {tags.length === 0 && (
        <p className={styles.themesNote}>
          No tags yet. Shape an entry and the journal suggests tags, or add your own on the entry.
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
