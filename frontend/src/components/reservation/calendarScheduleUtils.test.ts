import { describe, expect, it } from 'vitest'
import {
  addMinutesToTimeString,
  findFirstValidSlotForDay,
  formatDateKey,
  getInitialSchedule,
  getMonday,
  isCalendarCellDisabled,
  toSlotDate,
} from './calendarScheduleUtils.ts'

describe('calendarScheduleUtils (calendarScheduleUtils.ts): weekday and slot calculations', () => {
  it('computes Monday at 00:00 without mutating the input date (including Sunday)', () => {
    const wednesday = new Date(2026, 11, 2, 14, 30) // Wed 2 Dec 2026
    const sunday = new Date(2026, 11, 6, 11, 0) // Sun 6 Dec 2026

    const monFromWed = getMonday(wednesday)
    const monFromSun = getMonday(sunday)

    expect(formatDateKey(monFromWed), 'Wednesday maps back to Monday 2026-11-30; see getMonday').toBe('2026-11-30')
    expect(monFromWed.getHours(), 'getMonday resets time to midnight; see getMonday').toBe(0)
    expect(wednesday.getDate(), 'getMonday must not mutate the input Date; see getMonday').toBe(2)
    expect(formatDateKey(monFromSun), 'Sunday maps back 6 days to Monday 2026-11-30; see getMonday').toBe('2026-11-30')
  })

  it('formats YYYY-MM-DD keys with zero-padded month and day', () => {
    expect(formatDateKey(new Date(2026, 0, 5)), 'January 5 pads to 2026-01-05; see formatDateKey').toBe('2026-01-05')
  })

  it('builds a local Date from day and HH:mm and adds minutes across hour boundaries', () => {
    const slot = toSlotDate(new Date(2026, 11, 4), '09:30')
    expect(slot.getHours(), 'hour from "09:30" is 9; see toSlotDate').toBe(9)
    expect(slot.getMinutes(), 'minute from "09:30" is 30; see toSlotDate').toBe(30)
    expect(addMinutesToTimeString('09:30', 90), '09:30 + 90 min = 11:00; see addMinutesToTimeString').toBe('11:00')
  })

  it('finds the next strictly-future 30-min slot today and returns null at or after 19:30', () => {
    const todayAt1030 = new Date(2026, 11, 4, 10, 30)
    const todayAt1900 = new Date(2026, 11, 4, 19, 0)
    const todayAt1930 = new Date(2026, 11, 4, 19, 30)
    const tomorrow = new Date(2026, 11, 5, 8, 0)

    expect(
      findFirstValidSlotForDay(todayAt1030, todayAt1030),
      'at 10:30, 10:30 is no longer strictly in the future so next valid is 11:00; see findFirstValidSlotForDay',
    ).toBe('11:00')
    expect(
      findFirstValidSlotForDay(todayAt1900, todayAt1900),
      'at 19:00, last valid slot 19:30 is still selectable; see findFirstValidSlotForDay',
    ).toBe('19:30')
    expect(
      findFirstValidSlotForDay(todayAt1930, todayAt1930),
      'at 19:30 (LAST_START_MINUTES), no slot remains today -> null; see findFirstValidSlotForDay',
    ).toBeNull()
    expect(
      findFirstValidSlotForDay(tomorrow, todayAt1930),
      'future days default to DEFAULT_START_TIME (09:00); see findFirstValidSlotForDay',
    ).toBe('09:00')
  })

  it('picks today before 19:30, tomorrow on Mon-Thu >= 19:30, and next Monday on Friday >= 19:30 or weekends', () => {
    const wedMorning = new Date(2026, 11, 2, 10, 15)
    const wedLate = new Date(2026, 11, 2, 19, 30)
    const friLate = new Date(2026, 11, 4, 19, 45)
    const satNoon = new Date(2026, 11, 5, 12, 0)

    expect(getInitialSchedule(wedMorning), 'Wed 10:15 starts today at 10:30; see getInitialSchedule').toMatchObject({
      day: '2026-12-02',
      time: '10:30',
    })
    expect(getInitialSchedule(wedLate), 'Wed 19:30 advances to Thu at 09:00; see getInitialSchedule').toMatchObject({
      day: '2026-12-03',
      time: '09:00',
    })
    expect(getInitialSchedule(friLate), 'Fri 19:45 skips weekend to next Monday 09:00; see getInitialSchedule').toMatchObject({
      day: '2026-12-07',
      time: '09:00',
    })
    expect(getInitialSchedule(satNoon), 'Saturday skips weekend to next Monday 09:00; see getInitialSchedule').toMatchObject({
      day: '2026-12-07',
      time: '09:00',
    })
  })

  it('disables past slots, current-minute slots, and slots past the 14-day booking horizon', () => {
    const now = new Date(2026, 11, 4, 10, 30)
    const maxBookingDate = new Date(2026, 11, 18, 10, 30) // +14 days at 10:30

    expect(
      isCalendarCellDisabled(new Date(2026, 11, 3), '14:00', now, maxBookingDate),
      'yesterday is disabled; see isCalendarCellDisabled',
    ).toBe(true)
    expect(
      isCalendarCellDisabled(now, '10:30', now, maxBookingDate),
      'slot starting at current minute (10:30 <= 10:30) is disabled; see isCalendarCellDisabled',
    ).toBe(true)
    expect(
      isCalendarCellDisabled(now, '11:00', now, maxBookingDate),
      'future slot today (11:00 > 10:30) is enabled; see isCalendarCellDisabled',
    ).toBe(false)
    expect(
      isCalendarCellDisabled(new Date(2026, 11, 18), '10:30', now, maxBookingDate),
      'exact 14-day boundary (<= maxBookingDate) is enabled; see isCalendarCellDisabled',
    ).toBe(false)
    expect(
      isCalendarCellDisabled(new Date(2026, 11, 18), '11:00', now, maxBookingDate),
      'slot past 14-day horizon (> maxBookingDate) is disabled; see isCalendarCellDisabled',
    ).toBe(true)
  })
})
