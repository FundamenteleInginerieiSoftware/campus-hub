import { Alert, Badge, Button, Card, Group, Text, ThemeIcon, useComputedColorScheme } from '@mantine/core'
import { IconArrowsExchange, IconCheck, IconUser } from '@tabler/icons-react'
import type {
  AssetSummary,
  ReservationTransferResponse,
  WaitlistEntry,
  WaitlistStatus,
} from '../../api/reservations.ts'
import ErrorAlert from '../ErrorAlert.tsx'
import { formatSlotDate, formatSlotTime } from './reservationFormatters.ts'

const WAITLIST_BADGE_COLOR: Record<WaitlistStatus, string> = {
  WAITING: 'blue',
  PROMOTED: 'green',
  CANCELLED: 'gray',
  EXPIRED: 'gray',
  SKIPPED_QUOTA_FULL: 'orange',
}

type Props = {
  user?: { id?: number; fullName?: string | null; email?: string | null } | null
  actionNotice: string | null
  pendingTransfers: ReservationTransferResponse[]
  transferRespondingId: number | null
  transferActionError: unknown
  waitlistEntries: WaitlistEntry[]
  waitlistCancellingId: number | null
  waitlistActionError: unknown
  assetCache: Record<number, AssetSummary>
  onDismissNotice: () => void
  onAcceptTransfer: (transferId: number) => void
  onRejectTransfer: (transferId: number) => void
  onCancelWaitlist: (entryId: number) => void
}

export default function ReservationQueueBanners({
  user,
  actionNotice,
  pendingTransfers,
  transferRespondingId,
  transferActionError,
  waitlistEntries,
  waitlistCancellingId,
  waitlistActionError,
  assetCache,
  onDismissNotice,
  onAcceptTransfer,
  onRejectTransfer,
  onCancelWaitlist,
}: Props) {
  const isDark = useComputedColorScheme('light') === 'dark'

  return (
    <>
      {/* Student Identity Card for Transfers */}
      <Card withBorder radius="md" p="sm" mb="md" bg="var(--mantine-color-blue-light)">
        <Group justify="space-between" align="center" wrap="wrap">
          <Group gap="sm">
            <ThemeIcon color="campus" size="md" radius="xl" variant="filled">
              <IconUser size={16} />
            </ThemeIcon>
            <div>
              <Group gap="xs">
                <Text size="sm" fw={600}>
                  {user?.fullName ?? 'Student Account'}
                </Text>
                <Badge color="campus" size="sm" variant="filled">
                  Your Student ID: #{user?.id ?? '—'}
                </Badge>
              </Group>
              <Text size="xs" c="dimmed">
                {user?.email} • Classmates need your Student ID (<b>#{user?.id ?? '—'}</b>) to transfer an upcoming
                reservation to you.
              </Text>
            </div>
          </Group>
        </Group>
      </Card>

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
                Incoming Reservation Transfer Offer
              </Text>
              <Text size="xs">
                Student #{t.fromUserId} offered to transfer <b>Reservation #{t.reservationId}</b> to you. Accept to take
                ownership of this booking.
              </Text>
            </div>
            <Group gap="xs">
              <Button
                size="xs"
                color="teal"
                loading={transferRespondingId === t.id}
                onClick={() => onAcceptTransfer(t.id)}
              >
                Accept
              </Button>
              <Button
                size="xs"
                variant="default"
                disabled={transferRespondingId === t.id}
                onClick={() => onRejectTransfer(t.id)}
              >
                Decline
              </Button>
            </Group>
          </Group>
        </Alert>
      ))}

      {/* FIFO Waitlist Entries */}
      <ErrorAlert error={waitlistActionError} />
      {waitlistEntries.length > 0 && (
        <Card withBorder padding="sm" radius="md" bg="var(--app-surface)" mb="md">
          <Group justify="space-between" mb="xs">
            <Text size="sm" fw={700}>
              My Waitlist ({waitlistEntries.filter((w) => w.status === 'WAITING').length} waiting)
            </Text>
          </Group>
          {waitlistEntries.map((w) => {
            const assetName = assetCache[w.assetId]?.name ?? `Asset #${w.assetId}`
            return (
              <Group key={w.id} justify="space-between" wrap="wrap" py={4}>
                <Group gap="xs" wrap="wrap">
                  <Badge size="xs" color={WAITLIST_BADGE_COLOR[w.status]}>
                    {w.status}
                  </Badge>
                  <Text size="xs" fw={600}>
                    {assetName}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatSlotDate(w.startTime)} • {formatSlotTime(w.startTime, w.endTime)}
                  </Text>
                  {w.promotedReservationId && (
                    <Text size="xs" c={isDark ? 'teal.3' : 'teal.9'}>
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
  )
}
