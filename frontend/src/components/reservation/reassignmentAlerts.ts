import {
  ACTIVE_STATUSES,
  parseCampusLocalDateTime,
  type AssetSummary,
  type Reservation,
} from '../../api/reservations.ts'
import { formatSlotDate, formatSlotTime } from './reservationFormatters.ts'

const DISMISSED_STORAGE_PREFIX = 'campus-hub:dismissed-reassignment-alerts'
const RECENT_CANCEL_WINDOW_DAYS = 14

export function reassignmentAlertKey(reservation: Pick<Reservation, 'id' | 'status' | 'assetId'>): string {
  return `${reservation.id}:${reservation.status}:${reservation.assetId}`
}

export function loadDismissedAlertKeys(userId?: number): Set<string> {
  if (typeof window === 'undefined' || userId === undefined) {
    return new Set()
  }
  try {
    const raw = window.localStorage.getItem(`${DISMISSED_STORAGE_PREFIX}:${userId}`)
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((item): item is string => typeof item === 'string'))
  } catch {
    return new Set()
  }
}

export function saveDismissedAlertKey(userId: number | undefined, key: string): void {
  if (typeof window === 'undefined' || userId === undefined) {
    return
  }
  try {
    const current = loadDismissedAlertKeys(userId)
    current.add(key)
    window.localStorage.setItem(`${DISMISSED_STORAGE_PREFIX}:${userId}`, JSON.stringify([...current]))
  } catch {
    // Ignore storage quota or private-mode restrictions; dismissal still applies for this session.
  }
}

/**
 * Selects undismissed bookings that were automatically moved to a substitute or force-cancelled
 * so My reservations can surface them clearly at the top of the page (5 Dec design review, F4).
 */
export function selectReassignmentAlerts(
  activeReservations: Reservation[],
  forceCancelledReservations: Reservation[],
  now: Date,
  dismissedKeys: Set<string>,
): Reservation[] {
  const cutoffMs = now.getTime() - RECENT_CANCEL_WINDOW_DAYS * 24 * 60 * 60 * 1000
  const byId = new Map<number, Reservation>()

  for (const r of activeReservations) {
    if (ACTIVE_STATUSES.includes(r.status) && r.originalAssetId !== null && r.originalAssetId !== r.assetId) {
      byId.set(r.id, r)
    }
  }

  for (const r of forceCancelledReservations) {
    if (r.status === 'FORCE_CANCELLED') {
      const endMs = parseCampusLocalDateTime(r.endTime).getTime()
      if (endMs >= cutoffMs) {
        byId.set(r.id, r)
      }
    }
  }

  return [...byId.values()]
    .filter((r) => !dismissedKeys.has(reassignmentAlertKey(r)))
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
}

export function formatMovedBookingMessage(
  reservation: Reservation,
  assetCache: Record<number, AssetSummary>,
): string {
  const origAsset = reservation.originalAssetId ? assetCache[reservation.originalAssetId] : undefined
  const currAsset = assetCache[reservation.assetId]
  const origName = origAsset?.name ?? (reservation.originalAssetId ? `unit #${reservation.originalAssetId}` : 'the original unit')
  const currName = currAsset?.name ?? `unit #${reservation.assetId}`
  const origReason = origAsset?.status === 'RETIRED' ? 'retired' : 'reported broken'
  const matchKind =
    origAsset && currAsset ? (origAsset.model === currAsset.model ? ', same model' : ', same category') : ''

  return `Your ${formatSlotDate(reservation.startTime)} ${formatSlotTime(reservation.startTime, reservation.endTime)} booking was moved from ${origName} (${origReason}) to ${currName}${matchKind}. Nothing to do.`
}

export function formatForceCancelledMessage(
  reservation: Reservation,
  assetCache: Record<number, AssetSummary>,
): string {
  const currAsset = assetCache[reservation.assetId]
  const assetName = currAsset?.name ?? `unit #${reservation.assetId}`
  return `Your ${formatSlotDate(reservation.startTime)} ${formatSlotTime(reservation.startTime, reservation.endTime)} booking for ${assetName} was cancelled because no same-model or same-category unit was free.`
}
