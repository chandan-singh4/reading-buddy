/**
 * Make or change a notebook: a name and the tags it holds (WP-64).
 *
 * A sheet over the Notebooks view rather than a screen of its own: a notebook
 * is two fields, and leaving the grid to fill them in would cost the reader
 * their place.
 */

import { useState } from 'react'

import type { StoredNotebook } from '../../storage/index.ts'
import styles from './home.module.css'

export interface NotebookDraft {
  id?: string
  name: string
  tags: string[]
}

export default function NotebookEditor({
  notebook,
  known,
  onSave,
  onDelete,
  onClose,
}: {
  /** Absent for a new notebook. */
  notebook?: StoredNotebook
  /** Every tag the reader uses. */
  known: string[]
  onSave: (draft: NotebookDraft) => void
  onDelete?: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(notebook?.name ?? '')
  const [tags, setTags] = useState<string[]>(notebook?.tags ?? [])
  const [confirming, setConfirming] = useState(false)

  // A notebook may name a tag no entry wears any more; it stays choosable.
  const choices = [...new Set([...known, ...(notebook?.tags ?? [])])].sort((a, b) => a.localeCompare(b))
  const toggle = (tag: string) => setTags((on) => (on.includes(tag) ? on.filter((t) => t !== tag) : [...on, tag]))

  return (
    <div
      className={styles.scrim}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={notebook ? 'Edit notebook' : 'New notebook'}
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) onSave({ id: notebook?.id, name: name.trim(), tags })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose()
        }}
      >
        <h2 className={styles.sheetTitle}>{notebook ? 'Edit notebook' : 'New notebook'}</h2>

        <label className={styles.sheetLabel}>
          Name
          <input
            className={styles.sheetInput}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            placeholder="Dreams, Money, Life…"
            autoFocus
          />
        </label>

        <fieldset className={styles.sheetTags}>
          <legend className={styles.sheetLabel}>It holds entries tagged</legend>
          {choices.length === 0 ? (
            <p className={styles.themesNote}>No tags yet. Tag some entries first, then come back.</p>
          ) : (
            choices.map((tag) => (
              <button
                key={tag}
                type="button"
                className={styles.chip}
                aria-pressed={tags.includes(tag)}
                onClick={() => toggle(tag)}
              >
                {tags.includes(tag) ? '✓ ' : ''}
                {tag}
              </button>
            ))
          )}
        </fieldset>

        <div className={styles.sheetActions}>
          {onDelete &&
            (confirming ? (
              <button type="button" className={styles.danger} onClick={onDelete}>
                Delete it — the entries stay
              </button>
            ) : (
              <button type="button" className={styles.link} onClick={() => setConfirming(true)}>
                Delete notebook
              </button>
            ))}
          <span className={styles.sheetSpacer} />
          <button type="button" className={styles.link} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={styles.speak} disabled={!name.trim()}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}
