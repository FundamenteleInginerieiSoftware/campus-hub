import { apiFetch } from './client.ts'
import type { PageResponse } from './types.ts'

// Shape of ReassignmentLogResponse.java (Calin's reassignment module, api-contract "Admin reassignments").
// incidentId is null when trigger is RETIRED (an admin retired the asset, #245 / #311).
export type ReassignmentLog = {
  id: number
  incidentId: number | null
  trigger: 'INCIDENT' | 'RETIRED'
  reservationId: number
  // The booking's owner (#520), looked up by the backend in one query per page. Null if the booking is gone.
  userId: number | null
  fromAssetId: number
  toAssetId: number | null
  outcome: 'REASSIGNED' | 'FORCE_CANCELLED'
  strategy: string | null
  createdAt: string
}

export type ReassignmentOutcome = ReassignmentLog['outcome']

export type ReassignmentLogFilters = {
  // Only the rows of one incident: the "Affected bookings" card on Incident details (5 Dec critique, F40).
  incidentId?: number | null
  // Only moved or only cancelled bookings: the Outcome filter of the Reassignment log (F41).
  outcome?: ReassignmentOutcome | null
}

/** Query string for GET /api/v1/admin/reassignments; filters left empty are not sent (the backend ANDs the rest). */
export function reassignmentLogQuery(page: number, size: number, filters: ReassignmentLogFilters = {}): string {
  const params = new URLSearchParams({ page: String(page), size: String(size) })
  if (filters.incidentId != null) {
    params.set('incidentId', String(filters.incidentId))
  }
  if (filters.outcome) {
    params.set('outcome', filters.outcome)
  }
  return params.toString()
}

/** Every automatic move or force-cancel, newest first, optionally filtered (GET /api/v1/admin/reassignments). */
export function fetchReassignmentLogs(page = 0, size = 20, filters: ReassignmentLogFilters = {}) {
  const query = reassignmentLogQuery(page, size, filters)
  return apiFetch<PageResponse<ReassignmentLog>>(`/api/v1/admin/reassignments?${query}`)
}

export type SimulateMaintenanceRequest = {
  assetId: number
  windowStart: string
  windowEnd: string
}

export type SimulatedBookingImpact = {
  reservationId: number
  userId: number
  startTime: string
  endTime: string
  outcome: 'REASSIGNED' | 'FORCE_CANCELLED'
  substituteAssetId: number | null
  substituteAssetName: string | null
  strategy: string | null
}

export type MaintenanceImpactResponse = {
  assetId: number
  assetName: string
  windowStart: string
  windowEnd: string
  totalAffected: number
  reassignedCount: number
  forceCancelledCount: number
  disruptionScore: number
  bookings: SimulatedBookingImpact[]
}

/** Dry-runs planned maintenance impact for an asset (POST /api/v1/admin/reassignments/simulate). */
export function simulateMaintenanceImpact(request: SimulateMaintenanceRequest) {
  return apiFetch<MaintenanceImpactResponse>('/api/v1/admin/reassignments/simulate', {
    method: 'POST',
    body: request,
  })
}
