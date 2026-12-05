/**
 * The one date format of the app (5 Dec critique, F6): "3 Nov 2026, 14:05" for a moment, "3 Nov 2026" for a day.
 * Before, pages showed four formats side by side ("3 Nov 2026, 14:05", "03.11.2026", "Mon 3 Nov", "2026-11-03").
 * Teammates: import these instead of writing a new formatter, so every page reads the same.
 *
 * The backend sends campus time (Europe/Bucharest) as text without an offset ("2026-11-03T14:05:00"). It is read
 * as text, never through new Date(), so a laptop in another time zone (or the UTC servers on AWS) can't move it.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-11-03" or "2026-11-03T14:05:00" -> "3 Nov 2026". Empty or missing -> "". */
export function formatDate(value: string | null | undefined): string {
  if (!value) {
    return ''
  }
  const [year, month, day] = value.slice(0, 10).split('-')
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`
}

/** "2026-11-03T14:05:00" -> "3 Nov 2026, 14:05" (24-hour clock). Empty or missing -> "". */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return ''
  }
  const time = value.split('T')[1] ?? ''
  return time ? `${formatDate(value)}, ${time.slice(0, 5)}` : formatDate(value)
}
