import { Center, Group, Loader, Pagination, Paper, Stack, Text } from '@mantine/core'
import type { AssetSummary, Reservation } from '../../api/reservations.ts'
import type { PageResponse } from '../../api/types.ts'
import {
  getFirstCancellableBundleRowIds,
  renderActionsCell,
  renderDateCell,
  renderEquipmentCell,
  renderStatusCell,
} from './reservationColumns.tsx'
import type { ReservationModalState } from './useMyReservationsState.ts'

type Props = {
  page: PageResponse<Reservation> | null
  assetCache: Record<number, AssetSummary>
  sameModelAlternatives: Record<number, AssetSummary | null>
  answeredFeedbackIds: Set<number> | null
  onFeedbackAnswered: (reservationId: number) => void
  onOpenModal: (modal: ReservationModalState) => void
  onPageChange: (page: number) => void
  loading: boolean
  emptyText: string
}

const PAGINATION_LABELS = {
  first: 'First page',
  previous: 'Previous page',
  next: 'Next page',
  last: 'Last page',
} as const

/**
 * Stacked card layout below `sm` so phone users see bookings immediately without horizontal table scrolling (F2).
 */
export default function PhoneReservationList({
  page,
  assetCache,
  sameModelAlternatives,
  answeredFeedbackIds,
  onFeedbackAnswered,
  onOpenModal,
  onPageChange,
  loading,
  emptyText,
}: Props) {
  if (loading && !page) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  if (!page || page.content.length === 0) {
    return (
      <Text c="dimmed" ta="center" py="xl">
        {emptyText}
      </Text>
    )
  }

  const firstCancellableBundleRowId = getFirstCancellableBundleRowIds(page.content)

  return (
    <Stack gap="sm">
      {page.content.map((r) => (
        <Paper key={r.id} withBorder p="sm" radius="md" bg="var(--app-surface)">
          <Stack gap="xs">
            <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
              {renderDateCell(r)}
              <div style={{ textAlign: 'right' }}>{renderStatusCell(r)}</div>
            </Group>
            {renderEquipmentCell(r, assetCache)}
            {renderActionsCell(
              r,
              firstCancellableBundleRowId,
              assetCache,
              sameModelAlternatives,
              answeredFeedbackIds,
              onFeedbackAnswered,
              onOpenModal,
            )}
          </Stack>
        </Paper>
      ))}
      {page.totalPages > 1 && (
        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
          <Text size="sm" c="dimmed">
            {page.totalElements} in total
          </Text>
          <Pagination
            total={page.totalPages}
            value={page.page + 1}
            onChange={(value) => onPageChange(value - 1)}
            getControlProps={(control) => ({ 'aria-label': PAGINATION_LABELS[control] })}
          />
        </Group>
      )}
    </Stack>
  )
}
