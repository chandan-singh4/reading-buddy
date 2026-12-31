/**
 * The backup, made visible (WP-66).
 *
 * Every push runs quietly and swallows its errors, because a sync must never
 * break a screen. That left the reader no way to know the backup worked short
 * of opening Supabase's table editor — and an empty table there proved nothing,
 * since "never ran" and "failed every time" look the same. This card is the
 * proof the reader can read on the phone.
 */

import { useCallback, useEffect, useState } from 'react'

import { backUpNow, backupStatus, type SyncStatus } from '../storage/sync/index.ts'
import styles from './page.module.css'
import local from './Settings.module.css'

/** Often enough that "Back up now" and a fresh highlight show up while looking. */
const REFRESH_MS = 5000

export default function Backup() {
  const [status, setStatus] = useState<SyncStatus | undefined | null>(null)
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setStatus(await backupStatus())
    } catch {
      setStatus(undefined)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  // Not loaded yet, or no backup on this device (no account, or the device
  // library). Saying nothing is right for both.
  if (!status) return null

  const now = async () => {
    setBusy(true)
    setFault(null)
    try {
      await backUpNow()
    } catch (error) {
      setFault(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
      await refresh()
    }
  }

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Backup</h2>
      <div className={styles.card}>
        <p className={local.backupLine} role="status">
          {headline(status)}
        </p>
        {detail(status) && <p className={local.backupDetail}>{detail(status)}</p>}
        {fault && (
          <p className={local.backupDetail} role="alert">
            {fault}
          </p>
        )}
        <p className={local.backupDetail}>
          Your notes, highlights, Veda chats, reading sessions, summaries, words and journal are
          copied to your account.
        </p>
        <button type="button" className={styles.importButton} onClick={() => void now()} disabled={busy}>
          {busy ? 'Backing up…' : 'Back up now'}
        </button>
      </div>
    </section>
  )
}

/** The one line that answers "is it working?". */
export function headline(status: SyncStatus, at: number = Date.now()): string {
  const failed = status.lastErrorAt && (!status.lastSavedAt || status.lastErrorAt > status.lastSavedAt)
  if (failed) return `The last backup failed ${ago(status.lastErrorAt!, at)}.`
  if (status.lastSavedAt) return `Backed up ${ago(status.lastSavedAt, at)}.`
  if (status.lastNoSessionAt) return 'Not backed up yet. It waits for a signal and a live sign-in.'
  return 'Not backed up yet.'
}

/** What is waiting, and why, when that is worth saying. */
export function detail(status: SyncStatus): string | undefined {
  const failed = status.lastErrorAt && (!status.lastSavedAt || status.lastErrorAt > status.lastSavedAt)
  const parts: string[] = []
  if (failed && status.lastError) parts.push(`The error said: ${status.lastError}`)
  if (status.pending > 0) {
    parts.push(status.pending === 1 ? '1 change is waiting to be sent.' : `${status.pending} changes are waiting to be sent.`)
  }
  return parts.length > 0 ? parts.join(' ') : undefined
}

export function ago(iso: string, at: number = Date.now()): string {
  const minutes = Math.round((at - Date.parse(iso)) / 60_000)
  if (Number.isNaN(minutes)) return 'at an unknown time'
  if (minutes < 1) return 'just now'
  if (minutes === 1) return '1 minute ago'
  if (minutes < 60) return `${minutes} minutes ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  return `on ${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`
}
