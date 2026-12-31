/**
 * The recap card at the head of an Index page. Empty until the reader asks;
 * then a few lines, the model that wrote them, and — if entries changed since —
 * a plain note that the recap is older than what sits under it.
 */

import { useState } from 'react'

import { modelName } from '../../reader/tutor.ts'
import type { StoredEntry } from '../../storage/index.ts'
import type { Period } from '../filters.ts'
import { askRecap, readRecap, signature, type Recap } from '../recap.ts'
import { SparkleIcon } from './Icons.tsx'
import styles from './home.module.css'

export default function PeriodRecap({ period, entries }: { period: Period; entries: StoredEntry[] }) {
  // The parent keys this card by period, so a new page starts it fresh.
  const [recap, setRecap] = useState<Recap | undefined>(() => readRecap(period))
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)

  if (entries.length === 0) return null

  const ask = async () => {
    setBusy(true)
    setFault(null)
    try {
      setRecap(await askRecap(period, entries))
    } catch (error) {
      setFault(error instanceof Error ? error.message : 'No model answered. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  const label = `Sum up this ${period.kind}`

  if (!recap) {
    return (
      <div className={styles.recapAsk}>
        <button type="button" className={styles.recapButton} onClick={() => void ask()} disabled={busy}>
          <SparkleIcon />
          {busy ? 'Reading your entries…' : label}
        </button>
        {fault && (
          <p className={styles.recapFault} role="alert">
            {fault}
          </p>
        )}
      </div>
    )
  }

  const stale = recap.from !== signature(entries)
  return (
    <section className={`${styles.card} ${styles.recap}`} aria-label="Recap" aria-busy={busy}>
      <span className={styles.eyebrow}>Recap · written by {modelName(recap.model)}</span>
      <p className={styles.recapText}>{recap.text}</p>
      {stale && <p className={styles.recapStale}>Written before your latest changes in this {period.kind}.</p>}
      {fault && (
        <p className={styles.recapFault} role="alert">
          {fault}
        </p>
      )}
      <button type="button" className={styles.link} onClick={() => void ask()} disabled={busy}>
        {busy ? 'Reading your entries…' : 'Write it again'}
      </button>
    </section>
  )
}
