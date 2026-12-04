import {
  ActionIcon,
  Box,
  Button,
  Group,
  Paper,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import {
  IconBulb,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
} from '@tabler/icons-react'
import { useMemo, useRef, useState } from 'react'
import {
  BOOKING_DURATIONS,
  CLOSING_TIME,
  DEFAULT_START_TIME,
  OPENING_TIME,
  SLOT_STEP_MINUTES,
  TIME_STEPS,
} from './bookingRules.ts'
import {
  WEEKDAY_NAMES,
  findFirstValidSlotForDay,
  formatDateKey,
  isCalendarCellDisabled,
  toSlotDate,
} from './calendarScheduleUtils.ts'
import { MONTH_NAMES } from './reservationFormatters.ts'

type Props = {
  weekDays: Date[]
  today: Date
  maxBookingDate: Date
  selectedDay: string
  selectedStartTime: string
  maxAvailableMins: number
  effectiveDuration: number
  rovingTabTargetKey: string | null
  busy: boolean
  isPrevWeekDisabled: boolean
  isNextWeekDisabled: boolean
  prefersReducedMotion: boolean
  onPrevWeek: () => void
  onToday: () => void
  onNextWeek: () => void
  onDurationChange: (minutes: number) => void
  onSelectSlot: (day: string, time: string) => void
}

export default function CalendarWeekGrid({
  weekDays,
  today,
  maxBookingDate,
  selectedDay,
  selectedStartTime,
  maxAvailableMins,
  effectiveDuration,
  rovingTabTargetKey,
  busy,
  isPrevWeekDisabled,
  isNextWeekDisabled,
  prefersReducedMotion,
  onPrevWeek,
  onToday,
  onNextWeek,
  onDurationChange,
  onSelectSlot,
}: Props) {
  const gridRef = useRef<HTMLDivElement>(null)
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  const enabledCellKeys = useMemo(() => {
    const keys = new Set<string>()
    for (const d of weekDays) {
      const dayKey = formatDateKey(d)
      for (const stepTime of TIME_STEPS) {
        if (!isCalendarCellDisabled(d, stepTime, today, maxBookingDate)) {
          keys.add(`${dayKey}-${stepTime}`)
        }
      }
    }
    return keys
  }, [weekDays, today, maxBookingDate])
  const activeTabTargetKey = focusedKey && enabledCellKeys.has(focusedKey) ? focusedKey : rovingTabTargetKey

  return (
    <Paper withBorder p="md" radius="md" bg="var(--app-surface)">
      {/* Calendar Controls */}
      <Group justify="space-between" mb="md" wrap="wrap">
        <Group gap="xs">
          <ActionIcon
            variant="default"
            size="lg"
            onClick={onPrevWeek}
            disabled={isPrevWeekDisabled || busy}
            aria-label="Previous week"
          >
            <IconChevronLeft size={18} />
          </ActionIcon>
          <Button variant="default" size="xs" onClick={onToday} disabled={busy}>
            Today
          </Button>
          <ActionIcon
            variant="default"
            size="lg"
            onClick={onNextWeek}
            disabled={isNextWeekDisabled || busy}
            aria-label="Next week"
          >
            <IconChevronRight size={18} />
          </ActionIcon>

          <Text fw={600} size="md" ml="xs">
            {MONTH_NAMES[weekDays[0].getMonth()]} {weekDays[0].getDate()} –{' '}
            {weekDays[4].getMonth() !== weekDays[0].getMonth() ? `${MONTH_NAMES[weekDays[4].getMonth()]} ` : ''}
            {weekDays[4].getDate()}, {weekDays[4].getFullYear()}
          </Text>
        </Group>

        {/* Duration selector with auto-greyed-out constraint */}
        <Group gap="xs" align="center">
          <Text size="xs" fw={600} c="dimmed">
            Duration:
          </Text>
          <Group gap={4}>
            {BOOKING_DURATIONS.map((dur) => {
              const isDisabled = dur.value > maxAvailableMins || busy
              const isSelected = effectiveDuration === dur.value
              return (
                <Tooltip
                  key={dur.value}
                  label={
                    isDisabled
                      ? `Labs close at ${CLOSING_TIME}. At ${selectedStartTime}, max duration is ${maxAvailableMins} min.`
                      : dur.label
                  }
                  disabled={!isDisabled}
                >
                  <span style={{ display: 'inline-block', cursor: isDisabled ? 'not-allowed' : undefined }}>
                    <Button
                      size="xs"
                      variant={isSelected ? 'filled' : 'default'}
                      color={isSelected ? 'campus' : undefined}
                      disabled={isDisabled}
                      onClick={() => onDurationChange(dur.value)}
                      style={{
                        opacity: isDisabled ? 0.4 : 1,
                        cursor: isDisabled ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {dur.label}
                    </Button>
                  </span>
                </Tooltip>
              )
            })}
          </Group>
        </Group>
      </Group>

      {/* Calendar Grid Container (horizontally scrollable on narrow phones so columns never squish) */}
      <Box
        style={{
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          border: '1px solid var(--mantine-color-default-border)',
          borderRadius: '8px',
        }}
      >
        <div
          ref={gridRef}
          style={{
            display: 'grid',
            gridTemplateColumns: '60px repeat(5, 1fr)',
            minWidth: 520,
          }}
        >
          {/* Header Row: Corner + 5 Day Headers */}
          <Box
            style={{
              padding: '8px',
              borderBottom: '1px solid var(--mantine-color-default-border)',
              borderRight: '1px solid var(--mantine-color-default-border)',
              background: 'var(--mantine-color-body)',
            }}
          />
          {weekDays.map((d) => {
            const dayKey = formatDateKey(d)
            const isSelectedDay = dayKey === selectedDay
            const isPast = d < new Date(today.getFullYear(), today.getMonth(), today.getDate())
            // Check the day's first slot (08:00) for the header; each 30-min cell checks its exact timestamp.
            const isOutOfHorizon = toSlotDate(d, OPENING_TIME) > maxBookingDate
            const isToday = formatDateKey(d) === formatDateKey(today)
            const firstTodaySlot = isToday ? findFirstValidSlotForDay(d, today) : DEFAULT_START_TIME
            const isHeaderDisabled = isPast || isOutOfHorizon || firstTodaySlot === null
            const weekdayLabel = WEEKDAY_NAMES[d.getDay() === 0 ? 6 : d.getDay() - 1]
            const dayLabel = `${weekdayLabel} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`

            return (
              <UnstyledButton
                key={dayKey}
                type="button"
                className="calendar-grid-btn"
                disabled={isHeaderDisabled}
                aria-pressed={isSelectedDay}
                aria-label={`Select ${dayLabel}`}
                style={{
                  display: 'block',
                  width: '100%',
                  padding: '8px 4px',
                  textAlign: 'center',
                  borderBottom: '1px solid var(--mantine-color-default-border)',
                  borderRight: '1px solid var(--mantine-color-default-border)',
                  // Bug fixed: campus-light background with campus text was 4.09:1 (<4.5:1).
                  // Fix: filled campus background + white text gives 5.82:1 in light and dark mode.
                  background: isSelectedDay
                    ? 'var(--mantine-color-campus-filled)'
                    : isToday
                      ? 'var(--mantine-color-campus-light)'
                      : 'var(--mantine-color-body)',
                  color: isSelectedDay ? 'var(--mantine-color-white)' : undefined,
                  cursor: isHeaderDisabled ? 'not-allowed' : 'pointer',
                  opacity: isHeaderDisabled ? 0.5 : 1,
                }}
                onClick={() => {
                  if (!isHeaderDisabled) {
                    let newTime = selectedStartTime
                    if (isToday) {
                      const currentTotalMins = today.getHours() * 60 + today.getMinutes()
                      const [selH, selM] = selectedStartTime.split(':').map(Number)
                      if (selH * 60 + selM <= currentTotalMins) {
                        if (firstTodaySlot === null) return
                        newTime = firstTodaySlot
                      }
                    }
                    if (toSlotDate(d, newTime) > maxBookingDate) {
                      newTime = OPENING_TIME
                    }
                    setFocusedKey(null)
                    onSelectSlot(dayKey, newTime)
                  }
                }}
              >
                <Text component="span" display="block" size="xs" fw={700} c={isSelectedDay ? 'white' : 'dimmed'}>
                  {weekdayLabel}
                </Text>{' '}
                <Text component="span" display="block" size="sm" fw={isSelectedDay || isToday ? 700 : 500}>
                  {d.getDate()} {MONTH_NAMES[d.getMonth()]}
                </Text>
              </UnstyledButton>
            )
          })}

          {/* Time Rows */}
          {TIME_STEPS.map((stepTime) => {
            const isHourMark = stepTime.endsWith(':00')

            return (
              <Box key={stepTime} style={{ display: 'contents' }}>
                <Box
                  style={{
                    padding: '4px 6px',
                    fontSize: '12px',
                    textAlign: 'right',
                    color: 'var(--mantine-color-dimmed)',
                    borderBottom: isHourMark
                      ? '1px solid var(--mantine-color-default-border)'
                      : '1px dashed var(--mantine-color-default-border)',
                    borderRight: '1px solid var(--mantine-color-default-border)',
                    background: 'var(--mantine-color-body)',
                    userSelect: 'none',
                  }}
                >
                  {stepTime}
                </Box>

                {weekDays.map((d) => {
                  const dayKey = formatDateKey(d)
                  const isCellDisabled = isCalendarCellDisabled(d, stepTime, today, maxBookingDate)
                  const [stepH, stepM] = stepTime.split(':').map(Number)
                  const stepTotalMins = stepH * 60 + stepM
                  const isSelectedSlot = dayKey === selectedDay && stepTime === selectedStartTime
                  const weekdayLabel = WEEKDAY_NAMES[d.getDay() === 0 ? 6 : d.getDay() - 1]
                  const cellKey = `${dayKey}-${stepTime}`

                  const [selH, selM] = selectedStartTime.split(':').map(Number)
                  const selStartMins = selH * 60 + selM
                  const isInsideSelectedBlock =
                    dayKey === selectedDay &&
                    stepTotalMins >= selStartMins &&
                    stepTotalMins < selStartMins + effectiveDuration

                  return (
                    <UnstyledButton
                      key={cellKey}
                      type="button"
                      className={
                        isInsideSelectedBlock ? 'calendar-grid-btn calendar-grid-btn--selected' : 'calendar-grid-btn'
                      }
                      disabled={isCellDisabled}
                      tabIndex={activeTabTargetKey === cellKey ? 0 : -1}
                      aria-pressed={isSelectedSlot}
                      aria-label={`${weekdayLabel} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]} at ${stepTime}${
                        isCellDisabled
                          ? ', not available'
                          : isSelectedSlot
                            ? ', selected start time'
                            : isInsideSelectedBlock
                              ? ', inside selected window'
                              : ''
                      }`}
                      data-time={stepTime}
                      data-day={dayKey}
                      onFocus={() => {
                        if (!isCellDisabled) {
                          setFocusedKey(cellKey)
                        }
                      }}
                      onKeyDown={(e) => {
                        const delta: Record<string, [number, number]> = {
                          ArrowRight: [1, 0],
                          ArrowLeft: [-1, 0],
                          ArrowDown: [0, 1],
                          ArrowUp: [0, -1],
                        }
                        const move = delta[e.key]
                        if (!move) return
                        e.preventDefault()
                        const dayIdx = weekDays.findIndex((x) => formatDateKey(x) === dayKey)
                        const stepIdx = TIME_STEPS.indexOf(stepTime)
                        for (let step = 1; ; step++) {
                          const nextDay = weekDays[dayIdx + move[0] * step]
                          const nextStep = TIME_STEPS[stepIdx + move[1] * step]
                          if (!nextDay || !nextStep) return
                          const nextDayKey = formatDateKey(nextDay)
                          const target = gridRef.current?.querySelector<HTMLButtonElement>(
                            `[data-day="${nextDayKey}"][data-time="${nextStep}"]`,
                          )
                          if (target && !target.disabled) {
                            setFocusedKey(`${nextDayKey}-${nextStep}`)
                            target.focus()
                            return
                          }
                        }
                      }}
                      onClick={() => {
                        if (!isCellDisabled) {
                          setFocusedKey(null)
                          onSelectSlot(dayKey, stepTime)
                        }
                      }}
                      style={{
                        width: '100%',
                        height: '32px',
                        borderBottom: isHourMark
                          ? '1px solid var(--mantine-color-default-border)'
                          : '1px dashed var(--mantine-color-default-border)',
                        borderRight: '1px solid var(--mantine-color-default-border)',
                        background: isInsideSelectedBlock
                          ? 'var(--mantine-color-campus-filled)'
                          : isSelectedSlot
                            ? 'var(--mantine-color-campus-light)'
                            : 'transparent',
                        color: isInsideSelectedBlock ? 'var(--mantine-color-white)' : undefined,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: isCellDisabled ? 'not-allowed' : 'pointer',
                        opacity: isCellDisabled ? 0.35 : 1,
                        fontSize: '12px',
                        fontWeight: isInsideSelectedBlock || isSelectedSlot ? 700 : 600,
                        transition: prefersReducedMotion ? 'none' : 'background 0.15s ease',
                      }}
                    >
                      {isSelectedSlot && (
                        <Group gap={2} wrap="nowrap">
                          <IconCheck size={12} aria-hidden="true" />
                          <span>Start</span>
                        </Group>
                      )}
                    </UnstyledButton>
                  )
                })}
              </Box>
            )
          })}
        </div>
      </Box>

      <Group justify="space-between" mt="sm">
        <Group gap={6} wrap="nowrap">
          <IconBulb size={14} color="var(--mantine-color-dimmed)" aria-hidden="true" />
          <Text size="xs" c="dimmed">
            Click any {SLOT_STEP_MINUTES}-min slot cell on the grid to set your reservation start time.
          </Text>
        </Group>
        <Group gap="xs">
          <Group gap={4}>
            <Box w={12} h={12} style={{ background: 'var(--mantine-color-campus-filled)', borderRadius: 2 }} />
            <Text size="xs" c="dimmed">
              Your selected window
            </Text>
          </Group>
          <Group gap={4}>
            <Box w={12} h={12} style={{ background: 'var(--mantine-color-default-border)', borderRadius: 2 }} />
            <Text size="xs" c="dimmed">
              Available slot
            </Text>
          </Group>
        </Group>
      </Group>
    </Paper>
  )
}
