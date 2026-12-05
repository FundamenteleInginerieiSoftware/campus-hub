import { Badge, Button, Group, Stack, Text, Tooltip } from '@mantine/core'
import {
  IconAlertTriangle,
  IconArrowsExchange,
  IconClockPlus,
  IconPackage,
  IconQrcode,
  IconRepeat,
  IconUserShare,
} from '@tabler/icons-react'
import { Link } from 'react-router'
import {
  nowInBucharest,
  parseCampusLocalDateTime,
  type AssetSummary,
  type Reservation,
  type ReservationStatus,
} from '../../api/reservations.ts'
import type { Column } from '../PagedTable.tsx'
import ReturnFeedbackPrompt from '../ReturnFeedbackPrompt.tsx'
import {
  CHECKOUT_GRACE_MINUTES,
  CLOSE_MINUTES,
  MAX_DURATION_MINUTES,
  SLOT_STEP_MINUTES,
} from './bookingRules.ts'
import { computeBookAgainSlot, formatSlotDate, formatSlotTime } from './reservationFormatters.ts'
import type { ReservationModalState } from './useMyReservationsState.ts'

function statusColor(status: ReservationStatus): string {
  switch (status) {
    case 'CONFIRMED':
      // Match Matei's ReservationsDeskPage and pass AA contrast.
      return 'campus'
    case 'CHECKED_OUT':
      return 'teal'
    case 'RETURNED':
      return 'green'
    case 'OVERDUE':
      return 'red'
    case 'NO_SHOW':
      return 'red'
    case 'FORCE_CANCELLED':
      return 'orange'
    case 'CANCELLED':
    default:
      return 'gray'
  }
}

function statusLabel(status: ReservationStatus): string {
  switch (status) {
    case 'CONFIRMED':
      return 'Confirmed'
    case 'CHECKED_OUT':
      return 'Checked out'
    case 'RETURNED':
      return 'Returned'
    case 'OVERDUE':
      return 'Overdue'
    case 'NO_SHOW':
      return 'No-show'
    case 'FORCE_CANCELLED':
      return 'Auto-cancelled'
    case 'CANCELLED':
      return 'Cancelled'
    default:
      return status
  }
}

type BuildColumnsParams = {
  rows: Reservation[]
  assetCache: Record<number, AssetSummary>
  sameModelAlternatives: Record<number, AssetSummary | null>
  answeredFeedbackIds: Set<number> | null
  onFeedbackAnswered: (reservationId: number) => void
  onOpenModal: (modal: ReservationModalState) => void
}

export function getFirstCancellableBundleRowIds(rows: Reservation[]): Map<string, number> {
  // Show "Cancel bundle" only on the first cancellable row of each bundle on the current page.
  const firstCancellableBundleRowId = new Map<string, number>()
  const nowForBundleCheck = nowInBucharest()
  for (const row of rows) {
    if (
      row.bundleId &&
      row.status === 'CONFIRMED' &&
      nowForBundleCheck < parseCampusLocalDateTime(row.startTime) &&
      !firstCancellableBundleRowId.has(row.bundleId)
    ) {
      firstCancellableBundleRowId.set(row.bundleId, row.id)
    }
  }
  return firstCancellableBundleRowId
}

export function renderDateCell(r: Reservation) {
  return (
    <div>
      <Text fw={500}>{formatSlotDate(r.startTime)}</Text>
      <Text size="xs" c="dimmed">
        {formatSlotTime(r.startTime, r.endTime)}
      </Text>
    </div>
  )
}

export function renderEquipmentCell(r: Reservation, assetCache: Record<number, AssetSummary>) {
  const asset = assetCache[r.assetId]
  const origAsset = r.originalAssetId ? assetCache[r.originalAssetId] : null
  return (
    <div>
      <Text fw={600}>{asset?.name ?? `Asset #${r.assetId}`}</Text>
      {asset && (
        <Text size="xs" c="dimmed">
          {asset.model} · S/N {asset.serialNumber}
        </Text>
      )}
      {r.originalAssetId && (
        <Tooltip
          label={`Automatically moved to a working unit because ${origAsset?.name ?? `Asset #${r.originalAssetId}`} became unavailable.`}
        >
          <Badge size="xs" variant="outline" color="campus" leftSection={<IconArrowsExchange size={12} />} mt={4}>
            Moved from {origAsset?.name ?? `#${r.originalAssetId}`}
          </Badge>
        </Tooltip>
      )}
      {r.bundleId && (
        <Badge
          size="xs"
          variant="light"
          color="violet"
          leftSection={<IconPackage size={12} />}
          mt={4}
          style={{ display: 'block', maxWidth: 'fit-content' }}
        >
          Bundle booking
        </Badge>
      )}
    </div>
  )
}

export function renderStatusCell(r: Reservation) {
  const isForceCancelled = r.status === 'FORCE_CANCELLED'
  return (
    <div>
      <Badge
        color={statusColor(r.status)}
        variant="filled"
        styles={{ root: { flexShrink: 0, overflow: 'visible' }, label: { overflow: 'visible', textOverflow: 'clip' } }}
      >
        {statusLabel(r.status)}
      </Badge>
      {isForceCancelled && (
        <Tooltip label={r.cancelReason ?? 'Cancelled because no free substitute was available'}>
          <Badge
            size="xs"
            variant="light"
            color="orange"
            mt={4}
            style={{ display: 'block', maxWidth: 'fit-content' }}
          >
            Auto-cancelled
          </Badge>
        </Tooltip>
      )}
      {r.cancelReason && !isForceCancelled && (
        <Tooltip label={r.cancelReason}>
          <Text size="xs" c="dimmed" mt={2} maw={180} truncate>
            {r.cancelReason}
          </Text>
        </Tooltip>
      )}
    </div>
  )
}

export function renderActionsCell(
  r: Reservation,
  firstCancellableBundleRowId: Map<string, number>,
  assetCache: Record<number, AssetSummary>,
  sameModelAlternatives: Record<number, AssetSummary | null>,
  answeredFeedbackIds: Set<number> | null,
  onFeedbackAnswered: (reservationId: number) => void,
  onOpenModal: (modal: ReservationModalState) => void,
) {
  const now = nowInBucharest()
  const start = parseCampusLocalDateTime(r.startTime)
  const end = parseCampusLocalDateTime(r.endTime)
  const isBundleItem = Boolean(r.bundleId)
  const hasStartedInBucharest = now >= start
  const hasEndedInBucharest = now >= end
  const checkOutWindowClosed =
    r.status === 'CONFIRMED' && now.getTime() > start.getTime() + CHECKOUT_GRACE_MINUTES * 60 * 1000
  const startMins = start.getHours() * 60 + start.getMinutes()
  const endMins = end.getHours() * 60 + end.getMinutes()
  const maxExtendableEndMins = Math.min(startMins + MAX_DURATION_MINUTES, CLOSE_MINUTES)
  const hasExtensionRoom = endMins + SLOT_STEP_MINUTES <= maxExtendableEndMins

  const startsTodayInBucharest =
    start.getFullYear() === now.getFullYear() &&
    start.getMonth() === now.getMonth() &&
    start.getDate() === now.getDate()
  const canShowPickupPass = r.status === 'CONFIRMED' && startsTodayInBucharest
  const canCancel = r.status === 'CONFIRMED' && !hasStartedInBucharest
  const canCancelBundle =
    Boolean(r.bundleId) && canCancel && firstCancellableBundleRowId.get(r.bundleId!) === r.id
  const canExtend =
    (r.status === 'CONFIRMED' || r.status === 'CHECKED_OUT') &&
    !isBundleItem &&
    !hasEndedInBucharest &&
    !checkOutWindowClosed &&
    hasExtensionRoom
  const canTransfer = r.status === 'CONFIRMED' && !hasStartedInBucharest && !isBundleItem
  const isPastReservation =
    r.status === 'RETURNED' ||
    r.status === 'CANCELLED' ||
    r.status === 'FORCE_CANCELLED' ||
    r.status === 'NO_SHOW'
  const cachedAsset = assetCache[r.assetId]
  const assetName = cachedAsset?.name ?? `asset #${r.assetId}`
  const isUnderMaintenance = cachedAsset?.status === 'UNDER_MAINTENANCE'
  const sameModelAlt = isUnderMaintenance && cachedAsset ? sameModelAlternatives[cachedAsset.id] : null
  const canBookAgain = isPastReservation && cachedAsset !== undefined && cachedAsset.status !== 'RETIRED'
  const showReturnFeedback =
    r.status === 'RETURNED' && answeredFeedbackIds !== null && !answeredFeedbackIds.has(r.id)

  const actionButtons = (
    <Group gap="xs" wrap="wrap">
      {canShowPickupPass && (
        <Tooltip label="Open your rotating 6-digit code and QR pass for the lab desk">
          <Button
            component={Link}
            to="/pickup-pass"
            size="xs"
            variant="light"
            color="campus"
            aria-label={`Show pickup pass for ${assetName}`}
            leftSection={<IconQrcode size={14} />}
          >
            Show pickup pass
          </Button>
        </Tooltip>
      )}

      {canExtend && (
        <Tooltip label="Extend duration of this active reservation">
          <Button
            size="xs"
            variant="light"
            color="blue"
            aria-label={`Extend reservation for ${assetName}`}
            leftSection={<IconClockPlus size={14} />}
            onClick={() => onOpenModal({ kind: 'extend', reservation: r })}
          >
            Extend
          </Button>
        </Tooltip>
      )}

      {canTransfer && (
        <Tooltip label="Transfer this upcoming reservation to another student">
          <Button
            size="xs"
            variant="light"
            color="violet"
            aria-label={`Transfer reservation for ${assetName}`}
            leftSection={<IconUserShare size={14} />}
            onClick={() => onOpenModal({ kind: 'transfer', reservation: r })}
          >
            Transfer
          </Button>
        </Tooltip>
      )}

      {canCancel && (
        <Button
          size="xs"
          variant="light"
          color="red"
          aria-label={`Cancel reservation for ${assetName}`}
          onClick={() => onOpenModal({ kind: 'cancel', reservation: r })}
        >
          Cancel
        </Button>
      )}

      {canCancelBundle && r.bundleId && (
        <Tooltip label="Cancel all remaining confirmed items in this bundle">
          <Button
            size="xs"
            variant="outline"
            color="red"
            aria-label={`Cancel bundle for ${assetName}`}
            leftSection={<IconPackage size={14} />}
            onClick={() => onOpenModal({ kind: 'cancelBundle', bundleId: r.bundleId!, reservation: r })}
          >
            Cancel bundle
          </Button>
        </Tooltip>
      )}

      {canBookAgain && cachedAsset && (
        <Tooltip
          label={
            isUnderMaintenance
              ? 'This unit is being repaired'
              : 'Pre-fill this equipment at the same weekday and time next week'
          }
        >
          <span style={{ display: 'inline-block' }}>
            <Button
              size="xs"
              variant="light"
              color="campus"
              disabled={isUnderMaintenance}
              aria-label={`Book again for ${cachedAsset.name}`}
              leftSection={<IconRepeat size={14} />}
              onClick={() => {
                const slot = computeBookAgainSlot(r.startTime, r.endTime, now)
                onOpenModal({ kind: 'rebook', target: { asset: cachedAsset, ...slot } })
              }}
            >
              Book again
            </Button>
          </span>
        </Tooltip>
      )}

      {canBookAgain && isUnderMaintenance && sameModelAlt && (
        <Button
          size="xs"
          variant="light"
          color="teal"
          aria-label={`Book same-model unit ${sameModelAlt.name} instead`}
          leftSection={<IconRepeat size={14} />}
          styles={{
            root: { height: 'auto', minHeight: 30, paddingBlock: 4, maxWidth: '100%' },
            label: { whiteSpace: 'normal', textAlign: 'left' },
          }}
          onClick={() => {
            const slot = computeBookAgainSlot(r.startTime, r.endTime, now)
            onOpenModal({ kind: 'rebook', target: { asset: sameModelAlt, ...slot } })
          }}
        >
          Book {sameModelAlt.name} instead
        </Button>
      )}

      <Tooltip label="Report an issue or damage on this equipment">
        <Button
          component={Link}
          to={`/incidents?assetId=${r.assetId}`}
          size="xs"
          variant="subtle"
          color="yellow"
          aria-label={`Report a problem with ${assetName}`}
          leftSection={<IconAlertTriangle size={14} />}
        >
          Report
        </Button>
      </Tooltip>
    </Group>
  )

  const maintenanceNote =
    canBookAgain && isUnderMaintenance ? (
      <Text size="xs" c="dimmed">
        This unit is being repaired.
      </Text>
    ) : null

  if (!showReturnFeedback && !maintenanceNote) {
    return actionButtons
  }

  return (
    <Stack gap={6}>
      {actionButtons}
      {maintenanceNote}
      {showReturnFeedback && (
        <ReturnFeedbackPrompt reservationId={r.id} onAnswered={() => onFeedbackAnswered(r.id)} />
      )}
    </Stack>
  )
}

export function buildReservationColumns({
  rows,
  assetCache,
  sameModelAlternatives,
  answeredFeedbackIds,
  onFeedbackAnswered,
  onOpenModal,
}: BuildColumnsParams): Column<Reservation>[] {
  const firstCancellableBundleRowId = getFirstCancellableBundleRowIds(rows)

  return [
    { header: 'Date & Time', render: renderDateCell },
    { header: 'Equipment', render: (r) => renderEquipmentCell(r, assetCache) },
    { header: 'Status', render: renderStatusCell },
    {
      header: 'Actions',
      render: (r) =>
        renderActionsCell(
          r,
          firstCancellableBundleRowId,
          assetCache,
          sameModelAlternatives,
          answeredFeedbackIds,
          onFeedbackAnswered,
          onOpenModal,
        ),
    },
  ]
}
