import { formatDateKey } from '../components/reservation/calendarScheduleUtils.ts'
import { formatSlotDate } from '../components/reservation/reservationFormatters.ts'

export const MAX_WINDOW_DAYS = 90
export const MAX_WINDOW_MS = MAX_WINDOW_DAYS * 24 * 60 * 60 * 1000

// 48 half-hour 24h time steps ("00:00" .. "23:30") so maintenance windows never use AM/PM native inputs (F24).
export const SIMULATOR_TIME_STEPS: { value: string; label: string }[] = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0')
  const minute = index % 2 === 0 ? '00' : '30'
  const label = `${hour}:${minute}`
  return { value: label, label }
})

export function buildSimulatorDateOptions(baseDate: Date, days = MAX_WINDOW_DAYS): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = []
  for (let offset = 0; offset <= days; offset++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offset)
    const key = formatDateKey(d)
    options.push({ value: key, label: formatSlotDate(key) })
  }
  return options
}

export function defaultSimulatorWindow(now: Date): {
  startDate: string
  startTime: string
  endDate: string
  endTime: string
} {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const day = d.getDay()
  // Skip weekend days: Friday (+3) and Saturday (+2) default to Monday; Sunday (+1) -> Monday.
  const offset = day === 5 ? 3 : day === 6 ? 2 : 1
  d.setDate(d.getDate() + offset)
  const dateKey = formatDateKey(d)
  return {
    startDate: dateKey,
    startTime: '08:00',
    endDate: dateKey,
    endTime: '20:00',
  }
}

function parseLocalDateTimeUtcMs(dateKey: string, timeStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(`${dateKey}T${timeStr}`)
  if (!match) return Number.NaN
  return Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    0,
  )
}

export function validateMaintenanceWindow(
  startDate: string | null,
  startTime: string | null,
  endDate: string | null,
  endTime: string | null,
): { error: string | null; startIso: string; endIso: string } {
  if (!startDate || !startTime || !endDate || !endTime) {
    return { error: 'Enter valid maintenance window start and end times.', startIso: '', endIso: '' }
  }
  const startMs = parseLocalDateTimeUtcMs(startDate, startTime)
  const endMs = parseLocalDateTimeUtcMs(endDate, endTime)
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { error: 'Enter valid maintenance window start and end times.', startIso: '', endIso: '' }
  }
  if (endMs <= startMs) {
    return { error: 'Maintenance window end must be after start.', startIso: '', endIso: '' }
  }
  if (endMs - startMs > MAX_WINDOW_MS) {
    return { error: `Maintenance window cannot exceed ${MAX_WINDOW_DAYS} days.`, startIso: '', endIso: '' }
  }
  return {
    error: null,
    startIso: `${startDate}T${startTime}:00`,
    endIso: `${endDate}T${endTime}:00`,
  }
}
