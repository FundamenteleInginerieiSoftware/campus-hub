import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client.ts'
import {
  createHold,
  releaseHold,
  type ReservationHoldResponse,
} from '../../api/reservations.ts'
import { HOLD_DURATION_SECONDS } from './bookingRules.ts'

export function isStaleHoldError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === 'HOLD_EXPIRED' ||
      err.code === 'INVALID_HOLD_STATUS_TRANSITION' ||
      err.code === 'HOLD_NOT_FOUND')
  )
}

export async function confirmSlotWithHoldRecovery<T>(params: {
  action: () => Promise<T>
  hasActiveHold: boolean
  onClearActiveHold: () => void
  onStaleHold: (expiredNotice: boolean) => void
  onError: (err: unknown) => void
}): Promise<T | null> {
  try {
    const result = await params.action()
    params.onClearActiveHold()
    return result
  } catch (err) {
    if (params.hasActiveHold && isStaleHoldError(err)) {
      // Hold expired right before confirm (RTT) or was consumed elsewhere; clear banner and refresh slot state.
      params.onClearActiveHold()
      params.onStaleHold(err instanceof ApiError && err.code === 'HOLD_EXPIRED')
    }
    params.onError(err)
    return null
  }
}

export async function releaseSlotHoldWithRecovery(params: {
  holdId: number
  releaseFn: (id: number) => Promise<unknown>
  onClearActiveHold: () => void
  onError: (err: unknown) => void
}): Promise<boolean> {
  try {
    await params.releaseFn(params.holdId)
    params.onClearActiveHold()
    return true
  } catch (err) {
    if (isStaleHoldError(err)) {
      // Hold already expired or was consumed in another tab; clear the banner instead of trapping the UI.
      params.onClearActiveHold()
      return true
    }
    params.onError(err)
    return false
  }
}

type UseSlotHoldParams = {
  assetId: number
  startIso: string
  endIso: string
}

/**
 * Manages the 1-minute slot hold lifecycle: acquire/release requests,
 * wall-clock deadline exposure, selection mismatch guard, and unmount cleanup.
 * The 1-second tick lives in HoldCountdown so the parent calendar grid does not re-render every second.
 */
export function useSlotHold({ assetId, startIso, endIso }: UseSlotHoldParams) {
  const [activeHold, setActiveHold] = useState<ReservationHoldResponse | null>(null)
  const [holdDeadline, setHoldDeadline] = useState<number>(0)
  const [holdLoading, setHoldLoading] = useState(false)
  const [holdError, setHoldError] = useState<unknown>(null)

  const activeHoldRef = useRef<ReservationHoldResponse | null>(null)
  const isMountedRef = useRef(true)
  const selectionRef = useRef({ assetId, startIso, endIso })

  useEffect(() => {
    activeHoldRef.current = activeHold
  }, [activeHold])

  useEffect(() => {
    selectionRef.current = { assetId, startIso, endIso }
  }, [assetId, startIso, endIso])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (activeHoldRef.current) {
        releaseHold(activeHoldRef.current.id).catch(() => {})
        activeHoldRef.current = null
      }
    }
  }, [])

  const clearActiveHold = useCallback(() => {
    activeHoldRef.current = null
    setActiveHold(null)
    setHoldDeadline(0)
  }, [])

  const clearHoldError = useCallback(() => {
    setHoldError(null)
  }, [])

  const discardActiveHold = useCallback(() => {
    if (activeHoldRef.current) {
      releaseHold(activeHoldRef.current.id).catch(() => {})
    }
    clearActiveHold()
    setHoldError(null)
  }, [clearActiveHold])

  async function handleAcquireHold() {
    setHoldLoading(true)
    setHoldError(null)
    const reqAssetId = assetId
    const reqStart = startIso
    const reqEnd = endIso
    try {
      const hold = await createHold({
        assetId: reqAssetId,
        startTime: reqStart,
        endTime: reqEnd,
      })
      if (!isMountedRef.current) {
        releaseHold(hold.id).catch(() => {})
        return
      }
      // Drop a hold if the server returned a different slot or the user moved on while in flight.
      const matchesServer =
        hold.assetId === reqAssetId &&
        new Date(hold.startTime).getTime() === new Date(reqStart).getTime() &&
        new Date(hold.endTime).getTime() === new Date(reqEnd).getTime()
      const matchesCurrentSelection =
        selectionRef.current.assetId === reqAssetId &&
        selectionRef.current.startIso === reqStart &&
        selectionRef.current.endIso === reqEnd

      if (!matchesServer || !matchesCurrentSelection) {
        releaseHold(hold.id).catch(() => {})
        if (!matchesServer) {
          setHoldError(new ApiError(0, 'HOLD_MISMATCH', 'The server held a different slot. Please try again.'))
        }
        return
      }
      const initialSeconds = hold.remainingSeconds > 0 ? hold.remainingSeconds : HOLD_DURATION_SECONDS
      activeHoldRef.current = hold
      setHoldDeadline(Date.now() + initialSeconds * 1000)
      setActiveHold(hold)
    } catch (err) {
      if (isMountedRef.current) {
        setHoldError(err)
      }
    } finally {
      if (isMountedRef.current) {
        setHoldLoading(false)
      }
    }
  }

  async function handleReleaseHold(): Promise<boolean> {
    if (!activeHold) return false
    setHoldLoading(true)
    try {
      return await releaseSlotHoldWithRecovery({
        holdId: activeHold.id,
        releaseFn: releaseHold,
        onClearActiveHold: clearActiveHold,
        onError: setHoldError,
      })
    } finally {
      setHoldLoading(false)
    }
  }

  return {
    activeHold,
    holdDeadline,
    holdLoading,
    holdError,
    handleAcquireHold,
    handleReleaseHold,
    discardActiveHold,
    clearActiveHold,
    clearHoldError,
  }
}
