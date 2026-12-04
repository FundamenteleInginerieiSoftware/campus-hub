import { nowInBucharest } from '../../api/reservations.ts'
import { CLOSE_MINUTES, MAX_ADVANCE_DAYS, OPEN_HOUR, TIME_STEPS } from '../../components/reservation/bookingRules.ts'

export interface SlotSelection {
  day: string // YYYY-MM-DD
  startTime: string // HH:mm
  durationMinutes: number
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatDateIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function addMinutesToTime(hhmm: string, durationMinutes: number): string {
  const total = timeToMinutes(hhmm) + durationMinutes
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`
}

/**
 * Returns the selectable weekdays within the next MAX_ADVANCE_DAYS (14 days) in campus time.
 * Today is excluded once the last 30-min slot (19:30) has already passed.
 */
export function buildWeekdayOptions(now: Date = nowInBucharest()): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = []
  const nowMinutes = now.getHours() * 60 + now.getMinutes()

  for (let offset = 0; offset <= MAX_ADVANCE_DAYS; offset++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    const dow = candidate.getDay()
    if (dow === 0 || dow === 6) continue
    if (offset === 0 && nowMinutes >= CLOSE_MINUTES - 30) continue
    // Bug fixed (#453 review): backend rejects start > now.plusDays(14) (400 BOOKING_TOO_FAR_AHEAD).
    // Before 08:00, no 08:00+ slot on day +14 fits inside the 14x24h window.
    if (offset === MAX_ADVANCE_DAYS && nowMinutes < OPEN_HOUR * 60) continue

    const iso = formatDateIso(candidate)
    const tag = offset === 0 ? ' (Today)' : offset === 1 ? ' (Tomorrow)' : ''
    options.push({
      value: iso,
      label: `${WEEKDAY_NAMES[dow]}, ${pad2(candidate.getDate())} ${MONTH_NAMES[candidate.getMonth()]}${tag}`,
    })
  }
  return options
}

/**
 * Returns valid 30-minute start times for `day` that are in the future and fit within 08:00–20:00
 * for the chosen duration.
 */
export function buildStartTimeOptions(
  day: string | null,
  durationMinutes: number,
  now: Date = nowInBucharest(),
): string[] {
  const todayIso = formatDateIso(now)
  const maxDayIso = formatDateIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + MAX_ADVANCE_DAYS))
  const nowMinutes = now.getHours() * 60 + now.getMinutes()

  return TIME_STEPS.filter((step) => {
    const startMin = timeToMinutes(step)
    if (startMin + durationMinutes > CLOSE_MINUTES) return false
    if (day === todayIso && startMin <= nowMinutes) return false
    // Bug fixed (#453 review): on day +14, times after current HH:mm exceed now.plusDays(14).
    if (day === maxDayIso && startMin > nowMinutes) return false
    return true
  })
}

export function toSlotWindow(slot: SlotSelection): { startTime: string; endTime: string; endHHmm: string } {
  const endHHmm = addMinutesToTime(slot.startTime, slot.durationMinutes)
  return {
    startTime: `${slot.day}T${slot.startTime}:00`,
    endTime: `${slot.day}T${endHHmm}:00`,
    endHHmm,
  }
}
