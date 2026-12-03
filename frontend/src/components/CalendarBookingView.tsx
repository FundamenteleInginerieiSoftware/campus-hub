import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Grid,
  Group,
  Paper,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import {
  IconArrowLeft,
  IconBulb,
  IconCalendar,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconLock,
  IconX,
} from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../api/client.ts'
import './CalendarBookingView.css'
import {
  checkAvailability,
  confirmHold,
  createReservation,
  fetchAssetSummary,
  fetchNextFreeSlots,
  joinWaitlist,
  nowInBucharest,
  parseCampusLocalDateTime,
  type AssetSummary,
  type AvailabilityResponse,
  type FreeSlotOption,
  type Reservation,
} from '../api/reservations.ts'
import ErrorAlert from './ErrorAlert.tsx'
import {
  BOOKING_DURATIONS,
  CLOSE_MINUTES,
  CLOSING_TIME,
  DEFAULT_DURATION_MINUTES,
  DEFAULT_START_TIME,
  LAST_START_MINUTES,
  MAX_ACTIVE_RESERVATIONS,
  MAX_ADVANCE_DAYS,
  OPEN_HOUR,
  OPENING_TIME,
  SLOT_STEP_MINUTES,
  TIME_STEPS,
} from './reservation/bookingRules.ts'
import { formatSlotDate, formatSlotTime, MONTH_NAMES } from './reservation/reservationFormatters.ts'
import HoldCountdown from './reservation/HoldCountdown.tsx'
import { useSlotHold } from './reservation/useSlotHold.ts'

type Props = {
  asset: AssetSummary
  onBack?: () => void
  onSuccess?: (reservation: Reservation) => void
  initialDay?: string
  initialStartTime?: string
  initialDurationMinutes?: number
  showEquipmentHeader?: boolean
}

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

function getMonday(d: Date): Date {
  const date = new Date(d)
  const day = date.getDay()
  const diff = date.getDate() - day + (day === 0 ? -6 : 1) // adjust when day is sunday
  date.setDate(diff)
  date.setHours(0, 0, 0, 0)
  return date
}

function formatDateKey(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toSlotDate(day: Date, timeStr: string): Date {
  const [h, m] = timeStr.split(':').map(Number)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0)
}

function addMinutesToTimeString(timeStr: string, minutes: number): string {
  const [h, m] = timeStr.split(':').map(Number)
  const total = h * 60 + m + minutes
  const newH = Math.floor(total / 60)
  const newM = total % 60
  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`
}

function findFirstValidSlotForDay(targetDay: Date, today: Date): string | null {
  const isToday = formatDateKey(targetDay) === formatDateKey(today)
  if (!isToday) {
    return DEFAULT_START_TIME
  }
  const currentTotalMins = today.getHours() * 60 + today.getMinutes()
  for (const step of TIME_STEPS) {
    const [h, m] = step.split(':').map(Number)
    const slotMins = h * 60 + m
    if (slotMins > currentTotalMins && slotMins <= LAST_START_MINUTES) {
      return step
    }
  }
  // Bug fixed (#362 §3): after 19:30 Bucharest no future slot remains today; return null
  // instead of falling back to 09:00 in the past.
  return null
}

function getInitialSchedule(today: Date): { day: string; time: string; monday: Date } {
  const dayOfWeek = today.getDay()
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
  const currentTotalMins = today.getHours() * 60 + today.getMinutes()
  const isTooLateToday = currentTotalMins >= LAST_START_MINUTES

  if (isWeekend) {
    const nextMon = getMonday(today)
    nextMon.setDate(nextMon.getDate() + 7)
    return {
      day: formatDateKey(nextMon),
      time: DEFAULT_START_TIME,
      monday: nextMon,
    }
  }

  if (isTooLateToday) {
    if (dayOfWeek === 5) {
      const nextMon = getMonday(today)
      nextMon.setDate(nextMon.getDate() + 7)
      return {
        day: formatDateKey(nextMon),
        time: DEFAULT_START_TIME,
        monday: nextMon,
      }
    }
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)
    return {
      day: formatDateKey(tomorrow),
      time: DEFAULT_START_TIME,
      monday: getMonday(today),
    }
  }

  return {
    day: formatDateKey(today),
    time: findFirstValidSlotForDay(today, today) ?? DEFAULT_START_TIME,
    monday: getMonday(today),
  }
}

/**
 * Google Calendar-style weekly equipment scheduling and booking component.
 * Calin's booking view ready to be embedded into Liviu's catalog equipment pages.
 */
function isCalendarCellDisabled(d: Date, stepTime: string, today: Date, maxBookingDate: Date): boolean {
  const dayKey = formatDateKey(d)
  const isPastDay = d < new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const isToday = dayKey === formatDateKey(today)
  const [stepH, stepM] = stepTime.split(':').map(Number)
  const currentTotalMins = today.getHours() * 60 + today.getMinutes()
  const stepTotalMins = stepH * 60 + stepM
  const isPastTimeToday = isToday && stepTotalMins <= currentTotalMins
  const isPastSlot = isPastDay || isPastTimeToday
  const isOutOfHorizon = toSlotDate(d, stepTime) > maxBookingDate
  return isPastSlot || isOutOfHorizon
}

export default function CalendarBookingView({
  asset: initialAsset,
  onBack,
  onSuccess,
  initialDay,
  initialStartTime,
  initialDurationMinutes,
  showEquipmentHeader,
}: Props) {
  const navigate = useNavigate()
  const prefersReducedMotion = useReducedMotion()
  const showBanner = showEquipmentHeader ?? Boolean(onBack)
  // Allows in-place switching to a free same-model substitute unit while keeping the selected slot
  const [switchedAsset, setSwitchedAsset] = useState<{
    baseAssetId: number
    selected: AssetSummary
  } | null>(null)
  const asset =
    switchedAsset && switchedAsset.baseAssetId === initialAsset.id
      ? switchedAsset.selected
      : initialAsset
  const [substituteState, setSubstituteState] = useState<{
    key: string
    items: AssetSummary[]
  }>({ key: '', items: [] })
  const [nextSlotsState, setNextSlotsState] = useState<{
    key: string
    items: FreeSlotOption[]
  }>({ key: '', items: [] })
  const [today, setToday] = useState(() => nowInBucharest())
  const initialSchedule = useMemo(() => getInitialSchedule(today), [today])
  const maxBookingDate = useMemo(
    () =>
      new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + MAX_ADVANCE_DAYS,
        today.getHours(),
        today.getMinutes(),
        today.getSeconds(),
      ),
    [today],
  )

  // Current view's Monday (supports prefilled slots such as "Book again", #407)
  const [currentMonday, setCurrentMonday] = useState(() =>
    initialDay ? getMonday(parseCampusLocalDateTime(initialDay)) : initialSchedule.monday,
  )

  // Selected slot state
  const [selectedDay, setSelectedDay] = useState<string>(() => initialDay ?? initialSchedule.day)
  const [selectedStartTime, setSelectedStartTime] = useState<string>(
    () => initialStartTime ?? initialSchedule.time,
  )
  const [durationMinutes, setDurationMinutes] = useState<number>(
    () => initialDurationMinutes ?? DEFAULT_DURATION_MINUTES,
  )

  const [availability, setAvailability] = useState<{
    checking: boolean
    data: AvailabilityResponse | null
    error: unknown
  }>({ checking: true, data: null, error: null })
  const [availabilityTick, setAvailabilityTick] = useState(0)

  const [bookingLoading, setBookingLoading] = useState(false)
  const [bookingError, setBookingError] = useState<unknown>(null)
  const [waitlistLoading, setWaitlistLoading] = useState(false)
  const [waitlistError, setWaitlistError] = useState<unknown>(null)
  const [waitlistJoined, setWaitlistJoined] = useState<{ key: string; entryId: number } | null>(null)
  const [holdExpiredNotice, setHoldExpiredNotice] = useState(false)
  const gridRef = useRef<HTMLDivElement>(null)

  // Compute the 5 weekdays for the active week view.
  const weekDays = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => {
      const d = new Date(currentMonday)
      d.setDate(d.getDate() + i)
      return d
    })
  }, [currentMonday])

  // Roving tab index (WAI-ARIA grid pattern): keep the entire 120-cell grid as 1 Tab stop;
  // arrow keys move focus between cells. Fallback to the first enabled cell if another week is shown.
  const rovingTabTargetKey = useMemo(() => {
    let firstEnabledKey: string | null = null
    for (const stepTime of TIME_STEPS) {
      for (const d of weekDays) {
        const dayKey = formatDateKey(d)
        if (!isCalendarCellDisabled(d, stepTime, today, maxBookingDate)) {
          const key = `${dayKey}-${stepTime}`
          if (firstEnabledKey === null) {
            firstEnabledKey = key
          }
          if (dayKey === selectedDay && stepTime === selectedStartTime) {
            return key
          }
        }
      }
    }
    return firstEnabledKey
  }, [weekDays, today, maxBookingDate, selectedDay, selectedStartTime])

  // Calculation for closing time (20:00) constraint.
  const maxAvailableMins = useMemo(() => {
    const [h, m] = selectedStartTime.split(':').map(Number)
    const startMins = h * 60 + m
    return Math.max(0, CLOSE_MINUTES - startMins)
  }, [selectedStartTime])

  // If start is e.g. 19:30, automatically cap duration at 30 min (and grey out longer options).
  const effectiveDuration = useMemo(() => {
    if (durationMinutes <= maxAvailableMins) {
      return durationMinutes
    }
    const allowed = BOOKING_DURATIONS.map((d) => d.value).filter((val) => val <= maxAvailableMins)
    return allowed[allowed.length - 1] ?? SLOT_STEP_MINUTES
  }, [durationMinutes, maxAvailableMins])

  const startIso = useMemo(() => `${selectedDay}T${selectedStartTime}:00`, [selectedDay, selectedStartTime])
  const endIso = useMemo(() => {
    const endTimeStr = addMinutesToTimeString(selectedStartTime, effectiveDuration)
    return `${selectedDay}T${endTimeStr}:00`
  }, [selectedDay, selectedStartTime, effectiveDuration])

  const {
    activeHold,
    holdDeadline,
    holdLoading,
    holdError,
    handleAcquireHold,
    handleReleaseHold,
    discardActiveHold,
    clearActiveHold,
  } = useSlotHold({ assetId: asset.id, startIso, endIso })

  const handleHoldExpire = useCallback(() => {
    clearActiveHold()
    setHoldExpiredNotice(true)
  }, [clearActiveHold])

  // Check availability when slot changes
  useEffect(() => {
    let cancelled = false

    checkAvailability({
      assetId: asset.id,
      startTime: startIso,
      endTime: endIso,
    })
      .then((res) => {
        if (!cancelled) {
          setAvailability({ checking: false, data: res, error: null })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAvailability({ checking: false, data: null, error: err })
        }
      })

    return () => {
      cancelled = true
    }
  }, [asset.id, startIso, endIso, availabilityTick])

  function selectSlot(day: string, time: string) {
    if (holdLoading || bookingLoading || waitlistLoading) return
    discardActiveHold()
    setHoldExpiredNotice(false)
    setSelectedDay(day)
    setSelectedStartTime(time)
    setBookingError(null)
    setWaitlistError(null)
    setAvailability((prev) => ({ ...prev, checking: true, error: null }))
    setAvailabilityTick((t) => t + 1)
  }

  function handleDurationChange(val: number) {
    if (holdLoading || bookingLoading || waitlistLoading || val === durationMinutes) return
    discardActiveHold()
    setHoldExpiredNotice(false)
    setDurationMinutes(val)
    setBookingError(null)
    setWaitlistError(null)
    setAvailability((prev) => ({ ...prev, checking: true, error: null }))
    // Increment availabilityTick so changing duration when endIso stays capped at 20:00 still finishes re-checking.
    setAvailabilityTick((t) => t + 1)
  }

  const isPrevWeekDisabled = currentMonday.getTime() <= initialSchedule.monday.getTime()
  const isNextWeekDisabled =
    new Date(
      currentMonday.getFullYear(),
      currentMonday.getMonth(),
      currentMonday.getDate() + 7,
      OPEN_HOUR,
      0,
      0,
    ) > maxBookingDate

  function handlePrevWeek() {
    if (holdLoading || bookingLoading || waitlistLoading) return
    if (isPrevWeekDisabled) return
    const prevMon = new Date(currentMonday)
    prevMon.setDate(prevMon.getDate() - 7)
    setCurrentMonday(prevMon)

    // Shift selectedDay back by 7 days in local time so it stays in the displayed week
    const currSel = parseCampusLocalDateTime(selectedDay)
    const prevSel = new Date(currSel)
    prevSel.setDate(currSel.getDate() - 7)

    const firstValidDay = parseCampusLocalDateTime(initialSchedule.day)
    const targetDay = prevSel >= firstValidDay ? prevSel : firstValidDay
    let targetKey = formatDateKey(targetDay)
    let targetTime = selectedStartTime
    if (targetKey === formatDateKey(today)) {
      const currentTotalMins = today.getHours() * 60 + today.getMinutes()
      const [selH, selM] = selectedStartTime.split(':').map(Number)
      if (selH * 60 + selM <= currentTotalMins) {
        const firstTodaySlot = findFirstValidSlotForDay(today, today)
        if (firstTodaySlot !== null) {
          targetTime = firstTodaySlot
        } else {
          targetKey = initialSchedule.day
          targetTime = initialSchedule.time
        }
      }
    }
    selectSlot(targetKey, targetTime)
  }

  function handleNextWeek() {
    if (holdLoading || bookingLoading || waitlistLoading) return
    if (isNextWeekDisabled) return
    const nextMon = new Date(currentMonday)
    nextMon.setDate(nextMon.getDate() + 7)
    setCurrentMonday(nextMon)

    // Shift selectedDay forward by 7 days in local time and clamp against the 14-day horizon
    const currSel = parseCampusLocalDateTime(selectedDay)
    const nextSel = new Date(currSel)
    nextSel.setDate(currSel.getDate() + 7)

    const targetDay = toSlotDate(nextSel, OPENING_TIME) <= maxBookingDate ? nextSel : nextMon
    const targetTime =
      toSlotDate(targetDay, selectedStartTime) <= maxBookingDate ? selectedStartTime : OPENING_TIME
    selectSlot(formatDateKey(targetDay), targetTime)
  }

  // Recompute from a fresh Bucharest 'now' so weekends and late evenings jump to the next valid weekday slot.
  function handleToday() {
    if (holdLoading || bookingLoading || waitlistLoading) return
    const freshToday = nowInBucharest()
    const schedule = getInitialSchedule(freshToday)
    setToday(freshToday)
    setCurrentMonday(schedule.monday)
    selectSlot(schedule.day, schedule.time)
  }

  async function handleConfirmBooking() {
    setBookingLoading(true)
    setBookingError(null)
    try {
      let res: Reservation
      if (activeHold) {
        res = await confirmHold(activeHold.id)
      } else {
        res = await createReservation({
          assetId: asset.id,
          startTime: startIso,
          endTime: endIso,
        })
      }
      clearActiveHold()
      if (onSuccess) {
        onSuccess(res)
      } else {
        // Default redirect preserves SPA navigation state and passes bookedId for confirmation banner
        navigate('/reservations', { state: { bookedId: res.id } })
      }
    } catch (err) {
      setBookingError(err)
    } finally {
      setBookingLoading(false)
    }
  }

  const isSlotAvailable = availability.data?.available === true
  const currentSlotKey = `${asset.id}:${startIso}:${endIso}`
  const hasJoinedWaitlistForSlot = waitlistJoined?.key === currentSlotKey
  const conflictErrorCode =
    bookingError instanceof ApiError
      ? bookingError.code
      : holdError instanceof ApiError
        ? holdError.code
        : null
  const hasSlotConflict =
    (!availability.checking &&
      !isSlotAvailable &&
      availability.data?.conflictReason === 'RESERVATION_CONFLICT') ||
    conflictErrorCode === 'RESERVATION_CONFLICT' ||
    conflictErrorCode === 'SLOT_HELD'
  const showWaitlistPanel = hasSlotConflict

  async function handleJoinWaitlist() {
    setWaitlistLoading(true)
    setWaitlistError(null)
    try {
      const entry = await joinWaitlist({
        assetId: asset.id,
        startTime: startIso,
        endTime: endIso,
      })
      setWaitlistJoined({ key: currentSlotKey, entryId: entry.id })
    } catch (err) {
      setWaitlistError(err)
    } finally {
      setWaitlistLoading(false)
    }
  }

  const substituteKey =
    !availability.checking && availability.data && !availability.data.available
      ? `${asset.id}:${startIso}:${endIso}:${availability.data.availableAssetIds.slice(0, 3).join(',')}`
      : ''

  useEffect(() => {
    if (!substituteKey || !availability.data) {
      return
    }
    const subIds = availability.data.availableAssetIds.slice(0, 3)
    if (subIds.length === 0) {
      return
    }

    let cancelled = false
    Promise.all(subIds.map((id) => fetchAssetSummary(id).catch(() => null))).then((items) => {
      if (!cancelled) {
        setSubstituteState({
          key: substituteKey,
          items: items.filter((item): item is AssetSummary => item !== null),
        })
      }
    })

    return () => {
      cancelled = true
    }
  }, [substituteKey, availability.data])

  const substituteAssets =
    substituteKey && substituteState.key === substituteKey ? substituteState.items : []
  const totalAvailableSubstitutes = Math.max(
    availability.data?.availableAssetIds.length ?? 0,
    substituteAssets.length,
  )

  const nextSlotsKey = hasSlotConflict ? `${asset.id}:${startIso}:${effectiveDuration}:${availabilityTick}` : ''

  useEffect(() => {
    if (!nextSlotsKey) return
    let cancelled = false
    fetchNextFreeSlots(asset.id, startIso, effectiveDuration, 4)
      .then((res) => {
        if (!cancelled) {
          setNextSlotsState({ key: nextSlotsKey, items: res.bookable ? res.slots : [] })
        }
      })
      .catch(() => {
        // Non-blocking recommendation helper; clear any stale items for this key on failure.
        if (!cancelled) {
          setNextSlotsState({ key: nextSlotsKey, items: [] })
        }
      })
    return () => {
      cancelled = true
    }
  }, [nextSlotsKey, asset.id, startIso, effectiveDuration])

  const nextFreeSlots = nextSlotsKey && nextSlotsState.key === nextSlotsKey ? nextSlotsState.items : []

  function handleSelectRecommendedSlot(slot: FreeSlotOption) {
    if (holdLoading || bookingLoading || waitlistLoading) return
    const parsedStart = parseCampusLocalDateTime(slot.startTime)
    const parsedEnd = parseCampusLocalDateTime(slot.endTime)
    const hhmm = `${String(parsedStart.getHours()).padStart(2, '0')}:${String(parsedStart.getMinutes()).padStart(2, '0')}`
    const slotDuration = Math.round((parsedEnd.getTime() - parsedStart.getTime()) / 60000)
    setCurrentMonday(getMonday(parsedStart))
    setDurationMinutes(slotDuration)
    selectSlot(formatDateKey(parsedStart), hhmm)
  }

  function handleSwitchToSubstitute(sub: AssetSummary) {
    if (holdLoading || bookingLoading || waitlistLoading) return
    discardActiveHold()
    setBookingError(null)
    setWaitlistError(null)
    setAvailability((prev) => ({ ...prev, checking: true, error: null }))
    setSwitchedAsset(sub.id === initialAsset.id ? null : { baseAssetId: initialAsset.id, selected: sub })
  }

  return (
    <Stack gap="lg">
      {/* Top Header with Back Button (if provided) */}
      {showBanner && (
        <>
          <Group justify="space-between" align="center">
            {onBack ? (
              <Button
                variant="subtle"
                leftSection={<IconArrowLeft size={16} />}
                onClick={onBack}
              >
                Back to equipment
              </Button>
            ) : (
              <Box />
            )}

            <Badge
              size="lg"
              color={asset.status === 'AVAILABLE' ? 'green' : 'orange'}
            >
              {asset.status === 'AVAILABLE' ? 'Available for booking' : asset.status}
            </Badge>
          </Group>

          {/* Equipment info banner (hidden when embedded in AssetDetailsPage, which already shows it) */}
          <Paper withBorder p="md" radius="md" bg="var(--app-surface)">
            <Group justify="space-between" align="center">
              <div>
                <Text size="xl" fw={700}>
                  {asset.name}
                </Text>
                <Text size="sm" c="dimmed">
                  Model: <b>{asset.model}</b> · Serial: <span style={{ fontFamily: 'monospace' }}>{asset.serialNumber}</span>
                </Text>
              </div>
            </Group>
          </Paper>
        </>
      )}

      {asset.status !== 'AVAILABLE' && (
        <Alert color="orange" title="Equipment Unavailable">
          This equipment is currently {asset.status === 'UNDER_MAINTENANCE' ? 'under maintenance' : 'retired'} and cannot accept new reservations.
        </Alert>
      )}

      {/* Booking Layout: Google Calendar-style Schedule + Confirmation Panel */}
      <Grid gap="lg">
        {/* Left Column: Google Calendar Interactive Week View */}
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Paper withBorder p="md" radius="md" bg="var(--app-surface)">
            {/* Calendar Controls */}
            <Group justify="space-between" mb="md" wrap="wrap">
              <Group gap="xs">
                <ActionIcon
                  variant="default"
                  size="lg"
                  onClick={handlePrevWeek}
                  disabled={isPrevWeekDisabled || holdLoading || bookingLoading || waitlistLoading}
                  aria-label="Previous week"
                >
                  <IconChevronLeft size={18} />
                </ActionIcon>
                <Button
                  variant="default"
                  size="xs"
                  onClick={handleToday}
                  disabled={holdLoading || bookingLoading || waitlistLoading}
                >
                  Today
                </Button>
                <ActionIcon
                  variant="default"
                  size="lg"
                  onClick={handleNextWeek}
                  disabled={isNextWeekDisabled || holdLoading || bookingLoading || waitlistLoading}
                  aria-label="Next week"
                >
                  <IconChevronRight size={18} />
                </ActionIcon>

                <Text fw={600} size="md" ml="xs">
                  {MONTH_NAMES[weekDays[0].getMonth()]} {weekDays[0].getDate()} –{' '}
                  {weekDays[4].getMonth() !== weekDays[0].getMonth()
                    ? `${MONTH_NAMES[weekDays[4].getMonth()]} `
                    : ''}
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
                    const isDisabled = dur.value > maxAvailableMins || holdLoading || bookingLoading || waitlistLoading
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
                            onClick={() => handleDurationChange(dur.value)}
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
                          selectSlot(dayKey, newTime)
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
                      {/* Time Label on left axis */}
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

                      {/* 5 Day Cells for this time step */}
                      {weekDays.map((d) => {
                        const dayKey = formatDateKey(d)
                        const isCellDisabled = isCalendarCellDisabled(d, stepTime, today, maxBookingDate)
                        const [stepH, stepM] = stepTime.split(':').map(Number)
                        const stepTotalMins = stepH * 60 + stepM
                        const isSelectedSlot = dayKey === selectedDay && stepTime === selectedStartTime
                        const weekdayLabel = WEEKDAY_NAMES[d.getDay() === 0 ? 6 : d.getDay() - 1]
                        const cellKey = `${dayKey}-${stepTime}`

                        // Check if this cell is inside the selected time block:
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
                              isInsideSelectedBlock
                                ? 'calendar-grid-btn calendar-grid-btn--selected'
                                : 'calendar-grid-btn'
                            }
                            disabled={isCellDisabled}
                            tabIndex={rovingTabTargetKey === cellKey ? 0 : -1}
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
                                const target = gridRef.current?.querySelector<HTMLButtonElement>(
                                  `[data-day="${formatDateKey(nextDay)}"][data-time="${nextStep}"]`,
                                )
                                if (target && !target.disabled) {
                                  target.focus()
                                  return
                                }
                              }
                            }}
                            onClick={() => {
                              if (!isCellDisabled) {
                                selectSlot(dayKey, stepTime)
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
        </Grid.Col>

        {/* Right Column: Booking Confirmation & Rule Checks */}
        <Grid.Col span={{ base: 12, md: 4 }}>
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
                      disabled={holdLoading || bookingLoading || waitlistLoading}
                      onClick={() => handleSwitchToSubstitute(initialAsset)}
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
                  <Text fw={600}>{formatSlotDate(selectedDay)}</Text>
                </Group>
              </div>

              <div>
                <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                  Time Slot
                </Text>
                <Group gap="xs" mt={2}>
                  <IconClock size={16} />
                  <Text fw={600}>
                    {selectedStartTime} – {addMinutesToTimeString(selectedStartTime, effectiveDuration)} ({effectiveDuration} min)
                  </Text>
                </Group>
              </div>

              {/* Live Availability Status — keep title on theme text color so light-green/red alerts pass 4.5:1 contrast. */}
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
                  <Text size="xs">
                    This equipment is free and ready to be booked for the chosen interval.
                  </Text>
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

              {!availability.checking && !isSlotAvailable && substituteAssets.length > 0 && (
                <Paper withBorder p="xs" radius="sm" bg="var(--mantine-color-teal-light)">
                  <Stack gap={6}>
                    <Group justify="space-between" gap="xs">
                      <Text size="xs" fw={700} c="teal">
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
                          disabled={holdLoading || bookingLoading || waitlistLoading}
                          onClick={() => handleSwitchToSubstitute(sub)}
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

              {!availability.checking && hasSlotConflict && nextFreeSlots.length > 0 && (
                <Paper withBorder p="xs" radius="sm" bg="var(--mantine-color-blue-light)">
                  <Stack gap={6}>
                    <Text size="xs" fw={700} c="blue">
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
                        disabled={holdLoading || bookingLoading || waitlistLoading}
                        onClick={() => handleSelectRecommendedSlot(slot)}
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
                            Added to FIFO waitlist (#{waitlistJoined?.entryId}). You will be promoted automatically if
                            the slot opens up.
                          </Text>
                          <Button size="xs" variant="subtle" onClick={() => navigate('/reservations')}>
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
                        onClick={() => void handleJoinWaitlist()}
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
                  onExpire={handleHoldExpire}
                  onConfirm={handleConfirmBooking}
                  onRelease={handleReleaseHold}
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
                    onClick={() => {
                      setBookingError(null)
                      setHoldExpiredNotice(false)
                      void handleAcquireHold()
                    }}
                    loading={holdLoading}
                    disabled={
                      !isSlotAvailable || availability.checking || asset.status !== 'AVAILABLE' || bookingLoading || waitlistLoading
                    }
                  >
                    Lock slot (1-min hold)
                  </Button>
                  <Button
                    size="md"
                    color="campus"
                    fullWidth
                    onClick={handleConfirmBooking}
                    loading={bookingLoading}
                    disabled={
                      !isSlotAvailable || availability.checking || asset.status !== 'AVAILABLE' || holdLoading || waitlistLoading
                    }
                  >
                    Confirm booking
                  </Button>
                </Stack>
              )}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
    </Stack>
  )
}
