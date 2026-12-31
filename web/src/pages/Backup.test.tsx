// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { backUpNow, backupStatus } from '../storage/sync/index.ts'
import Backup, { ago, headline } from './Backup.tsx'

vi.mock('../storage/sync/index.ts', () => ({
  backupStatus: vi.fn(),
  backUpNow: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.mocked(backupStatus).mockReset()
  vi.mocked(backUpNow).mockReset()
})

const AT = Date.parse('2026-12-31T12:00:00.000Z')

describe('the backup line', () => {
  it('says when it last worked', () => {
    expect(headline({ pending: 0, lastSavedAt: '2026-12-31T11:57:00.000Z' }, AT)).toBe('Backed up 3 minutes ago.')
  })

  it('says it failed when the failure is newer than the last success', () => {
    const status = {
      pending: 2,
      lastSavedAt: '2026-12-31T09:00:00.000Z',
      lastErrorAt: '2026-12-31T11:00:00.000Z',
      lastError: 'permission denied',
    }
    expect(headline(status, AT)).toBe('The last backup failed 1 hour ago.')
  })

  it('tells "never ran" from "found no sign-in"', () => {
    expect(headline({ pending: 1 }, AT)).toBe('Not backed up yet.')
    expect(headline({ pending: 1, lastNoSessionAt: '2026-12-31T11:59:00.000Z' }, AT)).toContain('live sign-in')
  })

  it('counts time in words', () => {
    expect(ago('2026-12-31T11:59:40.000Z', AT)).toBe('just now')
    expect(ago('2026-12-31T10:00:00.000Z', AT)).toBe('2 hours ago')
  })
})

describe('Backup', () => {
  it('shows nothing where there is no backup', async () => {
    vi.mocked(backupStatus).mockResolvedValue(undefined)
    const { container } = render(<Backup />)
    await Promise.resolve()
    expect(container.textContent).toBe('')
  })

  it('shows the error the reader asked for with "Back up now"', async () => {
    vi.mocked(backupStatus).mockResolvedValue({ pending: 1 })
    vi.mocked(backUpNow).mockRejectedValue(new Error('Could not save: permission denied'))
    render(<Backup />)

    fireEvent.click(await screen.findByRole('button', { name: 'Back up now' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Could not save: permission denied')
    expect(screen.getByText('1 change is waiting to be sent.')).toBeTruthy()
  })
})
