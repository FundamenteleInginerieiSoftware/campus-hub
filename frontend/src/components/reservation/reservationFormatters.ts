import { BOOKING_DURATIONS, DEFAULT_DURATION_MINUTES, DEFAULT_START_TIME, TIME_STEPS } from './bookingRules.ts'

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// Formats "2026-11-03T14:00:00" (or "2026-11-03") from its calendar fields so browser timezone never shifts the day.
export function formatSlotDate(isoString: string): string {
  if (!isoString) return ''
  const [datePart] = isoString.split('T')
  const [yearStr, monthStr, dayStr] = datePart.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr) - 1
  const day = Number(dayStr)
  const dateObj = new Date(year, month, day)
  const dayName = DAY_NAMES[dateObj.getDay()]
  const monthName = MONTH_NAMES[month]
  return `${dayName}, ${day} ${monthName} ${year}`
}

export function formatSlotTime(startTime: string, endTime: string): string {
  const startPart = startTime.split('T')[1]?.slice(0, 5) ?? ''
  const endPart = endTime.split('T')[1]?.slice(0, 5) ?? ''
  return `${startPart} – ${endPart}`
}

/**
 * Computes the next upcoming weekday slot (1–7 days ahead in Bucharest time, always inside the 14-day
 * booking horizon) matching a past reservation's weekday, start time, and duration (#407).
 */
export function computeBookAgainSlot(
  startTime: string,
  endTime: string,
  now: Date,
): { day: string; time: string; durationMinutes: number } {
  const [datePart, startTimePart = ''] = startTime.split('T')
  const [endDatePart, endTimePart = ''] = endTime.split('T')
  const [y, m, d] = datePart.split('-').map(Number)
  const [sh, sm] = startTimePart.split(':').map(Number)
  const [ey, em, ed] = endDatePart.split('-').map(Number)
  const [eh, emMin] = endTimePart.split(':').map(Number)

  const origStart = new Date(y, m - 1, d, sh || 0, sm || 0, 0)
  const origEnd = new Date(ey, em - 1, ed, eh || 0, emMin || 0, 0)
  const rawDuration = Math.round((origEnd.getTime() - origStart.getTime()) / 60000)
  const durationMinutes = BOOKING_DURATIONS.some((opt) => opt.value === rawDuration)
    ? rawDuration
    : DEFAULT_DURATION_MINUTES

  const origTimeStr = startTimePart.slice(0, 5)
  const time = TIME_STEPS.includes(origTimeStr) ? origTimeStr : DEFAULT_START_TIME

  const targetWeekday = origStart.getDay()
  const deltaDays = (targetWeekday - now.getDay() + 7) % 7 || 7
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + deltaDays)
  // Guard against weekend dates (advance Sat/Sun to Monday).
  if (target.getDay() === 6) target.setDate(target.getDate() + 2)
  if (target.getDay() === 0) target.setDate(target.getDate() + 1)

  const yyyy = target.getFullYear()
  const mm = String(target.getMonth() + 1).padStart(2, '0')
  const dd = String(target.getDate()).padStart(2, '0')
  return { day: `${yyyy}-${mm}-${dd}`, time, durationMinutes }
}
