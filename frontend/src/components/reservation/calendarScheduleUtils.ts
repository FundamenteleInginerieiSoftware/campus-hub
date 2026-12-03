import {
  DEFAULT_START_TIME,
  LAST_START_MINUTES,
  TIME_STEPS,
} from './bookingRules.ts'

export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

export function getMonday(d: Date): Date {
  const date = new Date(d)
  const day = date.getDay()
  const diff = date.getDate() - day + (day === 0 ? -6 : 1) // adjust when day is sunday
  date.setDate(diff)
  date.setHours(0, 0, 0, 0)
  return date
}

export function formatDateKey(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function toSlotDate(day: Date, timeStr: string): Date {
  const [h, m] = timeStr.split(':').map(Number)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0)
}

export function addMinutesToTimeString(timeStr: string, minutes: number): string {
  const [h, m] = timeStr.split(':').map(Number)
  const total = h * 60 + m + minutes
  const newH = Math.floor(total / 60)
  const newM = total % 60
  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`
}

export function findFirstValidSlotForDay(targetDay: Date, today: Date): string | null {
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
  // Bug fixed: after 19:30 Bucharest no future slot remains today, so return null instead of 09:00 in the past.
  return null
}

export function getInitialSchedule(today: Date): { day: string; time: string; monday: Date } {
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

export function isCalendarCellDisabled(d: Date, stepTime: string, today: Date, maxBookingDate: Date): boolean {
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
