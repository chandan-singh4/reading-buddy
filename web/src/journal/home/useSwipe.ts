/**
 * Left and right swipes on an element, for paging the Index.
 *
 * A swipe must be mostly sideways and long enough to mean it, so a scroll that
 * drifts is not a page turn. A touch that starts at the screen's very edge is
 * left alone: on Android that edge belongs to the system's back gesture.
 */

import { useRef, type TouchEvent } from 'react'

const MIN_DISTANCE = 60
const EDGE = 24

export function useSwipe(onSwipe: (direction: 'left' | 'right') => void) {
  const start = useRef<{ x: number; y: number } | null>(null)

  return {
    onTouchStart(event: TouchEvent) {
      const touch = event.touches[0]
      if (!touch || touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE) {
        start.current = null
        return
      }
      start.current = { x: touch.clientX, y: touch.clientY }
    },
    onTouchEnd(event: TouchEvent) {
      const from = start.current
      const touch = event.changedTouches[0]
      start.current = null
      if (!from || !touch) return
      const dx = touch.clientX - from.x
      const dy = touch.clientY - from.y
      if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return
      onSwipe(dx < 0 ? 'left' : 'right')
    },
  }
}
