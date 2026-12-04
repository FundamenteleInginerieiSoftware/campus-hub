import { Notification, Stack } from '@mantine/core'
import { IconBell } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { connectLive, subscribeLive, type LiveEvent } from '../api/live.ts'

type ToastItem = {
  id: number
  event: LiveEvent
}

const MAX_VISIBLE_TOASTS = 3
const AUTO_CLOSE_MS = 8000

/**
 * Floating bottom-right toast stack that opens the live SSE stream on mount and displays
 * incoming notifications (newest on top, max 3 cards, auto-closing after 8 seconds unless
 * hovered or focused — WCAG 2.2.1).
 *
 * Mounted once inside AppLayout.tsx (Stefania, #345).
 */
export default function LiveToasts() {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextIdRef = useRef(1)
  // Track visible toast IDs in a ref so timer eviction happens outside the React state updater
  // (keeping setItems pure even under StrictMode double-invocation).
  const activeIdsRef = useRef<number[]>([])
  const timersRef = useRef<Map<number, number>>(new Map())

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timersRef.current.delete(id)
    }
    activeIdsRef.current = activeIdsRef.current.filter((activeId) => activeId !== id)
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  // Bug fixed (#468): toasts always vanished after 8 s, so keyboard/screen-reader users could not finish reading.
  // Fix: hovering or focusing a toast pauses its countdown; leaving/blurring starts a fresh 8 s timer (WCAG 2.2.1).
  const startTimer = useCallback(
    (id: number) => {
      const old = timersRef.current.get(id)
      if (old !== undefined) window.clearTimeout(old)
      timersRef.current.set(id, window.setTimeout(() => dismiss(id), AUTO_CLOSE_MS))
    },
    [dismiss],
  )

  const pauseTimer = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  useEffect(() => {
    const timers = timersRef.current
    const stop = connectLive()
    const off = subscribeLive((event) => {
      const id = nextIdRef.current
      nextIdRef.current += 1

      const updatedIds = [id, ...activeIdsRef.current]
      if (updatedIds.length > MAX_VISIBLE_TOASTS) {
        const evictedIds = updatedIds.slice(MAX_VISIBLE_TOASTS)
        for (const oldId of evictedIds) {
          const oldTimer = timers.get(oldId)
          if (oldTimer !== undefined) {
            window.clearTimeout(oldTimer)
            timers.delete(oldId)
          }
        }
        activeIdsRef.current = updatedIds.slice(0, MAX_VISIBLE_TOASTS)
      } else {
        activeIdsRef.current = updatedIds
      }

      setItems((prev) => [{ id, event }, ...prev].slice(0, MAX_VISIBLE_TOASTS))
      startTimer(id)
    })

    return () => {
      off()
      stop()
      for (const timer of timers.values()) {
        window.clearTimeout(timer)
      }
      timers.clear()
      activeIdsRef.current = []
    }
  }, [startTimer])

  // Keep the aria-live container mounted even when empty so screen readers register the live
  // region before the first toast arrives.
  return (
    <div
      aria-live="polite"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 16,
        zIndex: 400,
        width: 360,
        maxWidth: 'calc(100vw - 32px)',
        pointerEvents: items.length === 0 ? 'none' : 'auto',
      }}
    >
      {items.length > 0 && (
        <Stack gap="xs">
          {items.map(({ id, event }) => (
            <Notification
              key={id}
              icon={<IconBell size={18} />}
              color="campus"
              title={event.title}
              onClose={() => dismiss(id)}
              closeButtonProps={{ 'aria-label': 'Dismiss notification' }}
              onMouseEnter={() => pauseTimer(id)}
              onMouseLeave={() => startTimer(id)}
              onFocus={() => pauseTimer(id)}
              onBlur={(e) => {
                // Focus moving between the toast's own children must not restart the timer.
                if (!e.currentTarget.contains(e.relatedTarget)) startTimer(id)
              }}
              withBorder
              radius="md"
            >
              {event.message}
            </Notification>
          ))}
        </Stack>
      )}
    </div>
  )
}
