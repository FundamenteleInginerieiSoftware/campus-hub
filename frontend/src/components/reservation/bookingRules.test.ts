import { describe, expect, it } from 'vitest'
import {
  BOOKING_DURATIONS,
  CHECKOUT_GRACE_MINUTES,
  CLOSE_HOUR,
  CLOSE_MINUTES,
  CLOSING_TIME,
  DEFAULT_DURATION_MINUTES,
  EXTENSION_STEP_MINUTES,
  HOLD_DURATION_SECONDS,
  LAST_START_MINUTES,
  MAX_ACTIVE_RESERVATIONS,
  MAX_ADVANCE_DAYS,
  MAX_DURATION_MINUTES,
  OPENING_TIME,
  OPEN_HOUR,
  SLOT_STEP_MINUTES,
  TIME_STEPS,
  hasReachedActiveBookingLimit,
} from './bookingRules.ts'

describe('bookingRules (bookingRules.ts): shared campus reservation constraints', () => {
  it('defines campus hours from 08:00 to 20:00 with last start at 19:30', () => {
    expect(OPEN_HOUR, 'campus labs open at 08:00; see OPEN_HOUR').toBe(8)
    expect(CLOSE_HOUR, 'campus labs close at 20:00; see CLOSE_HOUR').toBe(20)
    expect(CLOSE_MINUTES, 'CLOSE_MINUTES must equal CLOSE_HOUR * 60').toBe(1200)
    expect(OPENING_TIME, 'OPENING_TIME string must match OPEN_HOUR').toBe('08:00')
    expect(CLOSING_TIME, 'CLOSING_TIME string must match CLOSE_HOUR').toBe('20:00')
    expect(LAST_START_MINUTES, 'last 30-min slot starts at 19:30; see LAST_START_MINUTES').toBe(19 * 60 + 30)
  })

  it('generates 24 aligned 30-minute TIME_STEPS from 08:00 to 19:30', () => {
    expect(TIME_STEPS, '12 hours * 2 half-hour slots = 24 steps; see TIME_STEPS').toHaveLength(24)
    expect(TIME_STEPS[0], 'first start time must match OPENING_TIME; see TIME_STEPS').toBe('08:00')
    expect(TIME_STEPS[TIME_STEPS.length - 1], 'last start time must be 19:30 before 20:00 close; see TIME_STEPS').toBe(
      '19:30',
    )
    for (const step of TIME_STEPS) {
      expect(step, `every TIME_STEPS entry (${step}) must align to :00 or :30`).toMatch(/^\d{2}:(00|30)$/)
    }
  })

  it('caps BOOKING_DURATIONS between 30 min and MAX_DURATION_MINUTES (240 min)', () => {
    const values = BOOKING_DURATIONS.map((d) => d.value)
    expect(values[0], 'minimum booking duration is 30 minutes; see BOOKING_DURATIONS').toBe(SLOT_STEP_MINUTES)
    expect(values[values.length - 1], 'maximum booking duration is 4 hours (240 min); see MAX_DURATION_MINUTES').toBe(
      MAX_DURATION_MINUTES,
    )
    expect(values, 'DEFAULT_DURATION_MINUTES must be one of BOOKING_DURATIONS').toContain(DEFAULT_DURATION_MINUTES)
    for (const val of values) {
      expect(val % SLOT_STEP_MINUTES, `duration ${val} must be a multiple of 30 min`).toBe(0)
    }
  })

  it('aligns EXTENSION_STEP_MINUTES with 30-minute increments up to 210 min (30 min + 210 min = 4 h max)', () => {
    expect(
      EXTENSION_STEP_MINUTES,
      'extension steps must cover every 30-minute increment from 30 to 210 min; see EXTENSION_STEP_MINUTES',
    ).toEqual([30, 60, 90, 120, 150, 180, 210])
  })

  it('enforces 14-day horizon, 2-active quota, 60s hold, and 30-min check-out grace', () => {
    expect(MAX_ADVANCE_DAYS, 'bookings allowed up to 14 days ahead; see MAX_ADVANCE_DAYS').toBe(14)
    expect(MAX_ACTIVE_RESERVATIONS, 'max 2 active bookings per student; see MAX_ACTIVE_RESERVATIONS').toBe(2)
    expect(HOLD_DURATION_SECONDS, 'slot hold lasts 60 seconds; see HOLD_DURATION_SECONDS').toBe(60)
    expect(
      CHECKOUT_GRACE_MINUTES,
      'check-out grace must match backend NO_SHOW_GRACE_MINUTES = 30; see CHECKOUT_GRACE_MINUTES',
    ).toBe(30)
  })

  it('caps students at MAX_ACTIVE_RESERVATIONS (2) active bookings', () => {
    expect(
      hasReachedActiveBookingLimit(0, false),
      'student with 0 active bookings is below the 2-booking cap; see hasReachedActiveBookingLimit',
    ).toBe(false)
    expect(
      hasReachedActiveBookingLimit(1, false),
      'student with 1 active booking is below the 2-booking cap; see hasReachedActiveBookingLimit',
    ).toBe(false)
    expect(
      hasReachedActiveBookingLimit(2, false),
      'student with 2 active bookings has reached the 2-booking cap; see hasReachedActiveBookingLimit',
    ).toBe(true)
    expect(
      hasReachedActiveBookingLimit(3, false),
      'student above the 2-booking cap is still at limit; see hasReachedActiveBookingLimit',
    ).toBe(true)
  })

  it('exempts admins from the active booking limit regardless of count', () => {
    for (const count of [0, 1, 2, 3, 10]) {
      expect(
        hasReachedActiveBookingLimit(count, true),
        `admin with ${count} active bookings is exempt from the 2-booking cap; see hasReachedActiveBookingLimit`,
      ).toBe(false)
    }
  })
})
