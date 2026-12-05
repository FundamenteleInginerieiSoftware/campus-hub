import {
  ActionIcon,
  Box,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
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
  CLOSE_MINUTES,
  DEFAULT_START_TIME,
  OPENING_TIME,
  SLOT_STEP_MINUTES,
  TIME_STEPS,
} from './bookingRules.ts'
import {
  WEEKDAY_NAMES,
  addMinutesToTimeString,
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
  selectedDay: string | null
  selectedStartTime: string | null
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
  const isPhone = useMediaQuery('(max-width: 48em)')
  const gridRef = useRef<HTMLDivElement>(null)
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  const [phoneDayOverride, setPhoneDayOverride] = useState<string | null>(null)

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

  const dayMeta = useMemo(
    () =>
      weekDays.map((d) => {
        const dayKey = formatDateKey(d)
        const isPast = d < new Date(today.getFullYear(), today.getMonth(), today.getDate())
        const isOutOfHorizon = toSlotDate(d, OPENING_TIME) > maxBookingDate
        const isToday = dayKey === formatDateKey(today)
        const firstTodaySlot = isToday ? findFirstValidSlotForDay(d, today) : DEFAULT_START_TIME
        const isHeaderDisabled = isPast || isOutOfHorizon || firstTodaySlot === null
        const weekdayLabel = WEEKDAY_NAMES[d.getDay() === 0 ? 6 : d.getDay() - 1]
        return {
          date: d,
          dayKey,
          isToday,
          firstTodaySlot,
          isHeaderDisabled,
          weekdayLabel,
          dayLabel: `${weekdayLabel} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`,
        }
      }),
    [weekDays, today, maxBookingDate],
  )

  // On phone (F31), check the user's explicit phone day tap before selectedDay so tapping another day
  // after picking a time switches the displayed start-time list instead of staying stuck on selectedDay.
  const activePhoneDayKey = useMemo(() => {
    if (phoneDayOverride && dayMeta.some((d) => d.dayKey === phoneDayOverride && !d.isHeaderDisabled)) {
      return phoneDayOverride
    }
    if (selectedDay && dayMeta.some((d) => d.dayKey === selectedDay && !d.isHeaderDisabled)) {
      return selectedDay
    }
    return dayMeta.find((d) => !d.isHeaderDisabled)?.dayKey ?? dayMeta[0]?.dayKey ?? ''
  }, [dayMeta, selectedDay, phoneDayOverride])

  const activePhoneDay = dayMeta.find((d) => d.dayKey === activePhoneDayKey) ?? dayMeta[0]
  const phoneAvailableSteps = useMemo(() => {
    if (!activePhoneDay) return []
    return TIME_STEPS.filter((stepTime) => !isCalendarCellDisabled(activePhoneDay.date, stepTime, today, maxBookingDate))
  }, [activePhoneDay, today, maxBookingDate])

  return (
    <Paper withBorder p="md" radius="md" bg="var(--app-surface)">
      {/* Calendar Controls */}
      <Group justify="space-between" mb="md" wrap="wrap">
        <Group gap="xs">
          <ActionIcon
            variant="default"
            size="lg"
            onClick={() => {
              setPhoneDayOverride(null)
              onPrevWeek()
            }}
            disabled={isPrevWeekDisabled || busy}
            aria-label="Previous week"
          >
            <IconChevronLeft size={18} />
          </ActionIcon>
          <Button
            variant="default"
            size="xs"
            onClick={() => {
              setPhoneDayOverride(null)
              onToday()
            }}
            disabled={busy}
          >
            Today
          </Button>
          <ActionIcon
            variant="default"
            size="lg"
            onClick={() => {
              setPhoneDayOverride(null)
              onNextWeek()
            }}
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
                      ? `Labs close at ${CLOSING_TIME}. At ${selectedStartTime ?? 'this time'}, max duration is ${maxAvailableMins} min.`
                      : dur.label
                  }
                  disabled={!isDisabled}
                >
                  <span style={{ display: 'inline-block', cursor: isDisabled ? 'not-allowed' : undefined }}>
                    <Button
                      size="xs"
                      variant={isSelected ? 'light' : 'default'}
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

      {isPhone ? (
        /* F31: on phones, replace the wide horizontal grid with a 5-day picker + vertical start-time list. */
        <Stack gap="sm">
          <SimpleGrid cols={5} spacing={6}>
            {dayMeta.map((d) => {
              const isViewed = d.dayKey === activePhoneDayKey
              return (
                <Button
                  key={d.dayKey}
                  size="xs"
                  variant={isViewed ? 'light' : 'default'}
                  color={isViewed ? 'campus' : undefined}
                  disabled={d.isHeaderDisabled || busy}
                  aria-pressed={isViewed}
                  aria-label={`Select ${d.dayLabel}`}
                  onClick={() => setPhoneDayOverride(d.dayKey)}
                  styles={{ root: { height: 46, paddingInline: 4 }, label: { flexDirection: 'column', lineHeight: 1.15 } }}
                >
                  <Text component="span" size="xs" fw={700}>
                    {d.weekdayLabel}
                  </Text>
                  <Text component="span" size="xs">
                    {d.date.getDate()} {MONTH_NAMES[d.date.getMonth()]}
                  </Text>
                </Button>
              )
            })}
          </SimpleGrid>

          {phoneAvailableSteps.length === 0 ? (
            <Text size="sm" c="dimmed" py="sm">
              No remaining start times on {activePhoneDay?.dayLabel}. Pick another day above.
            </Text>
          ) : (
            <SimpleGrid cols={2} spacing="xs">
              {phoneAvailableSteps.map((stepTime) => {
                const [h, m] = stepTime.split(':').map(Number)
                const minsLeft = Math.max(SLOT_STEP_MINUTES, CLOSE_MINUTES - (h * 60 + m))
                const slotDur = Math.min(effectiveDuration, minsLeft)
                const endTime = addMinutesToTimeString(stepTime, slotDur)
                const isSelected = activePhoneDay?.dayKey === selectedDay && stepTime === selectedStartTime

                return (
                  <Button
                    key={stepTime}
                    size="sm"
                    variant={isSelected ? 'light' : 'default'}
                    color={isSelected ? 'campus' : undefined}
                    disabled={busy}
                    aria-pressed={isSelected}
                    leftSection={isSelected ? <IconCheck size={14} aria-hidden="true" /> : undefined}
                    onClick={() => {
                      if (activePhoneDay) {
                        setPhoneDayOverride(activePhoneDay.dayKey)
                        onSelectSlot(activePhoneDay.dayKey, stepTime)
                      }
                    }}
                    styles={{ root: { minHeight: 42 } }}
                  >
                    {stepTime} – {endTime}
                  </Button>
                )
              })}
            </SimpleGrid>
          )}
        </Stack>
      ) : (
        <>
          {/* Calendar Grid Container */}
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
              {dayMeta.map((d) => {
                const isSelectedDay = d.dayKey === selectedDay
                return (
                  <UnstyledButton
                    key={d.dayKey}
                    type="button"
                    className="calendar-grid-btn"
                    disabled={d.isHeaderDisabled}
                    aria-pressed={isSelectedDay}
                    aria-label={`Select ${d.dayLabel}`}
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
                        : d.isToday
                          ? 'var(--mantine-color-campus-light)'
                          : 'var(--mantine-color-body)',
                      color: isSelectedDay ? 'var(--mantine-color-white)' : undefined,
                      cursor: d.isHeaderDisabled ? 'not-allowed' : 'pointer',
                      opacity: d.isHeaderDisabled ? 0.5 : 1,
                    }}
                    onClick={() => {
                      if (!d.isHeaderDisabled) {
                        let newTime = selectedStartTime ?? d.firstTodaySlot ?? DEFAULT_START_TIME
                        if (d.isToday) {
                          const currentTotalMins = today.getHours() * 60 + today.getMinutes()
                          const [selH, selM] = newTime.split(':').map(Number)
                          if (selH * 60 + selM <= currentTotalMins) {
                            if (d.firstTodaySlot === null) return
                            newTime = d.firstTodaySlot
                          }
                        }
                        if (toSlotDate(d.date, newTime) > maxBookingDate) {
                          newTime = OPENING_TIME
                        }
                        setFocusedKey(null)
                        setPhoneDayOverride(d.dayKey)
                        onSelectSlot(d.dayKey, newTime)
                      }
                    }}
                  >
                    <Text component="span" display="block" size="xs" fw={700} c={isSelectedDay ? 'white' : 'dimmed'}>
                      {d.weekdayLabel}
                    </Text>{' '}
                    <Text component="span" display="block" size="sm" fw={isSelectedDay || d.isToday ? 700 : 500}>
                      {d.date.getDate()} {MONTH_NAMES[d.date.getMonth()]}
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

                    {dayMeta.map((d) => {
                      const isCellDisabled = isCalendarCellDisabled(d.date, stepTime, today, maxBookingDate)
                      const [stepH, stepM] = stepTime.split(':').map(Number)
                      const stepTotalMins = stepH * 60 + stepM
                      const isSelectedSlot = d.dayKey === selectedDay && stepTime === selectedStartTime
                      const cellKey = `${d.dayKey}-${stepTime}`

                      let isInsideSelectedBlock = false
                      if (selectedStartTime !== null && d.dayKey === selectedDay) {
                        const [selH, selM] = selectedStartTime.split(':').map(Number)
                        const selStartMins = selH * 60 + selM
                        isInsideSelectedBlock =
                          stepTotalMins >= selStartMins && stepTotalMins < selStartMins + effectiveDuration
                      }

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
                          aria-label={`${d.dayLabel} at ${stepTime}${
                            isCellDisabled
                              ? ', not available'
                              : isSelectedSlot
                                ? ', selected start time'
                                : isInsideSelectedBlock
                                  ? ', inside selected window'
                                  : ''
                          }`}
                          data-time={stepTime}
                          data-day={d.dayKey}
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
                            const dayIdx = dayMeta.findIndex((x) => x.dayKey === d.dayKey)
                            const stepIdx = TIME_STEPS.indexOf(stepTime)
                            for (let step = 1; ; step++) {
                              const nextDay = dayMeta[dayIdx + move[0] * step]
                              const nextStep = TIME_STEPS[stepIdx + move[1] * step]
                              if (!nextDay || !nextStep) return
                              const target = gridRef.current?.querySelector<HTMLButtonElement>(
                                `[data-day="${nextDay.dayKey}"][data-time="${nextStep}"]`,
                              )
                              if (target && !target.disabled) {
                                setFocusedKey(`${nextDay.dayKey}-${nextStep}`)
                                target.focus()
                                return
                              }
                            }
                          }}
                          onClick={() => {
                            if (!isCellDisabled) {
                              setFocusedKey(null)
                              setPhoneDayOverride(d.dayKey)
                              onSelectSlot(d.dayKey, stepTime)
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

          {/* F32: swatches match real cell styles (selected fill, transparent bordered open cell, dashed muted unavailable). */}
          <Group justify="space-between" mt="sm" wrap="wrap" gap="xs">
            <Group gap={6} wrap="nowrap">
              <IconBulb size={14} color="var(--mantine-color-dimmed)" aria-hidden="true" />
              <Text size="xs" c="dimmed">
                Click any {SLOT_STEP_MINUTES}-min cell on the grid to pick your start time.
              </Text>
            </Group>
            <Group gap="sm" wrap="wrap">
              <Group gap={6}>
                <Box w={14} h={14} style={{ background: 'var(--mantine-color-campus-filled)', borderRadius: 2 }} />
                <Text size="xs" c="dimmed">
                  Selected window
                </Text>
              </Group>
              <Group gap={6}>
                <Box
                  w={14}
                  h={14}
                  style={{
                    background: 'transparent',
                    border: '1px solid var(--mantine-color-default-border)',
                    borderRadius: 2,
                  }}
                />
                <Text size="xs" c="dimmed">
                  Open start time
                </Text>
              </Group>
              <Group gap={6}>
                <Box
                  w={14}
                  h={14}
                  style={{
                    background: 'var(--mantine-color-body)',
                    border: '1px dashed var(--mantine-color-default-border)',
                    opacity: 0.35,
                    borderRadius: 2,
                  }}
                />
                <Text size="xs" c="dimmed">
                  Not available (past / limit)
                </Text>
              </Group>
            </Group>
          </Group>
        </>
      )}
    </Paper>
  )
}
