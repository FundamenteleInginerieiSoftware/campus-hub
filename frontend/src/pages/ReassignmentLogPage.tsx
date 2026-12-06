import { Anchor, Badge, SegmentedControl, Text, Tooltip } from '@mantine/core'
import { IconArrowRight } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { fetchAdminUser, type AdminUser } from '../api/adminUsers.ts'
import { fetchReassignmentLogs, type ReassignmentLog, type ReassignmentOutcome } from '../api/reassignments.ts'
import { fetchAssetSummary, type AssetSummary } from '../api/reservations.ts'
import type { PageResponse } from '../api/types.ts'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PagedTable, { type Column } from '../components/PagedTable.tsx'
import { formatDateTime } from '../format/dates.ts'

const PAGE_SIZE = 20

// 5 Dec critique F41: "only the cancelled ones" is what an admin looks for after a bad day (those students lost a
// booking). "ALL" sends no outcome filter.
type OutcomeFilter = ReassignmentOutcome | 'ALL'
const OUTCOME_FILTERS: { value: OutcomeFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'REASSIGNED', label: 'Moved' },
  { value: 'FORCE_CANCELLED', label: 'Cancelled' },
]

// SameModelStrategy → "Same model". Unknown names are shown as they come.
const STRATEGY_LABELS: Record<string, string> = {
  SameModelStrategy: 'Same model',
  SameCategoryStrategy: 'Same category',
}

/**
 * Reassignment log (admin, #306): what the reassignment engine did after a HIGH/CRITICAL incident or a
 * retired asset. Each row is one booking: moved to a substitute, or cancelled when none was free.
 * The rows only have asset and user ids, so the names are looked up separately and cached (module boundaries).
 * F41: a Student column (the booking owner, #520) linking to the Reservations desk filtered to that student
 * (Matei's ?userId=, #518), and an Outcome filter.
 */
export default function ReassignmentLogPage() {
  const [pageData, setPageData] = useState<PageResponse<ReassignmentLog> | null>(null)
  const [pageNumber, setPageNumber] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [outcome, setOutcome] = useState<OutcomeFilter>('ALL')

  const [assets, setAssets] = useState<Record<number, AssetSummary>>({})
  const assetsRef = useRef<Record<number, AssetSummary>>({})
  const [users, setUsers] = useState<Record<number, AdminUser>>({})
  const usersRef = useRef<Record<number, AdminUser>>({})

  useEffect(() => {
    let ignore = false
    fetchReassignmentLogs(pageNumber, PAGE_SIZE, { outcome: outcome === 'ALL' ? null : outcome })
      .then(async (response) => {
        if (ignore) return
        setError(null)
        setPageData(response)

        const ids = response.content.flatMap((r) => (r.toAssetId ? [r.fromAssetId, r.toAssetId] : [r.fromAssetId]))
        const missing = [...new Set(ids)].filter((id) => !assetsRef.current[id])
        const userIds = response.content.flatMap((r) => (r.userId !== null ? [r.userId] : []))
        const missingUsers = [...new Set(userIds)].filter((id) => !usersRef.current[id])
        // A failed lookup only shows "#id"; it is not an error for the page.
        const [found, foundUsers] = await Promise.all([
          Promise.all(missing.map((id) => fetchAssetSummary(id).catch(() => null))),
          Promise.all(missingUsers.map((id) => fetchAdminUser(id).catch(() => null))),
        ])
        if (ignore) return
        const added = found.filter((a): a is AssetSummary => a !== null).map((a) => [a.id, a])
        if (added.length > 0) {
          assetsRef.current = { ...assetsRef.current, ...Object.fromEntries(added) }
          setAssets(assetsRef.current)
        }
        const addedUsers = foundUsers.filter((u): u is AdminUser => u !== null).map((u) => [u.id, u])
        if (addedUsers.length > 0) {
          usersRef.current = { ...usersRef.current, ...Object.fromEntries(addedUsers) }
          setUsers(usersRef.current)
        }
      })
      .catch((err) => {
        if (!ignore) setError(err)
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [pageNumber, outcome])

  function assetName(id: number) {
    const asset = assets[id]
    return asset ? (
      <Anchor component={Link} to={`/catalog/${id}`} size="sm">
        {asset.name}
      </Anchor>
    ) : (
      <Text size="sm">#{id}</Text>
    )
  }

  function handleOutcomeChange(value: string) {
    setOutcome(value as OutcomeFilter)
    setPageNumber(0)
    setPageData(null)
    setLoading(true)
  }

  // The booking and the student both open the Reservations desk filtered to that student: there is no page for a
  // single booking, and the desk shows all of theirs with check-out / return / contact.
  function deskLink(userId: number | null, label: string) {
    return userId !== null ? (
      <Anchor component={Link} to={`/admin/reservations?userId=${userId}`} size="sm">
        {label}
      </Anchor>
    ) : (
      <Text size="sm">{label}</Text>
    )
  }

  const columns: Column<ReassignmentLog>[] = [
    { header: 'When', render: (r) => formatDateTime(r.createdAt) },
    {
      header: 'Why',
      render: (r) =>
        r.trigger === 'RETIRED' ? (
          <Badge color="gray" variant="light">
            Asset retired
          </Badge>
        ) : (
          <Anchor component={Link} to={`/incidents/${r.incidentId}`} size="sm">
            Incident #{r.incidentId}
          </Anchor>
        ),
    },
    { header: 'Booking', render: (r) => deskLink(r.userId, `#${r.reservationId}`) },
    {
      header: 'Student',
      render: (r) =>
        r.userId === null ? (
          <Text size="sm" c="dimmed">
            –
          </Text>
        ) : (
          deskLink(r.userId, users[r.userId]?.fullName ?? `User #${r.userId}`)
        ),
    },
    {
      header: 'Equipment',
      render: (r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {assetName(r.fromAssetId)}
          {r.toAssetId !== null && (
            <>
              <IconArrowRight size={14} aria-label="moved to" />
              {assetName(r.toAssetId)}
            </>
          )}
        </div>
      ),
    },
    {
      header: 'Outcome',
      render: (r) =>
        r.outcome === 'REASSIGNED' ? (
          <Badge color="green">Moved</Badge>
        ) : (
          <Tooltip label="No free substitute: the booking was cancelled and the student was told">
            <Badge color="red">Cancelled</Badge>
          </Tooltip>
        ),
    },
    {
      header: 'Matched by',
      render: (r) =>
        r.strategy ? (
          <Text size="sm">{STRATEGY_LABELS[r.strategy] ?? r.strategy}</Text>
        ) : (
          <Text size="sm" c="dimmed">
            –
          </Text>
        ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Reassignment log"
        description="What happened to bookings automatically when equipment broke (High/Critical incident or repair started) or was retired: moved to a free substitute, or cancelled when none was free."
      />
      <SegmentedControl
        aria-label="Filter by outcome"
        data={OUTCOME_FILTERS}
        value={outcome}
        onChange={handleOutcomeChange}
        mb="md"
      />
      <ErrorAlert error={error} />
      <PagedTable
        page={pageData}
        columns={columns}
        rowKey={(r) => r.id}
        onPageChange={(next) => {
          if (next === pageNumber) return
          setLoading(true)
          setPageNumber(next)
        }}
        loading={loading}
        emptyText={
          outcome === 'ALL'
            ? 'No bookings have been moved or cancelled automatically yet.'
            : outcome === 'REASSIGNED'
              ? 'No booking has been moved yet.'
              : 'No booking has been cancelled. Every affected booking found a substitute.'
        }
      />
    </>
  )
}
