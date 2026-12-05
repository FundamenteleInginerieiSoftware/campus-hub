import { Badge, Button, Group, Paper, Progress, Text, VisuallyHidden } from '@mantine/core'
import { IconCheck, IconLock, IconLockOpen } from '@tabler/icons-react'
import { memo, useEffect, useRef, useState } from 'react'
import { HOLD_DURATION_SECONDS } from './bookingRules.ts'

type Props = {
  deadline: number
  onExpire: () => void
  onConfirm: () => void
  onRelease: () => void
  bookingLoading: boolean
  holdLoading: boolean
  waitlistLoading: boolean
}

function secondsUntil(deadline: number): number {
  return Math.max(0, Math.round((deadline - Date.now()) / 1000))
}

// Memoized and self-ticking so the 1-second hold countdown never re-renders the 120-cell calendar grid (#469 item 2).
const HoldCountdown = memo(function HoldCountdown({
  deadline,
  onExpire,
  onConfirm,
  onRelease,
  bookingLoading,
  holdLoading,
  waitlistLoading,
}: Props) {
  const [remaining, setRemaining] = useState(() => secondsUntil(deadline))
  const [lowTimeAnnouncement, setLowTimeAnnouncement] = useState('')
  const announced15Ref = useRef(false)

  useEffect(() => {
    announced15Ref.current = false
    const tick = () => {
      const next = secondsUntil(deadline)
      setRemaining(next)
      // Trigger once at <= 15s (rather than === 15) so throttled background tabs never miss the warning.
      if (next > 0 && next <= 15 && !announced15Ref.current) {
        announced15Ref.current = true
        setLowTimeAnnouncement('Your slot hold ends in 15 seconds.')
      }
      if (next <= 0) {
        onExpire()
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [deadline, onExpire])

  const isLow = remaining <= 15

  // F9: plain wording instead of lock jargon.
  return (
    <Paper withBorder p="xs" radius="sm" bg="var(--mantine-color-campus-light)">
      <Group justify="space-between" mb={4}>
        <Group gap={6}>
          <IconLock size={16} color="var(--mantine-color-campus-filled)" aria-hidden="true" />
          {/* Visible timer stays silent so screen readers don't speak every second; VisuallyHidden below announces 15s & expiry. */}
          <Text size="xs" fw={700} c="campus" role="timer" aria-live="off">
            Slot held for you: {remaining}s
          </Text>
        </Group>
        <Badge size="xs" color={isLow ? 'red' : 'campus'}>
          {remaining}s left
        </Badge>
      </Group>
      <VisuallyHidden aria-live="polite" role="status">
        {lowTimeAnnouncement}
      </VisuallyHidden>
      <Progress
        value={(remaining / HOLD_DURATION_SECONDS) * 100}
        color={isLow ? 'red' : 'campus'}
        size="xs"
        mb="xs"
        aria-label="Hold time remaining"
      />
      <Text size="xs" c="dimmed" mb="xs">
        Slot held exclusively. Click Confirm to finalize your booking or Release to free the slot.
      </Text>
      <Group gap="xs" grow>
        <Button
          size="xs"
          color="teal"
          leftSection={<IconCheck size={14} />}
          onClick={onConfirm}
          loading={bookingLoading}
          disabled={holdLoading || waitlistLoading}
        >
          Confirm reservation
        </Button>
        <Button
          size="xs"
          variant="default"
          leftSection={<IconLockOpen size={14} />}
          onClick={onRelease}
          disabled={bookingLoading || holdLoading || waitlistLoading}
        >
          Release
        </Button>
      </Group>
    </Paper>
  )
})

export default HoldCountdown
