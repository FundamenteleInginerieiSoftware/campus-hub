import { describe, expect, it } from 'vitest'
import type { AssetSummary, Reservation } from '../../api/reservations.ts'
import {
  formatForceCancelledMessage,
  formatMovedBookingMessage,
  reassignmentAlertKey,
  selectReassignmentAlerts,
} from './reassignmentAlerts.ts'

function makeReservation(overrides: Partial<Reservation>): Reservation {
  return {
    id: 1,
    userId: 2,
    assetId: 10,
    originalAssetId: null,
    startTime: '2026-12-08T14:00:00',
    endTime: '2026-12-08T15:00:00',
    status: 'CONFIRMED',
    createdAt: '2026-12-01T10:00:00',
    checkedOutAt: null,
    returnedAt: null,
    cancelledAt: null,
    cancelReason: null,
    ...overrides,
  }
}

const RIGOL_1: AssetSummary = {
  id: 1,
  categoryId: 1,
  labRoomId: 1,
  name: 'Rigol DS1054Z #1',
  model: 'DS1054Z',
  serialNumber: 'SN-1',
  status: 'UNDER_MAINTENANCE',
}

const RIGOL_2: AssetSummary = {
  id: 2,
  categoryId: 1,
  labRoomId: 1,
  name: 'Rigol DS1054Z #2',
  model: 'DS1054Z',
  serialNumber: 'SN-2',
  status: 'AVAILABLE',
}

const TEK_1: AssetSummary = {
  id: 3,
  categoryId: 1,
  labRoomId: 2,
  name: 'Tektronix TBS1052B',
  model: 'TBS1052B',
  serialNumber: 'SN-3',
  status: 'AVAILABLE',
}

describe('reassignmentAlerts (reassignmentAlerts.ts): moved and force-cancelled banners', () => {
  it('selects active moved bookings and recent force-cancelled bookings while skipping dismissed and stale ones', () => {
    const now = new Date(2026, 11, 5, 12, 0, 0)
    const moved = makeReservation({ id: 10, assetId: 2, originalAssetId: 1, startTime: '2026-12-08T14:00:00' })
    const dismissedMoved = makeReservation({ id: 11, assetId: 2, originalAssetId: 1, startTime: '2026-12-09T14:00:00' })
    const recentForceCancelled = makeReservation({
      id: 12,
      assetId: 1,
      status: 'FORCE_CANCELLED',
      startTime: '2026-12-06T10:00:00',
      endTime: '2026-12-06T11:00:00',
    })
    const staleForceCancelled = makeReservation({
      id: 13,
      assetId: 1,
      status: 'FORCE_CANCELLED',
      startTime: '2026-11-10T10:00:00',
      endTime: '2026-11-10T11:00:00',
    })

    const result = selectReassignmentAlerts(
      [moved, dismissedMoved],
      [recentForceCancelled, staleForceCancelled],
      now,
      new Set([reassignmentAlertKey(dismissedMoved)]),
    )

    expect(
      result.map((r) => r.id),
      'only undismissed active moved and recent force-cancelled bookings should be shown; see selectReassignmentAlerts',
    ).toEqual([12, 10])
  })

  it('formats same-model and same-category move messages with plain language', () => {
    const movedSameModel = makeReservation({ id: 20, assetId: 2, originalAssetId: 1 })
    const movedSameCategory = makeReservation({ id: 21, assetId: 3, originalAssetId: 1 })
    const cache = { 1: RIGOL_1, 2: RIGOL_2, 3: TEK_1 }

    expect(
      formatMovedBookingMessage(movedSameModel, cache),
      'same-model move names both units, reason, and "same model"; see formatMovedBookingMessage',
    ).toBe(
      'Your Tue, 8 Dec 2026 14:00 – 15:00 booking was moved from Rigol DS1054Z #1 (reported broken) to Rigol DS1054Z #2, same model. Nothing to do.',
    )

    expect(
      formatMovedBookingMessage(movedSameCategory, cache),
      'different-model move reports "same category"; see formatMovedBookingMessage',
    ).toContain('to Tektronix TBS1052B, same category. Nothing to do.')
  })

  it('formats force-cancelled messages explaining no free substitute was found', () => {
    const cancelled = makeReservation({ id: 30, assetId: 1, status: 'FORCE_CANCELLED' })
    expect(
      formatForceCancelledMessage(cancelled, { 1: RIGOL_1 }),
      'force-cancelled message names the slot, unit, and why; see formatForceCancelledMessage',
    ).toBe(
      'Your Tue, 8 Dec 2026 14:00 – 15:00 booking for Rigol DS1054Z #1 was cancelled because no same-model or same-category unit was free.',
    )
  })
})
