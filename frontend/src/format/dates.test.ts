import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime } from './dates.ts'

describe('formatDate / formatDateTime (format/dates.ts): one date format for the whole app (F6)', () => {
  it('writes a moment as "d Mon yyyy, HH:mm" on a 24-hour clock', () => {
    expect(formatDateTime('2026-11-03T14:05:00'), 'afternoon stays 14:05, no AM/PM; see formatDateTime').toBe(
      '3 Nov 2026, 14:05',
    )
    expect(formatDateTime('2026-12-31T09:00:00'), 'no leading zero on the day; see formatDate').toBe(
      '31 Dec 2026, 09:00',
    )
  })

  it('writes a day as "d Mon yyyy", from a date or a full timestamp', () => {
    expect(formatDate('2026-01-07'), 'plain date; see formatDate').toBe('7 Jan 2026')
    expect(formatDate('2026-01-07T23:59:59'), 'only the date part of a timestamp; see formatDate').toBe('7 Jan 2026')
  })

  it('reads campus time as text, so midnight never moves to another day', () => {
    expect(formatDateTime('2026-03-29T00:30:00'), 'DST night in Bucharest stays on 29 Mar; see formatDateTime').toBe(
      '29 Mar 2026, 00:30',
    )
  })

  it('returns an empty string when there is no value', () => {
    expect(formatDateTime(null), 'resolvedAt is null while a report is open').toBe('')
    expect(formatDate(undefined), 'missing date').toBe('')
  })

  it('writes a plain date without a time part, even through formatDateTime', () => {
    expect(formatDateTime('2026-11-03'), 'no ", 00:00" for a value without a time; see formatDateTime').toBe(
      '3 Nov 2026',
    )
  })
})
