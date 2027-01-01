/**
 * An entry's tags (WP-64): the reader's own as solid chips, a model's
 * proposals as dashed ones, and a way to add one by hand.
 *
 * A proposal reaches `tags` only by the reader's tap. That is the line
 * `decisions.md` draws — the model proposes, the reader edits — and it is
 * why the two are drawn differently and stored apart.
 */

import { useEffect, useId, useState } from 'react'

import { entryStore, type StoredEntry } from '../storage/index.ts'
import styles from './EntryTags.module.css'
import { askTags } from './tags.ts'

/**
 * Ask a model for tags and store them as proposals. Shared by the button
 * here and by the entry screen, which calls it after every shape.
 */
export async function proposeFor(entry: StoredEntry): Promise<StoredEntry | undefined> {
  const known = await entryStore.allTags()
  const words = entry.shaped?.text ?? entry.raw
  await entryStore.proposeTags(entry.id, await askTags(words, known))
  return entryStore.getEntry(entry.id)
}

export default function EntryTags({
  entry,
  onChange,
  proposing = false,
}: {
  entry: StoredEntry
  onChange: (entry: StoredEntry) => void
  /** The screen is already asking, after a shape. */
  proposing?: boolean
}) {
  const [known, setKnown] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [asking, setAsking] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const listId = useId()

  useEffect(() => {
    let live = true
    void entryStore.allTags().then((tags) => {
      if (live) setKnown(tags)
    })
    return () => {
      live = false
    }
  }, [entry.tags])

  const after = async (work: Promise<unknown>) => {
    await work
    const row = await entryStore.getEntry(entry.id)
    if (row) onChange(row)
  }

  const add = async () => {
    const tag = draft.trim()
    setDraft('')
    setAdding(false)
    if (!tag) return
    // Their own spelling of a tag they already use, whatever case they typed.
    const spelled = known.find((k) => k.toLowerCase() === tag.toLowerCase()) ?? tag
    await after(entryStore.setTags(entry.id, [...entry.tags, spelled]))
  }

  const suggest = async () => {
    setAsking(true)
    setFault(null)
    try {
      const row = await proposeFor(entry)
      if (row) {
        onChange(row)
        if (!row.proposedTags?.length) setFault('No new tags to suggest.')
      }
    } catch (error) {
      setFault(error instanceof Error ? error.message : 'No model answered just now.')
    } finally {
      setAsking(false)
    }
  }

  const proposals = entry.proposedTags ?? []
  const busy = asking || proposing

  return (
    <section className={styles.tags} aria-label="Tags">
      <ul className={styles.list}>
        {entry.tags.map((tag) => (
          <li key={tag}>
            <span className={styles.tag}>
              {tag}
              <button
                type="button"
                className={styles.remove}
                onClick={() => void after(entryStore.setTags(entry.id, entry.tags.filter((t) => t !== tag)))}
                aria-label={`Remove the tag ${tag}`}
              >
                ×
              </button>
            </span>
          </li>
        ))}
        {proposals.map((tag) => (
          <li key={`p-${tag}`}>
            <span className={styles.proposal}>
              <button
                type="button"
                className={styles.keep}
                onClick={() => void after(entryStore.keepTag(entry.id, tag))}
                aria-label={`Keep the suggested tag ${tag}`}
              >
                + {tag}
              </button>
              <button
                type="button"
                className={styles.remove}
                onClick={() => void after(entryStore.dismissTag(entry.id, tag))}
                aria-label={`Dismiss the suggested tag ${tag}`}
              >
                ×
              </button>
            </span>
          </li>
        ))}
        <li>
          {adding ? (
            <form
              className={styles.addForm}
              onSubmit={(event) => {
                event.preventDefault()
                void add()
              }}
            >
              <input
                className={styles.input}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={() => void add()}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setDraft('')
                    setAdding(false)
                  }
                }}
                list={listId}
                maxLength={32}
                placeholder="A tag"
                aria-label="New tag"
                autoFocus
              />
              <datalist id={listId}>
                {known
                  .filter((tag) => !entry.tags.includes(tag))
                  .map((tag) => (
                    <option key={tag} value={tag} />
                  ))}
              </datalist>
            </form>
          ) : (
            <button type="button" className={styles.action} onClick={() => setAdding(true)}>
              + Add tag
            </button>
          )}
        </li>
        <li>
          <button type="button" className={styles.action} onClick={() => void suggest()} disabled={busy}>
            {busy ? 'Finding tags…' : 'Suggest tags'}
          </button>
        </li>
      </ul>
      {proposals.length > 0 && <p className={styles.hint}>Dashed tags are a model's suggestions. Tap one to keep it.</p>}
      {fault && (
        <p className={styles.hint} role="status">
          {fault}
        </p>
      )}
    </section>
  )
}
