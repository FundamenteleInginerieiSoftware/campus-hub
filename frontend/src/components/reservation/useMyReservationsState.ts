import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { fetchAnsweredReturnFeedback } from '../../api/incidents.ts'
import { subscribeLive } from '../../api/live.ts'
import {
  acceptTransfer,
  cancelWaitlistEntry,
  fetchAssetSummary,
  fetchMyReservations,
  fetchMyReservationSummary,
  fetchMyWaitlist,
  fetchPendingTransfers,
  rejectTransfer,
  type AssetSummary,
  type Reservation,
  type ReservationStatus,
  type ReservationSummary,
  type ReservationTransferResponse,
  type WaitlistEntry,
} from '../../api/reservations.ts'
import type { PageResponse } from '../../api/types.ts'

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
        const missingIds = [...new Set(entries.map((e) => e.assetId).filter((id) => !assetCacheRef.current[id]))]
        if (missingIds.length > 0) {
          const fetched = await Promise.all(missingIds.map((id) => fetchAssetSummary(id).catch(() => null)))
          if (!ignore) {
            const added: Record<number, AssetSummary> = {}
            for (const item of fetched) {
              if (item) added[item.id] = item
            }
            if (Object.keys(added).length > 0) {
              assetCacheRef.current = { ...assetCacheRef.current, ...added }
              setAssetCache((prev) => ({ ...prev, ...added }))
            }
          }
        }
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

        const neededAssetIds = [
          ...new Set(
            response.content
              .flatMap((r) => [r.assetId, r.originalAssetId])
              .filter((id): id is number => id !== null && id !== undefined && !assetCacheRef.current[id]),
          ),
        ]

        if (neededAssetIds.length > 0) {
          const fetched = await Promise.all(neededAssetIds.map((id) => fetchAssetSummary(id).catch(() => null)))
          if (!ignore) {
            const newEntries: Record<number, AssetSummary> = {}
            for (const item of fetched) {
              if (item) newEntries[item.id] = item
            }
            if (Object.keys(newEntries).length > 0) {
              assetCacheRef.current = { ...assetCacheRef.current, ...newEntries }
              setAssetCache((prev) => ({ ...prev, ...newEntries }))
            }
          }
        }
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
