import { Anchor, Badge, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core'
import { IconArrowRight } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { fetchAdminUser, type AdminUser } from '../api/adminUsers.ts'
import { fetchReassignmentLogs, type ReassignmentLog } from '../api/reassignments.ts'
import { fetchAssetSummary, type AssetSummary } from '../api/reservations.ts'
import { formatDateTime } from '../format/dates.ts'
import ErrorAlert from './ErrorAlert.tsx'

// One page is plenty for one incident: a unit rarely has more upcoming bookings than this in 14 days.
const MAX_ROWS = 50

type Props = {
  incidentId: number
  // Changes when the incident changes status (Start repair moves the bookings of a Low/Medium report), so the card
  // asks again instead of showing the list from before the repair started.
  refreshKey: string
}

/**
 * 5 Dec critique F40: on Incident details an admin could not see what the report did to other students. This card
 * lists the bookings Calin's reassignment engine moved or cancelled because of this incident
 * (GET /api/v1/admin/reassignments?incidentId=, #520). Admin only: the endpoint is under /api/v1/admin.
 */
export default function AffectedBookingsCard({ incidentId, refreshKey }: Props) {
  const [rows, setRows] = useState<ReassignmentLog[] | null>(null)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<unknown>(null)
  const [assets, setAssets] = useState<Record<number, AssetSummary>>({})
  const [users, setUsers] = useState<Record<number, AdminUser>>({})

  useEffect(() => {
    let ignore = false
    fetchReassignmentLogs(0, MAX_ROWS, { incidentId })
      .then(async (page) => {
        if (ignore) return
        setError(null)
        setRows(page.content)
        setTotal(page.totalElements)
        const assetIds = [
          ...new Set(page.content.flatMap((r) => (r.toAssetId ? [r.fromAssetId, r.toAssetId] : [r.fromAssetId]))),
        ]
        const userIds = [...new Set(page.content.flatMap((r) => (r.userId !== null ? [r.userId] : [])))]
        // A failed lookup only shows "#id"; it is not an error for the card.
        const [foundAssets, foundUsers] = await Promise.all([
          Promise.all(assetIds.map((id) => fetchAssetSummary(id).catch(() => null))),
          Promise.all(userIds.map((id) => fetchAdminUser(id).catch(() => null))),
        ])
        if (ignore) return
        setAssets(Object.fromEntries(foundAssets.filter((a): a is AssetSummary => a !== null).map((a) => [a.id, a])))
        setUsers(Object.fromEntries(foundUsers.filter((u): u is AdminUser => u !== null).map((u) => [u.id, u])))
      })
      .catch((err) => {
        if (!ignore) setError(err)
      })
    return () => {
      ignore = true
    }
  }, [incidentId, refreshKey])

  return (
    <Paper withBorder p="md" bg="var(--app-surface)">
      <Title order={2} size="h4" mb="sm">
        Affected bookings
      </Title>
      <ErrorAlert error={error} />
      {rows === null && error === null && <Loader size="sm" aria-label="Loading affected bookings" />}
      {rows !== null && rows.length === 0 && (
        <Text size="sm" c="dimmed">
          No bookings were moved or cancelled because of this report.
        </Text>
      )}
      {rows !== null && rows.length > 0 && (
        <Stack gap="sm">
          {rows.map((r) => (
            <div key={r.id}>
              <Group gap="xs" wrap="wrap">
                {r.outcome === 'REASSIGNED' ? <Badge color="green">Moved</Badge> : <Badge color="red">Cancelled</Badge>}
                {/* The desk filtered to the student (Matei's ?userId=, #518): there is no page for one booking. */}
                {r.userId !== null ? (
                  <Anchor component={Link} to={`/admin/reservations?userId=${r.userId}`} size="sm" fw={500}>
                    Booking #{r.reservationId} · {users[r.userId]?.fullName ?? `User #${r.userId}`}
                  </Anchor>
                ) : (
                  <Text size="sm" fw={500}>
                    Booking #{r.reservationId}
                  </Text>
                )}
              </Group>
              <Group gap={6} wrap="wrap" mt={2}>
                <Text size="sm">{assets[r.fromAssetId]?.name ?? `#${r.fromAssetId}`}</Text>
                {r.toAssetId !== null && (
                  <>
                    <IconArrowRight size={14} aria-label="moved to" />
                    <Text size="sm">{assets[r.toAssetId]?.name ?? `#${r.toAssetId}`}</Text>
                  </>
                )}
                <Text size="xs" c="dimmed">
                  · {formatDateTime(r.createdAt)}
                </Text>
              </Group>
            </div>
          ))}
          {total > rows.length && (
            <Text size="xs" c="dimmed">
              Showing the latest {rows.length} of {total}.{' '}
              <Anchor component={Link} to="/admin/reassignments" size="xs">
                See the reassignment log
              </Anchor>
            </Text>
          )}
        </Stack>
      )}
    </Paper>
  )
}
