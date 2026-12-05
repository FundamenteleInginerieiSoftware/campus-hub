import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client.ts'
import {
  confirmSlotWithHoldRecovery,
  isStaleHoldError,
  releaseSlotHoldWithRecovery,
} from './useSlotHold.ts'

describe('useSlotHold recovery helpers: stale hold cleanup and availability refresh', () => {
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

  it.each([
    { code: 'HOLD_EXPIRED', status: 409, expectedExpiredNotice: true },
    { code: 'INVALID_HOLD_STATUS_TRANSITION', status: 409, expectedExpiredNotice: false },
    { code: 'HOLD_NOT_FOUND', status: 404, expectedExpiredNotice: false },
  ])(
    'confirmSlotWithHoldRecovery clears hold and refreshes availability on $code',
    async ({ code, status, expectedExpiredNotice }) => {
      const apiErr = new ApiError(status, code, 'Stale hold')
      const onClearActiveHold = vi.fn()
      const onStaleHold = vi.fn()
      const onError = vi.fn()

      const result = await confirmSlotWithHoldRecovery({
        action: () => Promise.reject(apiErr),
        hasActiveHold: true,
        onClearActiveHold,
        onStaleHold,
        onError,
      })

      expect(result).toBeNull()
      expect(onClearActiveHold, 'confirm failure with stale hold must clear active hold banner').toHaveBeenCalledTimes(1)
      expect(onStaleHold, 'confirm failure with stale hold must trigger availability refresh').toHaveBeenCalledWith(
        expectedExpiredNotice,
      )
      expect(onError, 'confirm error must still surface to bookingError').toHaveBeenCalledWith(apiErr)
    },
  )

  it('confirmSlotWithHoldRecovery preserves active hold and skips refresh on quota error', async () => {
    const quotaErr = new ApiError(409, 'RESERVATION_LIMIT_REACHED', 'Limit 2')
    const onClearActiveHold = vi.fn()
    const onStaleHold = vi.fn()
    const onError = vi.fn()

    await confirmSlotWithHoldRecovery({
      action: () => Promise.reject(quotaErr),
      hasActiveHold: true,
      onClearActiveHold,
      onStaleHold,
      onError,
    })

    expect(onClearActiveHold, 'quota error must preserve active hold').not.toHaveBeenCalled()
    expect(onStaleHold, 'quota error must not treat hold as stale').not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(quotaErr)
  })

  it('releaseSlotHoldWithRecovery clears active hold when release fails with a stale-hold code', async () => {
    const onClearActiveHold = vi.fn()
    const onError = vi.fn()

    const cleared = await releaseSlotHoldWithRecovery({
      holdId: 42,
      releaseFn: () => Promise.reject(new ApiError(404, 'HOLD_NOT_FOUND', 'Already gone')),
      onClearActiveHold,
      onError,
    })

    expect(cleared, 'stale release failure must resolve true so availability refreshes').toBe(true)
    expect(onClearActiveHold, 'stale release must clear active hold').toHaveBeenCalledTimes(1)
    expect(onError, 'stale release must not display a false release error').not.toHaveBeenCalled()
  })
})
