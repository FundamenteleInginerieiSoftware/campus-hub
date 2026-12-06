import { Alert, Badge, Box, Button, Grid, Group, Paper, Stack, Text } from '@mantine/core'
import { useMediaQuery, useReducedMotion } from '@mantine/hooks'
import { IconArrowLeft } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../api/client.ts'
import { errorMessage } from '../api/errorMessages.ts'
import { statusBadgeColor } from '../pages/catalog/assetStatus.ts'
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
import {
  BOOKING_DURATIONS,
  CLOSE_MINUTES,
  DEFAULT_DURATION_MINUTES,
  MAX_ADVANCE_DAYS,
  MAX_DURATION_MINUTES,
  OPENING_TIME,
  OPEN_HOUR,
  SLOT_STEP_MINUTES,
  TIME_STEPS,
} from './reservation/bookingRules.ts'
import BookingConfirmationPanel from './reservation/BookingConfirmationPanel.tsx'
import CalendarWeekGrid from './reservation/CalendarWeekGrid.tsx'
import {
  addMinutesToTimeString,
  findFirstValidSlotForDay,
  formatDateKey,
  getInitialSchedule,
  getMonday,
  isCalendarCellDisabled,
  toSlotDate,
} from './reservation/calendarScheduleUtils.ts'
import { formatSlotDate } from './reservation/reservationFormatters.ts'
import { confirmSlotWithHoldRecovery, useSlotHold } from './reservation/useSlotHold.ts'

type Props = {
  asset: AssetSummary
  onBack?: () => void
  onSuccess?: (reservation: Reservation) => void
  initialDay?: string
  initialStartTime?: string
  initialDurationMinutes?: number
  showEquipmentHeader?: boolean
}

/**
 * Weekly equipment scheduling and booking view, composed from the interactive week grid
 * and confirmation/availability panel.
 */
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
  const isPhone = useMediaQuery('(max-width: 48em)')
  const prefersReducedMotion = Boolean(useReducedMotion())
  const showBanner = showEquipmentHeader ?? Boolean(onBack)

  // Allows in-place switching to a free same-model substitute unit while keeping the selected slot.
  const [switchedAsset, setSwitchedAsset] = useState<{
    baseAssetId: number
    selected: AssetSummary
  } | null>(null)
  const asset =
    switchedAsset && switchedAsset.baseAssetId === initialAsset.id ? switchedAsset.selected : initialAsset

  const [substituteState, setSubstituteState] = useState<{ key: string; items: AssetSummary[] }>({
    key: '',
    items: [],
  })
  const [nextSlotsState, setNextSlotsState] = useState<{ key: string; items: FreeSlotOption[] }>({
    key: '',
    items: [],
  })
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

  const [currentMonday, setCurrentMonday] = useState(() =>
    initialDay ? getMonday(parseCampusLocalDateTime(initialDay)) : initialSchedule.monday,
  )
  // F11: start with no slot preselected unless the caller passed an explicit slot (Book again / Free in slot).
  const [selectedDay, setSelectedDay] = useState<string | null>(() => initialDay ?? null)
  const [selectedStartTime, setSelectedStartTime] = useState<string | null>(() => initialStartTime ?? null)
  const [durationMinutes, setDurationMinutes] = useState<number>(
    () => initialDurationMinutes ?? DEFAULT_DURATION_MINUTES,
  )

  const hasSelectedSlot = selectedDay !== null && selectedStartTime !== null
  const [availability, setAvailability] = useState<{
    checking: boolean
    data: AvailabilityResponse | null
    error: unknown
  }>(() => ({ checking: Boolean(initialDay && initialStartTime), data: null, error: null }))
  const [availabilityTick, setAvailabilityTick] = useState(0)

  const [bookingLoading, setBookingLoading] = useState(false)
  const [bookingError, setBookingError] = useState<unknown>(null)
  const [waitlistLoading, setWaitlistLoading] = useState(false)
  const [waitlistError, setWaitlistError] = useState<unknown>(null)
  const [waitlistJoined, setWaitlistJoined] = useState<{ key: string; entryId: number } | null>(null)
  const [holdExpiredNotice, setHoldExpiredNotice] = useState(false)

  const weekDays = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => {
      const d = new Date(currentMonday)
      d.setDate(d.getDate() + i)
      return d
    })
  }, [currentMonday])

  // Keep the 120-cell grid as 1 Tab stop; fallback to first enabled cell when another week is shown.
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

  const maxAvailableMins = useMemo(() => {
    if (!selectedStartTime) return MAX_DURATION_MINUTES
    const [h, m] = selectedStartTime.split(':').map(Number)
    return Math.max(0, CLOSE_MINUTES - (h * 60 + m))
  }, [selectedStartTime])

  const effectiveDuration = useMemo(() => {
    if (durationMinutes <= maxAvailableMins) {
      return durationMinutes
    }
    const allowed = BOOKING_DURATIONS.map((d) => d.value).filter((val) => val <= maxAvailableMins)
    return allowed[allowed.length - 1] ?? SLOT_STEP_MINUTES
  }, [durationMinutes, maxAvailableMins])

  const startIso = useMemo(
    () => (selectedDay && selectedStartTime ? `${selectedDay}T${selectedStartTime}:00` : ''),
    [selectedDay, selectedStartTime],
  )
  const endIso = useMemo(() => {
    if (!selectedDay || !selectedStartTime) return ''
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
    clearHoldError,
  } = useSlotHold({ assetId: asset.id, startIso, endIso })

  const handleHoldExpire = useCallback(() => {
    clearActiveHold()
    setHoldExpiredNotice(true)
  }, [clearActiveHold])

  useEffect(() => {
    if (!startIso || !endIso) return
    let cancelled = false
    checkAvailability({ assetId: asset.id, startTime: startIso, endTime: endIso })
      .then((res) => {
        if (!cancelled) setAvailability({ checking: false, data: res, error: null })
      })
      .catch((err) => {
        if (!cancelled) setAvailability({ checking: false, data: null, error: err })
      })
    return () => {
      cancelled = true
    }
  }, [asset.id, startIso, endIso, availabilityTick])

  const effectiveAvailability = hasSelectedSlot
    ? availability
    : { checking: false, data: null, error: null }

  const anyBusy = holdLoading || bookingLoading || waitlistLoading

  function selectSlot(day: string, time: string) {
    if (anyBusy) return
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
    if (anyBusy || val === durationMinutes) return
    discardActiveHold()
    setHoldExpiredNotice(false)
    setDurationMinutes(val)
    setBookingError(null)
    setWaitlistError(null)
    if (hasSelectedSlot) {
      setAvailability((prev) => ({ ...prev, checking: true, error: null }))
      setAvailabilityTick((t) => t + 1)
    }
  }

  const isPrevWeekDisabled = currentMonday.getTime() <= initialSchedule.monday.getTime()
  const isNextWeekDisabled =
    new Date(currentMonday.getFullYear(), currentMonday.getMonth(), currentMonday.getDate() + 7, OPEN_HOUR, 0, 0) >
    maxBookingDate

  function handlePrevWeek() {
    if (anyBusy || isPrevWeekDisabled) return
    const prevMon = new Date(currentMonday)
    prevMon.setDate(prevMon.getDate() - 7)
    setCurrentMonday(prevMon)
    if (!selectedDay || !selectedStartTime) return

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
    if (anyBusy || isNextWeekDisabled) return
    const nextMon = new Date(currentMonday)
    nextMon.setDate(nextMon.getDate() + 7)
    setCurrentMonday(nextMon)
    if (!selectedDay || !selectedStartTime) return

    const currSel = parseCampusLocalDateTime(selectedDay)
    const nextSel = new Date(currSel)
    nextSel.setDate(currSel.getDate() + 7)

    const targetDay = toSlotDate(nextSel, OPENING_TIME) <= maxBookingDate ? nextSel : nextMon
    const targetTime = toSlotDate(targetDay, selectedStartTime) <= maxBookingDate ? selectedStartTime : OPENING_TIME
    selectSlot(formatDateKey(targetDay), targetTime)
  }

  function handleToday() {
    if (anyBusy) return
    const freshToday = nowInBucharest()
    const schedule = getInitialSchedule(freshToday)
    setToday(freshToday)
    setCurrentMonday(schedule.monday)
    if (hasSelectedSlot) {
      selectSlot(schedule.day, schedule.time)
    }
  }

  async function handleReleaseHoldWithRefresh() {
    const cleared = await handleReleaseHold()
    if (cleared && hasSelectedSlot) {
      setAvailability((prev) => ({ ...prev, checking: true, error: null }))
      setAvailabilityTick((t) => t + 1)
    }
  }

  async function handleConfirmBooking() {
    if (!startIso || !endIso) return
    setBookingLoading(true)
    setBookingError(null)
    clearHoldError()
    try {
      const res = await confirmSlotWithHoldRecovery({
        action: () =>
          activeHold
            ? confirmHold(activeHold.id)
            : createReservation({ assetId: asset.id, startTime: startIso, endTime: endIso }),
        hasActiveHold: Boolean(activeHold),
        onClearActiveHold: clearActiveHold,
        onStaleHold: (expired) => {
          setHoldExpiredNotice(expired)
          setAvailability((prev) => ({ ...prev, checking: true, error: null }))
          setAvailabilityTick((t) => t + 1)
        },
        onError: setBookingError,
      })
      if (res) {
        if (onSuccess) {
          onSuccess(res)
        } else {
          navigate('/reservations', { state: { bookedId: res.id } })
        }
      }
    } finally {
      setBookingLoading(false)
    }
  }

  const isSlotAvailable = hasSelectedSlot && effectiveAvailability.data?.available === true
  const currentSlotKey = `${asset.id}:${startIso}:${endIso}`
  const hasJoinedWaitlistForSlot = waitlistJoined?.key === currentSlotKey
  const conflictErrorCode =
    bookingError instanceof ApiError ? bookingError.code : holdError instanceof ApiError ? holdError.code : null
  const hasSlotConflict =
    hasSelectedSlot &&
    ((!effectiveAvailability.checking &&
      !isSlotAvailable &&
      effectiveAvailability.data?.conflictReason === 'RESERVATION_CONFLICT') ||
      conflictErrorCode === 'RESERVATION_CONFLICT' ||
      conflictErrorCode === 'SLOT_HELD')

  async function handleJoinWaitlist() {
    setWaitlistLoading(true)
    setWaitlistError(null)
    try {
      const entry = await joinWaitlist({ assetId: asset.id, startTime: startIso, endTime: endIso })
      setWaitlistJoined({ key: currentSlotKey, entryId: entry.id })
    } catch (err) {
      setWaitlistError(err)
    } finally {
      setWaitlistLoading(false)
    }
  }

  const substituteKey =
    hasSelectedSlot && !effectiveAvailability.checking && effectiveAvailability.data && !effectiveAvailability.data.available
      ? `${asset.id}:${startIso}:${endIso}:${effectiveAvailability.data.availableAssetIds.slice(0, 3).join(',')}`
      : ''

  useEffect(() => {
    if (!substituteKey || !effectiveAvailability.data) return
    const subIds = effectiveAvailability.data.availableAssetIds.slice(0, 3)
    if (subIds.length === 0) return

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
  }, [substituteKey, effectiveAvailability.data])

  const substituteAssets = substituteKey && substituteState.key === substituteKey ? substituteState.items : []
  const totalAvailableSubstitutes = Math.max(
    effectiveAvailability.data?.availableAssetIds.length ?? 0,
    substituteAssets.length,
  )

  const nextSlotsKey = hasSlotConflict ? `${asset.id}:${startIso}:${effectiveDuration}:${availabilityTick}` : ''

  useEffect(() => {
    if (!nextSlotsKey) return
    let cancelled = false
    fetchNextFreeSlots(asset.id, startIso, effectiveDuration, 4)
      .then((res) => {
        if (!cancelled) setNextSlotsState({ key: nextSlotsKey, items: res.bookable ? res.slots : [] })
      })
      .catch(() => {
        if (!cancelled) setNextSlotsState({ key: nextSlotsKey, items: [] })
      })
    return () => {
      cancelled = true
    }
  }, [nextSlotsKey, asset.id, startIso, effectiveDuration])

  const nextFreeSlots = nextSlotsKey && nextSlotsState.key === nextSlotsKey ? nextSlotsState.items : []

  function handleSelectRecommendedSlot(slot: FreeSlotOption) {
    if (anyBusy) return
    const parsedStart = parseCampusLocalDateTime(slot.startTime)
    const parsedEnd = parseCampusLocalDateTime(slot.endTime)
    const hhmm = `${String(parsedStart.getHours()).padStart(2, '0')}:${String(parsedStart.getMinutes()).padStart(2, '0')}`
    const slotDuration = Math.round((parsedEnd.getTime() - parsedStart.getTime()) / 60000)
    setCurrentMonday(getMonday(parsedStart))
    setDurationMinutes(slotDuration)
    selectSlot(formatDateKey(parsedStart), hhmm)
  }

  function handleSwitchToSubstitute(sub: AssetSummary) {
    if (anyBusy) return
    discardActiveHold()
    setBookingError(null)
    setWaitlistError(null)
    setAvailability((prev) => ({ ...prev, checking: true, error: null }))
    setSwitchedAsset(sub.id === initialAsset.id ? null : { baseAssetId: initialAsset.id, selected: sub })
  }

  return (
    <Stack gap="lg">
      {showBanner && (
        <>
          <Group justify="space-between" align="center">
            {onBack ? (
              <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={onBack}>
                Back to equipment
              </Button>
            ) : (
              <Box />
            )}

            <Badge size="lg" color={statusBadgeColor(asset.status)}>
              {asset.status === 'AVAILABLE'
                ? 'Available for booking'
                : asset.status === 'UNDER_MAINTENANCE'
                  ? 'Under maintenance'
                  : 'Retired'}
            </Badge>
          </Group>

          <Paper withBorder p="md" radius="md" bg="var(--app-surface)">
            <Group justify="space-between" align="center">
              <div>
                <Text size="xl" fw={700}>
                  {asset.name}
                </Text>
                <Text size="sm" c="dimmed">
                  Model: <b>{asset.model}</b> · Serial:{' '}
                  <span style={{ fontFamily: 'monospace' }}>{asset.serialNumber}</span>
                </Text>
              </div>
            </Group>
          </Paper>
        </>
      )}

      {asset.status !== 'AVAILABLE' && (
        <Alert color="orange" title="Equipment Unavailable">
          This equipment is currently {asset.status === 'UNDER_MAINTENANCE' ? 'under maintenance' : 'retired'} and
          cannot accept new reservations.
        </Alert>
      )}

      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 8 }}>
          <CalendarWeekGrid
            weekDays={weekDays}
            today={today}
            maxBookingDate={maxBookingDate}
            selectedDay={selectedDay}
            selectedStartTime={selectedStartTime}
            maxAvailableMins={maxAvailableMins}
            effectiveDuration={effectiveDuration}
            rovingTabTargetKey={rovingTabTargetKey}
            busy={anyBusy}
            isPrevWeekDisabled={isPrevWeekDisabled}
            isNextWeekDisabled={isNextWeekDisabled}
            prefersReducedMotion={prefersReducedMotion}
            onPrevWeek={handlePrevWeek}
            onToday={handleToday}
            onNextWeek={handleNextWeek}
            onDurationChange={handleDurationChange}
            onSelectSlot={selectSlot}
          />
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 4 }}>
          <BookingConfirmationPanel
            initialAsset={initialAsset}
            asset={asset}
            selectedDay={selectedDay}
            selectedStartTime={selectedStartTime}
            effectiveDuration={effectiveDuration}
            isPhone={isPhone}
            availability={effectiveAvailability}
            isSlotAvailable={isSlotAvailable}
            hasSlotConflict={hasSlotConflict}
            showWaitlistPanel={hasSlotConflict}
            substituteAssets={substituteAssets}
            totalAvailableSubstitutes={totalAvailableSubstitutes}
            nextFreeSlots={nextFreeSlots}
            activeHold={activeHold}
            holdDeadline={holdDeadline}
            holdLoading={holdLoading}
            holdError={holdError}
            holdExpiredNotice={holdExpiredNotice}
            bookingLoading={bookingLoading}
            bookingError={bookingError}
            waitlistLoading={waitlistLoading}
            waitlistError={waitlistError}
            hasJoinedWaitlistForSlot={hasJoinedWaitlistForSlot}
            waitlistJoinedId={waitlistJoined?.entryId}
            onSwitchToSubstitute={handleSwitchToSubstitute}
            onSelectRecommendedSlot={handleSelectRecommendedSlot}
            onJoinWaitlist={() => void handleJoinWaitlist()}
            onNavigateReservations={() => navigate('/reservations')}
            onHoldExpire={handleHoldExpire}
            onAcquireHold={() => {
              setBookingError(null)
              setHoldExpiredNotice(false)
              void handleAcquireHold()
            }}
            onReleaseHold={() => void handleReleaseHoldWithRefresh()}
            onConfirmBooking={handleConfirmBooking}
          />
        </Grid.Col>
      </Grid>

      {isPhone && hasSelectedSlot && (
        /* F31: sticky phone summary bar appears once a slot is chosen so Confirm is reachable without scrolling down. */
        <Paper
          withBorder
          shadow="md"
          p="sm"
          radius="md"
          bg="var(--app-surface)"
          style={{ position: 'sticky', bottom: 8, zIndex: 20 }}
        >
          <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
            <div style={{ minWidth: 0 }}>
              <Text size="sm" fw={600} truncate>
                {selectedDay && selectedStartTime
                  ? `${formatSlotDate(selectedDay)}, ${selectedStartTime}–${addMinutesToTimeString(selectedStartTime, effectiveDuration)}`
                  : 'Pick a day and start time'}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {!hasSelectedSlot
                  ? 'Select a free start time above'
                  : effectiveAvailability.checking
                    ? 'Checking availability…'
                    : isSlotAvailable
                      ? 'Available to book'
                      : 'Unavailable — see alternatives above'}
              </Text>
              {/* Visual mirror of BookingConfirmationPanel's ErrorAlert (already role="alert") so screen readers announce booking errors once */}
              {bookingError != null && (
                <Text size="xs" c="red" fw={500} mt={2}>
                  {errorMessage(bookingError)}
                </Text>
              )}
            </div>
            <Button
              color="campus"
              loading={bookingLoading}
              disabled={
                !hasSelectedSlot ||
                !isSlotAvailable ||
                effectiveAvailability.checking ||
                asset.status !== 'AVAILABLE' ||
                holdLoading ||
                waitlistLoading
              }
              onClick={handleConfirmBooking}
              style={{ flexShrink: 0 }}
            >
              Confirm
            </Button>
          </Group>
        </Paper>
      )}
    </Stack>
  )
}
