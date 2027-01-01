// @vitest-environment jsdom
//
// The night light control and the clock that drives the layer.

import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import NightLightControl, { useNightWarmth } from './NightLight.tsx'
import { DEFAULT_SETTINGS } from './readerSettings.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('switches on, opens the chart, and changes the time zone', () => {
  const change = vi.fn()
  render(<NightLightControl settings={DEFAULT_SETTINGS} onSettingsChange={change} />)

  const toggle = screen.getByRole('switch', { name: 'Night light' })
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(toggle)
  expect(change).toHaveBeenCalledWith({ nightLight: true })

  fireEvent.click(screen.getByRole('button', { name: 'About night light' }))
  expect(screen.getByRole('img', { name: 'Warmth across today' })).toBeTruthy()
  const zone = screen.getByRole('combobox', { name: 'Time zone' }) as HTMLSelectElement
  expect(zone.value).toBe('America/New_York')
  fireEvent.change(zone, { target: { value: 'Europe/London' } })
  expect(change).toHaveBeenCalledWith({ nightZone: 'Europe/London' })
})

it('warms the page at night only while it is switched on', () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 5), toFake: ['Date', 'setInterval', 'clearInterval'] }) // midnight EST
  const read = () => Number(document.documentElement.style.getPropertyValue('--reader-night'))

  const { rerender } = renderHook((props) => useNightWarmth(props), {
    initialProps: { nightLight: false, nightZone: 'America/New_York' },
  })
  expect(read()).toBe(0)
  rerender({ nightLight: true, nightZone: 'America/New_York' })
  expect(read()).toBeGreaterThan(0)
})
