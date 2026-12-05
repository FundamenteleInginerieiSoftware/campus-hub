import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Paper,
  Stack,
  Text,
  VisuallyHidden,
} from '@mantine/core'
import { IconCalendar, IconCheck, IconClock, IconLock, IconX } from '@tabler/icons-react'
import type {
  AssetSummary,
  AvailabilityResponse,
  FreeSlotOption,
  ReservationHoldResponse,
} from '../../api/reservations.ts'
import ErrorAlert from '../ErrorAlert.tsx'
import {
  CLOSING_TIME,
  MAX_ACTIVE_RESERVATIONS,
  MAX_ADVANCE_DAYS,
  OPENING_TIME,
} from './bookingRules.ts'
import { addMinutesToTimeString } from './calendarScheduleUtils.ts'
import HoldCountdown from './HoldCountdown.tsx'
import { formatSlotDate, formatSlotTime } from './reservationFormatters.ts'

type Props = {
  initialAsset: AssetSummary
  asset: AssetSummary
  selectedDay: string | null
  selectedStartTime: string | null
  effectiveDuration: number
  isPhone?: boolean
  availability: { checking: boolean; data: AvailabilityResponse | null; error: unknown }
  isSlotAvailable: boolean
  hasSlotConflict: boolean
  showWaitlistPanel: boolean
  substituteAssets: AssetSummary[]
  totalAvailableSubstitutes: number
  nextFreeSlots: FreeSlotOption[]
  activeHold: ReservationHoldResponse | null
  holdDeadline: number
  holdLoading: boolean
  holdError: unknown
  holdExpiredNotice: boolean
  bookingLoading: boolean
  bookingError: unknown
  waitlistLoading: boolean
  waitlistError: unknown
  hasJoinedWaitlistForSlot: boolean
  waitlistJoinedId?: number
  onSwitchToSubstitute: (sub: AssetSummary) => void
  onSelectRecommendedSlot: (slot: FreeSlotOption) => void
  onJoinWaitlist: () => void
  onNavigateReservations: () => void
  onHoldExpire: () => void
  onAcquireHold: () => void
  onReleaseHold: () => void
  onConfirmBooking: () => void
}

export default function BookingConfirmationPanel({
  initialAsset,
  asset,
  selectedDay,
  selectedStartTime,
  effectiveDuration,
  isPhone = false,
  availability,
  isSlotAvailable,
  hasSlotConflict,
  showWaitlistPanel,
  substituteAssets,
  totalAvailableSubstitutes,
  nextFreeSlots,
  activeHold,
  holdDeadline,
  holdLoading,
  holdError,
  holdExpiredNotice,
  bookingLoading,
  bookingError,
  waitlistLoading,
  waitlistError,
  hasJoinedWaitlistForSlot,
  waitlistJoinedId,
  onSwitchToSubstitute,
  onSelectRecommendedSlot,
  onJoinWaitlist,
  onNavigateReservations,
  onHoldExpire,
  onAcquireHold,
  onReleaseHold,
  onConfirmBooking,
}: Props) {
  const anyLoading = holdLoading || bookingLoading || waitlistLoading
  const hasSlotSelection = selectedDay !== null && selectedStartTime !== null

  return (
    <Card withBorder p="lg" radius="md" bg="var(--app-surface)" style={{ position: 'sticky', top: 80 }}>
      <Text fw={700} size="lg" mb="sm">
        Confirm Reservation
      </Text>

      <ErrorAlert error={bookingError} />
      <ErrorAlert error={availability.error} />

      <Stack gap="sm">
        <div>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            Selected Equipment
          </Text>
          <Text fw={600} size="md">
            {asset.name}
          </Text>
          <Text size="xs" c="dimmed">
            {asset.model}
          </Text>
          {asset.id !== initialAsset.id && (
            <Group gap={6} mt={4}>
              <Badge size="xs" color="teal" variant="light">
                Switched unit
              </Badge>
              <Button
                size="xs"
                variant="subtle"
                disabled={anyLoading}
                onClick={() => onSwitchToSubstitute(initialAsset)}
              >
                Back to {initialAsset.name}
              </Button>
            </Group>
          )}
        </div>

        <div>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            Date
          </Text>
          <Group gap="xs" mt={2}>
            <IconCalendar size={16} />
            <Text fw={600} c={hasSlotSelection ? undefined : 'dimmed'}>
              {selectedDay ? formatSlotDate(selectedDay) : isPhone ? 'Pick a day and start time' : 'Pick a start time on the grid'}
            </Text>
          </Group>
        </div>

        <div>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            Time Slot
          </Text>
          <Group gap="xs" mt={2}>
            <IconClock size={16} />
            <Text fw={600} c={hasSlotSelection ? undefined : 'dimmed'}>
              {selectedStartTime
                ? `${selectedStartTime} – ${addMinutesToTimeString(selectedStartTime, effectiveDuration)} (${effectiveDuration} min)`
                : `${effectiveDuration} min selected — pick a start time`}
            </Text>
          </Group>
        </div>

        {/* Live Availability Status — keep title on theme text color so light-green/red alerts pass 4.5:1 contrast. */}
        {!hasSlotSelection ? (
          <Alert color="gray" styles={{ label: { color: 'var(--mantine-color-text)' } }} icon={<IconClock size={18} />} title="No start time picked yet">
            <Text size="xs">
              {isPhone
                ? 'Choose a day and start time above to check availability and enable booking.'
                : 'Pick a start time on the grid to check availability and enable booking.'}
            </Text>
          </Alert>
        ) : (
          <Alert
            color={availability.checking ? 'gray' : isSlotAvailable ? 'green' : 'red'}
            styles={{ label: { color: 'var(--mantine-color-text)' } }}
            icon={
              availability.checking ? (
                <IconClock size={18} />
              ) : isSlotAvailable ? (
                <IconCheck size={18} />
              ) : (
                <IconX size={18} />
              )
            }
            title={
              availability.checking
                ? 'Checking slot availability...'
                : isSlotAvailable
                  ? 'Slot is available!'
                  : 'Slot is not available'
            }
          >
            {!availability.checking && isSlotAvailable && (
              <Text size="xs">This equipment is free and ready to be booked for the chosen interval.</Text>
            )}
            {!availability.checking && !isSlotAvailable && (
              <Text size="xs">
                {availability.data?.conflictReason === 'RESERVATION_CONFLICT'
                  ? 'Another student has already reserved this equipment during this time window.'
                  : availability.data?.conflictReason === 'ASSET_NOT_BOOKABLE'
                    ? 'Equipment is currently under maintenance or retired.'
                    : 'Cannot book this slot (outside opening hours, limit reached, or invalid interval).'}
              </Text>
            )}
          </Alert>
        )}

        {hasSlotSelection && !availability.checking && !isSlotAvailable && substituteAssets.length > 0 && (
          <Paper withBorder p="xs" radius="sm" bg="var(--mantine-color-teal-light)">
            <Stack gap={6}>
              <Group justify="space-between" gap="xs">
                <Text size="xs" fw={700} c="var(--mantine-color-teal-light-color)">
                  Free units of model {asset.model} for this slot:
                </Text>
                <Badge size="xs" color="teal" variant="light">
                  {totalAvailableSubstitutes} available
                </Badge>
              </Group>
              {substituteAssets.map((sub) => (
                <Group
                  key={sub.id}
                  justify="space-between"
                  align="center"
                  wrap="nowrap"
                  p={6}
                  style={{
                    backgroundColor: 'var(--app-surface)',
                    borderRadius: 'var(--mantine-radius-sm)',
                    border: '1px solid var(--mantine-color-teal-light-hover)',
                  }}
                >
                  <Box style={{ minWidth: 0 }}>
                    <Group gap={6} wrap="nowrap">
                      <Text size="xs" fw={600} truncate>
                        {sub.name}
                      </Text>
                      {asset.labRoomId != null && sub.labRoomId === asset.labRoomId && (
                        <Badge size="xs" color="campus" variant="light">
                          Same room
                        </Badge>
                      )}
                    </Group>
                    <Text size="xs" c="dimmed" ff="monospace">
                      SN: {sub.serialNumber}
                    </Text>
                  </Box>
                  <Button
                    size="xs"
                    variant="light"
                    color="teal"
                    disabled={anyLoading}
                    onClick={() => onSwitchToSubstitute(sub)}
                  >
                    Switch unit
                  </Button>
                </Group>
              ))}
              {totalAvailableSubstitutes > substituteAssets.length && (
                <Text size="xs" c="dimmed">
                  Showing the first {substituteAssets.length} of {totalAvailableSubstitutes} free units.
                </Text>
              )}
            </Stack>
          </Paper>
        )}

        {hasSlotSelection && !availability.checking && hasSlotConflict && nextFreeSlots.length > 0 && (
          <Paper withBorder p="xs" radius="sm" bg="var(--mantine-color-blue-light)">
            <Stack gap={6}>
              <Text size="xs" fw={700} c="var(--mantine-color-blue-light-color)">
                Next free slots on this unit:
              </Text>
              {nextFreeSlots.map((slot) => (
                <Button
                  key={slot.startTime}
                  size="xs"
                  variant="light"
                  color="blue"
                  justify="space-between"
                  fullWidth
                  disabled={anyLoading}
                  onClick={() => onSelectRecommendedSlot(slot)}
                >
                  {formatSlotDate(slot.startTime)} • {formatSlotTime(slot.startTime, slot.endTime)}
                </Button>
              ))}
            </Stack>
          </Paper>
        )}

        {showWaitlistPanel && (
          <Paper withBorder p="xs" radius="sm" bg="var(--app-surface)">
            <Stack gap={6}>
              <Text size="xs" fw={600}>
                Need this exact slot?
              </Text>
              <ErrorAlert error={waitlistError} />
              {hasJoinedWaitlistForSlot ? (
                <Alert color="blue" variant="light" p="xs">
                  <Group justify="space-between" gap="xs" wrap="wrap">
                    <Text size="xs">
                      Added to FIFO waitlist (#{waitlistJoinedId}). You will be promoted automatically if the slot opens
                      up.
                    </Text>
                    <Button size="xs" variant="subtle" onClick={onNavigateReservations}>
                      View in My reservations
                    </Button>
                  </Group>
                </Alert>
              ) : (
                <Button
                  size="xs"
                  variant="light"
                  color="blue"
                  fullWidth
                  loading={waitlistLoading}
                  disabled={holdLoading || bookingLoading}
                  onClick={onJoinWaitlist}
                >
                  Waitlist
                </Button>
              )}
            </Stack>
          </Paper>
        )}

        {/* Rules reminders */}
        <Stack gap={4} p="xs" style={{ background: 'var(--mantine-color-body)', borderRadius: 6 }}>
          <Group gap={6} wrap="nowrap">
            <IconCheck size={12} color="var(--mantine-color-teal-filled)" aria-hidden="true" />
            <Text size="xs" c="dimmed">
              Labs open: <b>{OPENING_TIME} – {CLOSING_TIME} (Mon–Fri)</b>
            </Text>
          </Group>
          <Group gap={6} wrap="nowrap">
            <IconCheck size={12} color="var(--mantine-color-teal-filled)" aria-hidden="true" />
            <Text size="xs" c="dimmed">
              Maximum <b>{MAX_ACTIVE_RESERVATIONS} active reservations</b> per student
            </Text>
          </Group>
          <Group gap={6} wrap="nowrap">
            <IconCheck size={12} color="var(--mantine-color-teal-filled)" aria-hidden="true" />
            <Text size="xs" c="dimmed">
              Book up to <b>{MAX_ADVANCE_DAYS} days</b> in advance
            </Text>
          </Group>
        </Stack>

        <ErrorAlert error={holdError || bookingError} />

        {/* Kept mounted outside HoldCountdown so expiry stays announced even after the banner closes. */}
        <VisuallyHidden aria-live="polite" role="status">
          {holdExpiredNotice ? 'Your slot hold has expired.' : ''}
        </VisuallyHidden>

        {/* Concurrency Slot Hold Locking Banner */}
        {activeHold ? (
          <HoldCountdown
            deadline={holdDeadline}
            onExpire={onHoldExpire}
            onConfirm={onConfirmBooking}
            onRelease={onReleaseHold}
            bookingLoading={bookingLoading}
            holdLoading={holdLoading}
            waitlistLoading={waitlistLoading}
          />
        ) : (
          <Stack gap="xs" mt="xs">
            <Button
              size="sm"
              variant="light"
              color="campus"
              fullWidth
              leftSection={<IconLock size={16} />}
              onClick={onAcquireHold}
              loading={holdLoading}
              disabled={
                !hasSlotSelection ||
                !isSlotAvailable ||
                availability.checking ||
                asset.status !== 'AVAILABLE' ||
                bookingLoading ||
                waitlistLoading
              }
            >
              Hold this slot for 1 minute
            </Button>
            {!isPhone && (
              <Button
                size="md"
                color="campus"
                fullWidth
                onClick={onConfirmBooking}
                loading={bookingLoading}
                disabled={
                  !hasSlotSelection ||
                  !isSlotAvailable ||
                  availability.checking ||
                  asset.status !== 'AVAILABLE' ||
                  holdLoading ||
                  waitlistLoading
                }
              >
                Confirm booking
              </Button>
            )}
          </Stack>
        )}
      </Stack>
    </Card>
  )
}
