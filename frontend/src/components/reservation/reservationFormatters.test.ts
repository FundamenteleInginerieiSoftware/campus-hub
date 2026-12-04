import { describe, expect, it } from 'vitest'
import { computeBookAgainSlot, formatSlotDate, formatSlotTime } from './reservationFormatters.ts'

describe('reservationFormatters (reservationFormatters.ts): campus date/time and Book again slot calculation', () => {
  it('formats campus ISO timestamps without timezone shift', () => {
    expect(formatSlotDate('2026-12-04T14:00:00'), 'formats calendar fields literally; see formatSlotDate').toBe(
      'Fri, 4 Dec 2026',
    )
    expect(formatSlotDate(''), 'empty string returns empty; see formatSlotDate').toBe('')
    expect(
      formatSlotTime('2026-12-04T09:30:00', '2026-12-04T11:00:00'),
      'formats start and end HH:mm; see formatSlotTime',
    ).toBe('09:30 – 11:00')
  })

  it('computes the same weekday next week (within 14 days) and keeps valid duration/time', () => {
    const now = new Date(2026, 11, 4, 15, 0) // Fri 4 Dec 2026
    const result = computeBookAgainSlot('2026-11-27T14:00:00', '2026-11-27T16:00:00', now)

    expect(result, 'Friday booking on Friday advances 7 days to 2026-12-11, 14:00, 120 min; see computeBookAgainSlot').toEqual({
      day: '2026-12-11',
      time: '14:00',
      durationMinutes: 120,
    })
  })

  it('falls back to 60 min / 09:00 and advances weekend dates to Monday', () => {
    const now = new Date(2026, 11, 4, 15, 0) // Fri 4 Dec 2026
    // Saturday legacy timestamp + non-standard 45-min duration & 07:15 start
    const result = computeBookAgainSlot('2026-11-28T07:15:00', '2026-11-28T08:00:00', now)

    expect(result, 'weekend target shifts to Monday 2026-12-07 with default 09:00 / 60 min; see computeBookAgainSlot').toEqual({
      day: '2026-12-07',
      time: '09:00',
      durationMinutes: 60,
    })
  })
})
