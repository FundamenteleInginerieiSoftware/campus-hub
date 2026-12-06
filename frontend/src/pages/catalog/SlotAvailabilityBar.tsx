import { Badge, Button, Divider, Group, Loader, Select, SimpleGrid, Switch, Text } from '@mantine/core'
import { IconCalendarClock, IconX } from '@tabler/icons-react'
import { nowInBucharest } from '../../api/reservations.ts'
import { BOOKING_DURATIONS } from '../../components/reservation/bookingRules.ts'
import { addMinutesToTime, buildStartTimeOptions, buildWeekdayOptions } from './slotHelpers.ts'

interface SlotAvailabilityBarProps {
  slotDay: string | null
  slotStartTime: string | null
  slotDuration: number
  onlyFree: boolean
  checking: boolean
  freeCountOnPage: number | null
  totalOnPage: number
  onSlotDayChange: (day: string | null) => void
  onSlotStartTimeChange: (time: string | null) => void
  onSlotDurationChange: (duration: number) => void
  onOnlyFreeChange: (onlyFree: boolean) => void
  onClearSlot: () => void
}

/**
 * Optional "Free in this slot" filter row on CatalogPage (#404).
 *
 * Reuses Calin's `bookingRules` (Mon–Fri, 08:00–20:00, 14-day horizon) and feeds the chosen window
 * to `GET /api/v1/reservations/availability` so the availability query stays in `reservation/`.
 */
export default function SlotAvailabilityBar({
  slotDay,
  slotStartTime,
  slotDuration,
  onlyFree,
  checking,
  freeCountOnPage,
  totalOnPage,
  onSlotDayChange,
  onSlotStartTimeChange,
  onSlotDurationChange,
  onOnlyFreeChange,
  onClearSlot,
}: SlotAvailabilityBarProps) {
  const now = nowInBucharest()
  const dayOptions = buildWeekdayOptions(now)
  const validTimes = buildStartTimeOptions(slotDay, slotDuration, now)
  const timeOptions = validTimes.map((t) => ({
    value: t,
    label: `${t} – ${addMinutesToTime(t, slotDuration)}`,
  }))
  const durationOptions = BOOKING_DURATIONS.map((d) => ({
    value: String(d.value),
    label: d.label,
  }))

  const hasSlot = Boolean(slotDay && slotStartTime)
  const endHHmm = slotStartTime ? addMinutesToTime(slotStartTime, slotDuration) : null

  return (
    <>
      <Divider my="sm" />
      <Group justify="space-between" align="center" mb="xs" wrap="wrap" gap="xs">
        <Group gap={6}>
          <IconCalendarClock size={16} />
          <Text size="sm" fw={600}>
            Free in this slot
          </Text>
          <Text size="xs" c="dimmed">
            (Mon–Fri, 08:00–20:00)
          </Text>
        </Group>

        {hasSlot ? (
          <Group gap="sm">
            {checking ? (
              <Group gap={6}>
                <Loader size={12} />
                <Text size="xs" c="dimmed">
                  Checking availability...
                </Text>
              </Group>
            ) : freeCountOnPage !== null ? (
              <Badge color={freeCountOnPage > 0 ? 'teal' : 'gray'} variant="light" size="sm">
                {freeCountOnPage} of {totalOnPage} on this page free ({slotStartTime}–{endHHmm})
              </Badge>
            ) : null}

            <Switch
              size="xs"
              label="Only free"
              checked={onlyFree}
              onChange={(e) => onOnlyFreeChange(e.currentTarget.checked)}
            />
          </Group>
        ) : null}
      </Group>

      <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="sm">
        <Select
          placeholder="Pick a weekday..."
          aria-label="Availability day"
          data={dayOptions}
          value={slotDay}
          onChange={(val) => {
            onSlotDayChange(val)
            if (!val) {
              onSlotStartTimeChange(null)
              return
            }
            let nextValid = buildStartTimeOptions(val, slotDuration, now)
            // Bug fixed (#468): between 19:00 and 19:29 on (Today), 60m has no valid slot while 30m
            // unlocks 19:30-20:00. Auto-switch duration to 30m so the Time Slot dropdown stays usable.
            if (nextValid.length === 0 && slotDuration > 30) {
              const halfHourValid = buildStartTimeOptions(val, 30, now)
              if (halfHourValid.length > 0) {
                onSlotDurationChange(30)
                nextValid = halfHourValid
              }
            }
            if (slotStartTime && nextValid.includes(slotStartTime)) {
              return
            }
            // Pick a sensible default time (10:00 if available, else the first valid slot).
            onSlotStartTimeChange(nextValid.includes('10:00') ? '10:00' : (nextValid[0] ?? null))
          }}
          clearable
        />

        <Select
          placeholder="Time slot"
          aria-label="Availability start time"
          data={timeOptions}
          value={slotStartTime && validTimes.includes(slotStartTime) ? slotStartTime : null}
          onChange={(val) => onSlotStartTimeChange(val)}
          disabled={!slotDay || timeOptions.length === 0}
          clearable
        />

        <Select
          placeholder="Duration"
          aria-label="Availability duration"
          data={durationOptions}
          value={String(slotDuration)}
          allowDeselect={false}
          onChange={(val) => {
            const nextDur = val ? Number(val) : 60
            onSlotDurationChange(nextDur)
            if (slotDay) {
              const nextValid = buildStartTimeOptions(slotDay, nextDur, now)
              if (slotStartTime && !nextValid.includes(slotStartTime)) {
                onSlotStartTimeChange(nextValid[0] ?? null)
              }
            }
          }}
          disabled={!slotDay}
        />

        {slotDay || slotStartTime ? (
          <Button variant="subtle" color="gray" leftSection={<IconX size={16} />} onClick={onClearSlot}>
            Clear slot
          </Button>
        ) : null}
      </SimpleGrid>
    </>
  )
}
