import { describe, expect, it } from 'vitest'
import { ApiError } from '../../api/client.ts'
import { isStaleHoldError } from './useSlotHold.ts'

describe('isStaleHoldError (useSlotHold.ts): stale hold recovery', () => {
  it('detects HOLD_EXPIRED, INVALID_HOLD_STATUS_TRANSITION, and HOLD_NOT_FOUND', () => {
    expect(
      isStaleHoldError(new ApiError(409, 'HOLD_EXPIRED', 'Expired')),
      '409 HOLD_EXPIRED must clear stuck hold banner; see isStaleHoldError',
    ).toBe(true)
    expect(
      isStaleHoldError(new ApiError(409, 'INVALID_HOLD_STATUS_TRANSITION', 'Already confirmed')),
      '409 INVALID_HOLD_STATUS_TRANSITION must clear stuck hold banner; see isStaleHoldError',
    ).toBe(true)
    expect(
      isStaleHoldError(new ApiError(404, 'HOLD_NOT_FOUND', 'Gone')),
      '404 HOLD_NOT_FOUND must clear stuck hold banner; see isStaleHoldError',
    ).toBe(true)
  })

  it('keeps the hold banner for non-stale errors such as quota or generic errors', () => {
    expect(
      isStaleHoldError(new ApiError(409, 'ACTIVE_RESERVATION_LIMIT_REACHED', 'Quota full')),
      'quota error must not clear an otherwise valid active hold; see isStaleHoldError',
    ).toBe(false)
    expect(isStaleHoldError(new Error('Network error')), 'plain Error is not a stale hold error').toBe(false)
  })
})
