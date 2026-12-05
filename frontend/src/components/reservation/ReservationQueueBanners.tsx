import { Alert, Badge, Button, Card, Group, Stack, Text, ThemeIcon } from '@mantine/core'
import { IconAlertTriangle, IconArrowsExchange, IconCheck, IconRepeat, IconUser } from '@tabler/icons-react'
import { Link } from 'react-router'
import {
  nowInBucharest,
  type AssetSummary,
  type Reservation,
  type ReservationTransferResponse,
  type WaitlistEntry,
  type WaitlistStatus,
} from '../../api/reservations.ts'
import ErrorAlert from '../ErrorAlert.tsx'
import { formatForceCancelledMessage, formatMovedBookingMessage } from './reassignmentAlerts.ts'
import { computeBookAgainSlot, formatSlotDate, formatSlotTime } from './reservationFormatters.ts'
import type { ReservationModalState } from './useMyReservationsState.ts'

const WAITLIST_BADGE_COLOR: Record<WaitlistStatus, string> = {
  WAITING: 'blue',
  PROMOTED: 'green',
  CANCELLED: 'gray',
  EXPIRED: 'gray',
  SKIPPED_QUOTA_FULL: 'orange',
}

const WAITLIST_STATUS_LABELS: Record<WaitlistStatus, string> = {
  WAITING: 'Waiting',
  PROMOTED: 'Promoted',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  SKIPPED_QUOTA_FULL: 'Quota full',
}

type Props = {
  section?: 'top' | 'bottom' | 'all'
  user?: { id?: number; fullName?: string | null; email?: string | null } | null
  reassignmentAlerts: Reservation[]
  onDismissReassignmentAlert: (reservation: Reservation) => void
  onOpenModal: (modal: ReservationModalState) => void
  actionNotice: string | null
  pendingTransfers: ReservationTransferResponse[]
  transferRespondingId: number | null
  transferActionError: unknown
  waitlistEntries: WaitlistEntry[]
  waitlistCancellingId: number | null
  waitlistActionError: unknown
  assetCache: Record<number, AssetSummary>
  sameModelAlternatives: Record<number, AssetSummary | null>
  onDismissNotice: () => void
  onAcceptTransfer: (transferId: number) => void
  onRejectTransfer: (transferId: number) => void
  onCancelWaitlist: (entryId: number) => void
}

export default function ReservationQueueBanners({
  section = 'all',
  user,
  reassignmentAlerts,
  onDismissReassignmentAlert,
  onOpenModal,
  actionNotice,
  pendingTransfers,
  transferRespondingId,
  transferActionError,
  waitlistEntries,
  waitlistCancellingId,
  waitlistActionError,
  assetCache,
  sameModelAlternatives,
  onDismissNotice,
  onAcceptTransfer,
  onRejectTransfer,
  onCancelWaitlist,
}: Props) {
  const showTop = section === 'all' || section === 'top'
  const showBottom = section === 'all' || section === 'bottom'

  // F43: hide expired/cancelled noise so "My waitlist" only lists waiting, promoted, or quota-blocked entries.
  const visibleWaitlistEntries = waitlistEntries.filter(
    (w) => w.status === 'WAITING' || w.status === 'PROMOTED' || w.status === 'SKIPPED_QUOTA_FULL',
  )
  const waitingCount = visibleWaitlistEntries.filter((w) => w.status === 'WAITING').length

  return (
    <>
      {showTop && (
        <>
          {/* F4: clear, dismissible alerts when a booking was moved or cancelled automatically. */}
          {reassignmentAlerts.map((r) => {
            const isCancelled = r.status === 'FORCE_CANCELLED'
            const cachedAsset = assetCache[r.assetId]
            const alt = cachedAsset ? sameModelAlternatives[cachedAsset.id] : null
            const bookableTarget =
              cachedAsset && cachedAsset.status === 'AVAILABLE' ? cachedAsset : alt ?? null

            return (
              <Alert
                key={`reassign-alert-${r.id}-${r.status}`}
                color={isCancelled ? 'orange' : 'blue'}
                icon={isCancelled ? <IconAlertTriangle size={18} /> : <IconArrowsExchange size={18} />}
                title={isCancelled ? 'Booking cancelled automatically' : 'Booking moved to a working unit'}
                withCloseButton
                closeButtonLabel={isCancelled ? 'Dismiss cancellation notice' : 'Dismiss moved booking notice'}
                onClose={() => onDismissReassignmentAlert(r)}
                mb="md"
              >
                <Stack gap="xs">
                  <Text size="sm">
                    {isCancelled
                      ? formatForceCancelledMessage(r, assetCache)
                      : formatMovedBookingMessage(r, assetCache)}
                  </Text>
                  {isCancelled && (
                    <Group gap="xs">
                      {bookableTarget ? (
                        <Button
                          size="xs"
                          variant="light"
                          color="campus"
                          leftSection={<IconRepeat size={14} />}
                          onClick={() => {
                            const slot = computeBookAgainSlot(r.startTime, r.endTime, nowInBucharest())
                            onOpenModal({ kind: 'rebook', target: { asset: bookableTarget, ...slot } })
                          }}
                        >
                          Book again
                        </Button>
                      ) : (
                        <Button
                          component={Link}
                          to={cachedAsset ? `/catalog?search=${encodeURIComponent(cachedAsset.model)}` : '/catalog'}
                          size="xs"
                          variant="light"
                          color="campus"
                          leftSection={<IconRepeat size={14} />}
                        >
                          Book again
                        </Button>
                      )}
                    </Group>
                  )}
                </Stack>
              </Alert>
            )
          })}

          {actionNotice && (
            <Alert color="green" icon={<IconCheck size={18} />} withCloseButton onClose={onDismissNotice} mb="md">
              {actionNotice}
            </Alert>
          )}

          {/* Incoming Reservation Transfer Offers */}
          <ErrorAlert error={transferActionError} />
          {pendingTransfers.map((t) => (
            <Alert key={t.id} color="blue" icon={<IconArrowsExchange size={18} />} withCloseButton={false} mb="md">
              <Group justify="space-between" wrap="wrap">
                <div>
                  <Text size="sm" fw={600}>
                    Incoming transfer offer
                  </Text>
                  <Text size="xs">
                    Account #{t.fromUserId} offered to pass <b>Reservation #{t.reservationId}</b> to you. Accept to take
                    ownership of this booking.
                  </Text>
                </div>
                <Group gap="xs">
                  <Button
                    size="xs"
                    color="teal"
                    loading={transferRespondingId === t.id}
                    disabled={transferRespondingId !== null && transferRespondingId !== t.id}
                    onClick={() => onAcceptTransfer(t.id)}
                  >
                    Accept
                  </Button>
                  <Button
                    size="xs"
                    variant="default"
                    disabled={transferRespondingId !== null}
                    onClick={() => onRejectTransfer(t.id)}
                  >
                    Decline
                  </Button>
                </Group>
              </Group>
            </Alert>
          ))}
        </>
      )}

      {showBottom && (
        <>
          {/* Student account card for transfers (F9: plain wording instead of ID jargon) */}
          <Card withBorder radius="md" p="sm" mb="md" bg="var(--mantine-color-blue-light)">
            <Group justify="space-between" align="center" wrap="wrap">
              <Group gap="sm">
                <ThemeIcon color="campus" size="md" radius="xl" variant="filled">
                  <IconUser size={16} />
                </ThemeIcon>
                <div>
                  <Group gap="xs">
                    <Text size="sm" fw={600}>
                      {user?.fullName ?? 'Student account'}
                    </Text>
                    <Badge color="campus" size="sm" variant="filled">
                      Account #{user?.id ?? '—'}
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed">
                    {user?.email} • Share account <b>#{user?.id ?? '—'}</b> with a classmate if they want to pass a
                    booking to you.
                  </Text>
                </div>
              </Group>
            </Group>
          </Card>

          {/* FIFO Waitlist Entries */}
          <ErrorAlert error={waitlistActionError} />
          {visibleWaitlistEntries.length > 0 && (
            <Card withBorder padding="sm" radius="md" bg="var(--app-surface)" mb="md">
              <Group justify="space-between" mb="xs">
                <Text size="sm" fw={700}>
                  My waitlist ({waitingCount} waiting)
                </Text>
              </Group>
              {visibleWaitlistEntries.map((w) => {
                const assetName = assetCache[w.assetId]?.name ?? `Asset #${w.assetId}`
                return (
                  <Group key={w.id} justify="space-between" wrap="wrap" py={4}>
                    <Group gap="xs" wrap="wrap">
                      <Badge size="xs" color={WAITLIST_BADGE_COLOR[w.status]}>
                        {WAITLIST_STATUS_LABELS[w.status] ?? w.status}
                      </Badge>
                      <Text size="xs" fw={600}>
                        {assetName}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {formatSlotDate(w.startTime)} • {formatSlotTime(w.startTime, w.endTime)}
                      </Text>
                      {w.promotedReservationId && (
                        <Text size="xs" c="var(--mantine-color-teal-light-color)">
                          → Reservation #{w.promotedReservationId}
                        </Text>
                      )}
                    </Group>
                    {w.status === 'WAITING' && (
                      <Button
                        size="xs"
                        variant="subtle"
                        color="red"
                        loading={waitlistCancellingId === w.id}
                        disabled={waitlistCancellingId !== null && waitlistCancellingId !== w.id}
                        onClick={() => onCancelWaitlist(w.id)}
                      >
                        Leave waitlist
                      </Button>
                    )}
                  </Group>
                )
              })}
            </Card>
          )}
        </>
      )}
    </>
  )
}
