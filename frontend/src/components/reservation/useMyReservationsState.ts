import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { searchAssets } from '../../api/catalog.ts'
import { fetchAnsweredReturnFeedback } from '../../api/incidents.ts'
import { subscribeLive } from '../../api/live.ts'
import {
  ACTIVE_STATUSES,
  acceptTransfer,
  cancelWaitlistEntry,
  fetchAssetSummary,
  fetchMyReservations,
  fetchMyReservationSummary,
  fetchMyWaitlist,
  fetchPendingTransfers,
  nowInBucharest,
  rejectTransfer,
  type AssetSummary,
  type Reservation,
  type ReservationStatus,
  type ReservationSummary,
  type ReservationTransferResponse,
  type WaitlistEntry,
} from '../../api/reservations.ts'
import type { PageResponse } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import {
  loadDismissedAlertKeys,
  reassignmentAlertKey,
  saveDismissedAlertKey,
  selectReassignmentAlerts,
} from './reassignmentAlerts.ts'

export type ReservationFilterTab = 'all' | 'active' | 'past'

export type RebookingTarget = {
  asset: AssetSummary
  day: string
  time: string
  durationMinutes: number
}

export type ReservationModalState =
  | { kind: 'cancel'; reservation: Reservation }
  | { kind: 'cancelBundle'; bundleId: string; reservation: Reservation }
  | { kind: 'extend'; reservation: Reservation }
  | { kind: 'transfer'; reservation: Reservation }
  | { kind: 'rebook'; target: RebookingTarget }
  | null

const INITIAL_SUMMARY: ReservationSummary = {
  activeCount: 0,
  completedCount: 0,
  reassignedCount: 0,
  bookingsThisMonth: 0,
  usedMinutes: 0,
  noShowCount: 0,
  topAssetId: null,
  topAssetName: null,
  topAssetCount: 0,
}

export function useMyReservationsState() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const [listState, setListState] = useState<{
    pageData: PageResponse<Reservation> | null
    pageNumber: number
    loading: boolean
    error: unknown
    filterTab: ReservationFilterTab
  }>({
    pageData: null,
    pageNumber: 0,
    loading: true,
    error: null,
    filterTab: 'all',
  })

  const [summary, setSummary] = useState<ReservationSummary>(INITIAL_SUMMARY)
  const [assetCache, setAssetCache] = useState<Record<number, AssetSummary>>({})
  const assetCacheRef = useRef<Record<number, AssetSummary>>({})
  const [sameModelAlternatives, setSameModelAlternatives] = useState<Record<number, AssetSummary | null>>({})
  const queriedAlternativeIdsRef = useRef<Set<number>>(new Set())
  const [reassignmentCandidates, setReassignmentCandidates] = useState<{
    active: Reservation[]
    forceCancelled: Reservation[]
  }>({ active: [], forceCancelled: [] })
  const [dismissedState, setDismissedState] = useState<{ userId: number | undefined; keys: Set<string> }>(() => ({
    userId: user?.id,
    keys: loadDismissedAlertKeys(user?.id),
  }))
  const dismissedKeys = useMemo(
    () => (dismissedState.userId === user?.id ? dismissedState.keys : loadDismissedAlertKeys(user?.id)),
    [dismissedState, user?.id],
  )
  const [answeredFeedbackIds, setAnsweredFeedbackIds] = useState<Set<number> | null>(null)
  // Keep in-session answers in a ref until tab/page/reload so ReturnFeedbackPrompt stays mounted
  // long enough to announce "Thanks for the feedback." via role="status" (#409, #469 P2-6).
  const sessionAnsweredFeedbackIdsRef = useRef<Set<number>>(new Set())
  const [reloadToken, setReloadToken] = useState(0)

  const [activeModal, setActiveModal] = useState<ReservationModalState>(null)

  const [feedback, setFeedback] = useState<{
    actionNotice: string | null
    pendingTransfers: ReservationTransferResponse[]
    transferRespondingId: number | null
    transferActionError: unknown
    waitlistEntries: WaitlistEntry[]
    waitlistCancellingId: number | null
    waitlistActionError: unknown
  }>(() => {
    const state = location.state as { bookedId?: number; bookedBundleId?: string; bundleItemCount?: number } | null
    let actionNotice: string | null = null
    if (state?.bookedId) {
      actionNotice = `Booking confirmed! Reservation #${state.bookedId} has been added to your upcoming bookings.`
    } else if (state?.bookedBundleId) {
      actionNotice = state.bundleItemCount
        ? `Bundle booking confirmed! ${state.bundleItemCount} items have been added to your upcoming bookings.`
        : 'Bundle booking confirmed! Your kit items have been added to your upcoming bookings.'
    }
    return {
      actionNotice,
      pendingTransfers: [],
      transferRespondingId: null,
      transferActionError: null,
      waitlistEntries: [],
      waitlistCancellingId: null,
      waitlistActionError: null,
    }
  })

  useEffect(() => {
    if (location.state) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
    }
  }, [location.pathname, location.search, location.state, navigate])

  async function cacheAssetsForIds(ids: (number | null | undefined)[], isCancelled: () => boolean) {
    const missing = [...new Set(ids.filter((id): id is number => id != null && !assetCacheRef.current[id]))]
    if (missing.length === 0) return
    const fetched = await Promise.all(missing.map((id) => fetchAssetSummary(id).catch(() => null)))
    if (isCancelled()) return
    const added: Record<number, AssetSummary> = {}
    for (const item of fetched) {
      if (item) added[item.id] = item
    }
    if (Object.keys(added).length > 0) {
      assetCacheRef.current = { ...assetCacheRef.current, ...added }
      setAssetCache((prev) => ({ ...prev, ...added }))
    }
  }

  function setActionNotice(notice: string | null) {
    setFeedback((prev) => ({
      ...prev,
      actionNotice: notice,
      transferActionError: notice ? null : prev.transferActionError,
      waitlistActionError: notice ? null : prev.waitlistActionError,
    }))
  }

  function reloadReservations() {
    setListState((prev) => ({ ...prev, error: null, loading: true }))
    setReloadToken((t) => t + 1)
  }

  // Subscribe to SSE live events so damage reassignments and waitlist promotions refresh rows in place.
  useEffect(() => {
    let refreshTimer: number | undefined
    const off = subscribeLive(() => {
      if (refreshTimer !== undefined) {
        window.clearTimeout(refreshTimer)
      }
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        setListState((prev) => ({ ...prev, error: null, loading: true }))
        setReloadToken((t) => t + 1)
      }, 250)
    })
    return () => {
      off()
      if (refreshTimer !== undefined) {
        window.clearTimeout(refreshTimer)
      }
    }
  }, [])

  useEffect(() => {
    let ignore = false
    fetchMyReservationSummary()
      .then((data) => {
        if (!ignore) setSummary(data)
      })
      .catch(() => {})

    fetchPendingTransfers()
      .then((transfers) => {
        if (!ignore) setFeedback((prev) => ({ ...prev, pendingTransfers: transfers }))
      })
      .catch(() => {})

    fetchMyWaitlist()
      .then(async (page) => {
        if (ignore) return
        const entries = page.content
        setFeedback((prev) => ({ ...prev, waitlistEntries: entries }))
        await cacheAssetsForIds(
          entries.map((e) => e.assetId),
          () => ignore,
        )
      })
      .catch(() => {})

    // Fetch moved active bookings and recent force-cancelled bookings for the top alerts (5 Dec design review, F4).
    // GET /reservations/me sorts startTime ASC, so if > 50 FORCE_CANCELLED exist, fetch the tail page(s) too.
    Promise.all([
      fetchMyReservations(0, 20, ACTIVE_STATUSES),
      fetchMyReservations(0, 50, ['FORCE_CANCELLED']),
    ])
      .then(async ([activePage, cancelledPage]) => {
        if (ignore) return
        const active = activePage.content
        let forceCancelled = cancelledPage.content
        if (cancelledPage.totalPages > 1) {
          const lastIdx = cancelledPage.totalPages - 1
          const [lastPage, prevPage] = await Promise.all([
            fetchMyReservations(lastIdx, 50, ['FORCE_CANCELLED']),
            cancelledPage.totalPages === 2
              ? Promise.resolve(cancelledPage)
              : fetchMyReservations(lastIdx - 1, 50, ['FORCE_CANCELLED']),
          ])
          if (ignore) return
          forceCancelled = [...prevPage.content, ...lastPage.content]
        }
        setReassignmentCandidates({ active, forceCancelled })
        await cacheAssetsForIds(
          [...active, ...forceCancelled].flatMap((r) => [r.assetId, r.originalAssetId]),
          () => ignore,
        )
      })
      .catch(() => {})

    // Load already-answered booking ids so RETURNED rows don't flash or re-ask (#409, #469 P2-6).
    fetchAnsweredReturnFeedback()
      .then((ids) => {
        if (ignore) return
        const next = new Set(ids)
        for (const id of sessionAnsweredFeedbackIdsRef.current) next.add(id)
        setAnsweredFeedbackIds(next)
      })
      .catch(() => {
        if (!ignore) setAnsweredFeedbackIds((prev) => prev ?? new Set())
      })

    return () => {
      ignore = true
    }
  }, [reloadToken])

  useEffect(() => {
    let ignore = false
    let steppingBack = false
    const statusFilter: ReservationStatus[] | undefined =
      listState.filterTab === 'active'
        ? ['CONFIRMED', 'CHECKED_OUT', 'OVERDUE']
        : listState.filterTab === 'past'
          ? ['RETURNED', 'CANCELLED', 'FORCE_CANCELLED', 'NO_SHOW']
          : undefined

    fetchMyReservations(listState.pageNumber, 10, statusFilter)
      .then(async (response) => {
        if (ignore) return
        if (response.content.length === 0 && response.totalPages > 0 && listState.pageNumber >= response.totalPages) {
          steppingBack = true
          setListState((prev) => ({ ...prev, pageNumber: response.totalPages - 1 }))
          return
        }
        setListState((prev) => ({ ...prev, error: null, pageData: response, loading: false }))

        await cacheAssetsForIds(
          response.content.flatMap((r) => [r.assetId, r.originalAssetId]),
          () => ignore,
        )
      })
      .catch((err) => {
        if (!ignore) setListState((prev) => ({ ...prev, error: err }))
      })
      .finally(() => {
        if (!ignore && !steppingBack) setListState((prev) => ({ ...prev, loading: false }))
      })

    return () => {
      ignore = true
    }
  }, [listState.pageNumber, listState.filterTab, reloadToken])

  // Look up a free same-model unit once per under-repair asset so "Book again" offers a 1-click alternative (F13).
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    const maintenanceAssets = Object.values(assetCache).filter(
      (a) => a.status === 'UNDER_MAINTENANCE' && !queriedAlternativeIdsRef.current.has(a.id),
    )
    if (maintenanceAssets.length === 0) return

    for (const target of maintenanceAssets) {
      queriedAlternativeIdsRef.current.add(target.id)
      searchAssets({ search: target.model, status: 'AVAILABLE', size: 10, sort: 'name,asc' })
        .then((page) => {
          if (!isMountedRef.current) return
          const match = page.content.find(
            (candidate) => candidate.id !== target.id && candidate.model === target.model && candidate.status === 'AVAILABLE',
          )
          setSameModelAlternatives((prev) => ({
            ...prev,
            [target.id]: match
              ? {
                  id: match.id,
                  categoryId: match.categoryId,
                  labRoomId: match.labRoomId,
                  name: match.name,
                  model: match.model,
                  serialNumber: match.serialNumber,
                  status: match.status,
                }
              : null,
          }))
        })
        .catch(() => {
          if (isMountedRef.current) {
            setSameModelAlternatives((prev) => ({ ...prev, [target.id]: null }))
          }
        })
    }
  }, [assetCache])

  const reassignmentAlerts = useMemo(
    () =>
      selectReassignmentAlerts(
        reassignmentCandidates.active,
        reassignmentCandidates.forceCancelled,
        nowInBucharest(),
        dismissedKeys,
      ),
    [reassignmentCandidates, dismissedKeys],
  )

  function dismissReassignmentAlert(reservation: Reservation) {
    const key = reassignmentAlertKey(reservation)
    saveDismissedAlertKey(user?.id, key)
    setDismissedState((prev) => {
      const base = prev.userId === user?.id ? prev.keys : loadDismissedAlertKeys(user?.id)
      const next = new Set(base)
      next.add(key)
      return { userId: user?.id, keys: next }
    })
  }

  function flushSessionAnsweredFeedback() {
    if (sessionAnsweredFeedbackIdsRef.current.size === 0) return
    setAnsweredFeedbackIds((prev) => {
      const next = new Set(prev ?? [])
      for (const id of sessionAnsweredFeedbackIdsRef.current) next.add(id)
      return next
    })
  }

  function markFeedbackAnswered(reservationId: number) {
    sessionAnsweredFeedbackIdsRef.current.add(reservationId)
  }

  function handleTabChange(val: string) {
    flushSessionAnsweredFeedback()
    setListState({
      filterTab: val as ReservationFilterTab,
      pageNumber: 0,
      pageData: null,
      error: null,
      loading: true,
    })
  }

  function handlePageChange(newPage: number) {
    if (newPage === listState.pageNumber) return
    flushSessionAnsweredFeedback()
    setListState((prev) => ({ ...prev, pageData: null, error: null, loading: true, pageNumber: newPage }))
  }

  async function handleAcceptTransfer(transferId: number) {
    setFeedback((prev) => ({ ...prev, transferRespondingId: transferId, transferActionError: null }))
    try {
      await acceptTransfer(transferId)
      setActionNotice('Transfer accepted! The reservation has been transferred to your upcoming bookings.')
      reloadReservations()
    } catch (err) {
      setFeedback((prev) => ({ ...prev, transferActionError: err }))
    } finally {
      setFeedback((prev) => ({ ...prev, transferRespondingId: null }))
    }
  }

  async function handleRejectTransfer(transferId: number) {
    setFeedback((prev) => ({ ...prev, transferRespondingId: transferId, transferActionError: null }))
    try {
      await rejectTransfer(transferId)
      setActionNotice('Transfer offer declined.')
      reloadReservations()
    } catch (err) {
      setFeedback((prev) => ({ ...prev, transferActionError: err }))
    } finally {
      setFeedback((prev) => ({ ...prev, transferRespondingId: null }))
    }
  }

  async function handleCancelWaitlist(entryId: number) {
    setFeedback((prev) => ({ ...prev, waitlistCancellingId: entryId, waitlistActionError: null }))
    try {
      await cancelWaitlistEntry(entryId)
      setActionNotice(`Waitlist entry #${entryId} cancelled.`)
      reloadReservations()
    } catch (err) {
      setFeedback((prev) => ({ ...prev, waitlistActionError: err }))
    } finally {
      setFeedback((prev) => ({ ...prev, waitlistCancellingId: null }))
    }
  }

  return {
    listState,
    summary,
    assetCache,
    sameModelAlternatives,
    reassignmentAlerts,
    dismissReassignmentAlert,
    answeredFeedbackIds,
    markFeedbackAnswered,
    activeModal,
    setActiveModal,
    feedback,
    setActionNotice,
    reloadReservations,
    handleTabChange,
    handlePageChange,
    handleAcceptTransfer,
    handleRejectTransfer,
    handleCancelWaitlist,
  }
}
