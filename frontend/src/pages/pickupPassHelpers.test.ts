import { describe, expect, it } from 'vitest'
import {
  EXPIRING_SOON_SECONDS,
  STEP_SECONDS,
  countdownPercent,
  formatPickupCode,
  isExpiringSoon,
  secondsRemaining,
  studentInitials,
} from './pickupPassHelpers.ts'

describe('formatPickupCode (pickupPassHelpers.ts): readable 6-digit code shown on the pass', () => {
  it('splits a 6-digit code into two 3-digit groups', () => {
    expect(
      formatPickupCode('493027'),
      '6 digits -> space after first 3; see pickupPassHelpers.formatPickupCode',
    ).toBe('493 027')
  })

  it('preserves leading zeros instead of dropping them like a number would', () => {
    expect(
      formatPickupCode('004219'),
      'leading zeros must stay intact; see pickupPassHelpers.formatPickupCode',
    ).toBe('004 219')
    expect(
      formatPickupCode('000000'),
      'all-zero code stays 6 digits with a space; see pickupPassHelpers.formatPickupCode',
    ).toBe('000 000')
  })

  it('returns codes shorter than 4 characters unchanged without adding a trailing space', () => {
    for (const shortCode of ['', '7', '12', '123']) {
      expect(
        formatPickupCode(shortCode),
        `"${shortCode}" has fewer than 4 chars -> unchanged; see pickupPassHelpers.formatPickupCode`,
      ).toBe(shortCode)
    }
  })
})

describe('secondsRemaining (pickupPassHelpers.ts): wall-clock countdown to code rotation', () => {
  it('rounds partial seconds up so the final second still displays as 1s', () => {
    expect(
      secondsRemaining(30_000, 900),
      '29.1s left -> 30s; see pickupPassHelpers.secondsRemaining',
    ).toBe(30)
    expect(
      secondsRemaining(30_000, 29_999),
      '1 ms left -> 1s; see pickupPassHelpers.secondsRemaining',
    ).toBe(1)
  })

  it('returns exact whole seconds when the difference is an integer number of seconds', () => {
    expect(
      secondsRemaining(45_000, 30_000),
      '15 000 ms left -> 15s; see pickupPassHelpers.secondsRemaining',
    ).toBe(15)
  })

  it('clamps at 0 once the expiry time has been reached or passed', () => {
    expect(
      secondsRemaining(30_000, 30_000),
      'at expiry -> 0s; see pickupPassHelpers.secondsRemaining',
    ).toBe(0)
    expect(
      secondsRemaining(30_000, 35_400),
      'past expiry -> clamped at 0s, never negative; see pickupPassHelpers.secondsRemaining',
    ).toBe(0)
  })
})

describe('countdownPercent (pickupPassHelpers.ts): progress bar fill for the 30-second window', () => {
  it('maps seconds left onto 0..100 for the default 30-second step', () => {
    expect(
      STEP_SECONDS,
      'default step must match backend PickupPassService.STEP_SECONDS (30); see pickupPassHelpers.STEP_SECONDS',
    ).toBe(30)
    expect(
      countdownPercent(30),
      'full 30s -> 100%; see pickupPassHelpers.countdownPercent',
    ).toBe(100)
    expect(
      countdownPercent(15),
      'half of 30s -> 50%; see pickupPassHelpers.countdownPercent',
    ).toBe(50)
    expect(
      countdownPercent(0),
      '0s left -> 0%; see pickupPassHelpers.countdownPercent',
    ).toBe(0)
  })

  it('clamps values outside 0..stepSeconds so the bar never overflows', () => {
    expect(
      countdownPercent(45),
      'above stepSeconds -> clamped to 100; see pickupPassHelpers.countdownPercent',
    ).toBe(100)
    expect(
      countdownPercent(-5),
      'negative seconds -> clamped to 0; see pickupPassHelpers.countdownPercent',
    ).toBe(0)
  })

  it('supports a custom step length and returns 0 when stepSeconds is not positive', () => {
    expect(
      countdownPercent(10, 20),
      '10 of 20s -> 50%; see pickupPassHelpers.countdownPercent',
    ).toBe(50)
    expect(
      countdownPercent(10, 0),
      'stepSeconds=0 must return 0, not Infinity/NaN; see pickupPassHelpers.countdownPercent',
    ).toBe(0)
    expect(
      countdownPercent(10, -10),
      'negative stepSeconds must return 0; see pickupPassHelpers.countdownPercent',
    ).toBe(0)
  })
})

describe('isExpiringSoon (pickupPassHelpers.ts): orange warning window before code rotation', () => {
  it('returns true at and below EXPIRING_SOON_SECONDS', () => {
    expect(
      EXPIRING_SOON_SECONDS,
      'warning threshold is 7 seconds; see pickupPassHelpers.EXPIRING_SOON_SECONDS',
    ).toBe(7)
    for (const left of [7, 3, 1, 0, -1]) {
      expect(
        isExpiringSoon(left),
        `${left}s <= ${EXPIRING_SOON_SECONDS}s -> expiring soon; see pickupPassHelpers.isExpiringSoon`,
      ).toBe(true)
    }
  })

  it('returns false when more than EXPIRING_SOON_SECONDS remain', () => {
    for (const left of [8, 15, 30]) {
      expect(
        isExpiringSoon(left),
        `${left}s > ${EXPIRING_SOON_SECONDS}s -> not expiring soon; see pickupPassHelpers.isExpiringSoon`,
      ).toBe(false)
    }
  })
})

describe('studentInitials (pickupPassHelpers.ts): initials shown in the pass avatar', () => {
  it('returns up to two uppercase initials from the first two words', () => {
    expect(
      studentInitials('Matei Necula'),
      'two words -> first letter of each; see pickupPassHelpers.studentInitials',
    ).toBe('MN')
    expect(
      studentInitials('ana maria popescu'),
      'three words -> first two initials, uppercased; see pickupPassHelpers.studentInitials',
    ).toBe('AM')
  })

  it('returns one uppercase initial for a single-word name', () => {
    expect(
      studentInitials('stefania'),
      'single word -> one initial; see pickupPassHelpers.studentInitials',
    ).toBe('S')
  })

  it('ignores leading, trailing and repeated whitespace', () => {
    expect(
      studentInitials('  calin\t  murariu  '),
      'extra spaces and tabs are ignored; see pickupPassHelpers.studentInitials',
    ).toBe('CM')
  })

  it('falls back to "?" when the name is empty or whitespace-only', () => {
    for (const blank of ['', '   ', '\t\n']) {
      expect(
        studentInitials(blank),
        'blank name -> "?"; see pickupPassHelpers.studentInitials',
      ).toBe('?')
    }
  })
})
