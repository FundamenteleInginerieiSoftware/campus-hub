import { ActionIcon, Alert, Anchor, Badge, Button, Group, SegmentedControl, Text, Tooltip } from '@mantine/core'
import { IconCheck, IconMail, IconPhoto, IconTool, IconUser, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { fetchAdminUser, type AdminUser } from '../api/adminUsers.ts'
import {
  fetchAdminIncidents,
  severityColor,
  SEVERITIES,
  startRepair,
  statusColor,
  statusLabel,
  takesOutOfUseAtOnce,
  type Incident,
  type IncidentStatus,
} from '../api/incidents.ts'
import { fetchAssetSummary, type AssetSummary } from '../api/reservations.ts'
import type { PageResponse } from '../api/types.ts'
import CloseIncidentModal from '../components/CloseIncidentModal.tsx'
import ContactUserModal from '../components/ContactUserModal.tsx'
import ErrorAlert from '../components/ErrorAlert.tsx'
import IncidentPhotoModal from '../components/IncidentPhotoModal.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PagedTable, { type Column } from '../components/PagedTable.tsx'
import { formatDateTime } from '../format/dates.ts'

const PAGE_SIZE = 10

// "ALL" means no status filter. OPEN first: that is what an admin has to look at.
type Filter = IncidentStatus | 'ALL'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_REPAIR', label: 'In repair' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
]

type Closing = { incident: Incident; outcome: 'resolve' | 'reject' }

/**
 * Incident queue (admin): every reported problem, filtered by status. Open and In repair come most urgent first
 * (the backend sorts: CRITICAL to LOW, then the oldest); the other tabs newest first. ?reporterId=N (the
 * "Reports" link on Users) shows only that user's reports, starting on "All".
 * OPEN → Start repair → IN_REPAIR → Resolve; OPEN or IN_REPAIR → Reject. RESOLVED and REJECTED are final.
 * The backend decides what happens to the equipment (back to AVAILABLE when no other incident is open).
 */
export default function IncidentQueuePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const reporterParam = Number(searchParams.get('reporterId'))
  // Anything that is not a positive whole number is ignored, so a typo shows the whole queue instead of a 400.
  const reporterId = Number.isInteger(reporterParam) && reporterParam > 0 ? reporterParam : null
  const [filter, setFilter] = useState<Filter>(reporterId !== null ? 'ALL' : 'OPEN')
  const [pageData, setPageData] = useState<PageResponse<Incident> | null>(null)
  const [pageNumber, setPageNumber] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)

  // Who and what, for the rows: the list itself only has ids. Cached across pages and filters.
  const [assets, setAssets] = useState<Record<number, AssetSummary>>({})
  const [users, setUsers] = useState<Record<number, AdminUser>>({})
  const assetsRef = useRef<Record<number, AssetSummary>>({})
  const usersRef = useRef<Record<number, AdminUser>>({})

  const [startingId, setStartingId] = useState<number | null>(null)
  const [closing, setClosing] = useState<Closing | null>(null)
  const [photoOf, setPhotoOf] = useState<number | null>(null)
  // The report whose "Contact" form is open (#432). Liviu's ContactUserModal sends
  // POST /api/v1/admin/notifications/users/{userId}: a live message, an e-mail in prod and a row in the inbox.
  const [contactFor, setContactFor] = useState<Incident | null>(null)

  useEffect(() => {
    let ignore = false
    // Set when this page came back empty and we move to the previous one: the next load ends the spinner.
    let movedBack = false
    fetchAdminIncidents(filter === 'ALL' ? null : filter, pageNumber, PAGE_SIZE, reporterId)
      .then(async (response) => {
        if (ignore) return
        // The last row of a later page was just moved to another status: go back one page.
        if (response.content.length === 0 && pageNumber > 0) {
          movedBack = true
          setPageNumber(pageNumber - 1)
          return
        }
        setError(null)
        setPageData(response)

        // A failed lookup only shows "#id" instead of the name; it is not an error for the page.
        const assetIds = [...new Set(response.content.map((i) => i.assetId))].filter((id) => !assetsRef.current[id])
        // The filtered reporter too, so the banner shows a name even when they have no report with this status.
        const reporterIds = response.content.map((i) => i.reportedById).concat(reporterId !== null ? [reporterId] : [])
        const userIds = [...new Set(reporterIds)].filter((id) => !usersRef.current[id])
        const [foundAssets, foundUsers] = await Promise.all([
          Promise.all(assetIds.map((id) => fetchAssetSummary(id).catch(() => null))),
          Promise.all(userIds.map((id) => fetchAdminUser(id).catch(() => null))),
        ])
        if (ignore) return
        // One merge per lookup instead of a new object per row.
        const newAssets = foundAssets.filter((a): a is AssetSummary => a !== null).map((a) => [a.id, a])
        const newUsers = foundUsers.filter((u): u is AdminUser => u !== null).map((u) => [u.id, u])
        // Everything already cached: no new state, so no extra render.
        if (newAssets.length > 0) {
          assetsRef.current = { ...assetsRef.current, ...Object.fromEntries(newAssets) }
          setAssets(assetsRef.current)
        }
        if (newUsers.length > 0) {
          usersRef.current = { ...usersRef.current, ...Object.fromEntries(newUsers) }
          setUsers(usersRef.current)
        }
      })
      .catch((err) => {
        if (!ignore) setError(err)
      })
      .finally(() => {
        if (!ignore && !movedBack) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [filter, pageNumber, reloadToken, reporterId])

  function reload() {
    setLoading(true)
    setReloadToken((t) => t + 1)
  }

  function handleFilterChange(value: string) {
    setFilter(value as Filter)
    setPageNumber(0)
    setPageData(null)
    setLoading(true)
    setNotice(null)
  }

  function clearReporter() {
    setSearchParams({}, { replace: true })
    setPageNumber(0)
    setPageData(null)
    setLoading(true)
    setNotice(null)
  }

  async function handleStartRepair(incident: Incident) {
    setStartingId(incident.id)
    setError(null)
    try {
      await startRepair(incident.id)
      setNotice(
        takesOutOfUseAtOnce(incident.severity)
          ? `Incident #${incident.id} is now in repair.`
          : `Incident #${incident.id} is now in repair. The equipment is out of use and its bookings are being moved.`,
      )
      reload()
    } catch (err) {
      setError(err)
    } finally {
      setStartingId(null)
    }
  }

  function handleClosed(updated: Incident) {
    setClosing(null)
    setNotice(
      `Incident #${updated.id} was ${updated.status === 'RESOLVED' ? 'resolved' : 'rejected'}. ` +
        'The equipment is available again unless another incident is still open on it.',
    )
    reload()
  }

  const columns: Column<Incident>[] = [
    {
      header: '#',
      render: (i) => (
        <Anchor component={Link} to={`/incidents/${i.id}`} size="sm" fw={500} aria-label={`Open incident #${i.id}`}>
          #{i.id}
        </Anchor>
      ),
    },
    {
      header: 'Equipment',
      render: (i) => {
        const asset = assets[i.assetId]
        return asset ? (
          <div>
            <Anchor component={Link} to={`/catalog/${asset.id}`} size="sm" fw={500}>
              {asset.name}
            </Anchor>
            <Text size="xs" c="dimmed">
              SN {asset.serialNumber}
            </Text>
          </div>
        ) : (
          `#${i.assetId}`
        )
      },
    },
    {
      header: 'Problem',
      render: (i) => (
        // The full text used to be only in a tooltip, which touch and keyboard users never see: now a visible link
        // opens the whole report (#467 item 14).
        <div>
          <Text size="sm" lineClamp={2} maw="36ch">
            {i.description}
          </Text>
          <Anchor
            component={Link}
            to={`/incidents/${i.id}`}
            size="xs"
            aria-label={`Read the full report of incident #${i.id}`}
          >
            Read full report
          </Anchor>
        </div>
      ),
    },
    {
      header: 'Severity',
      render: (i) => (
        <Badge color={severityColor(i.severity)} variant="light">
          {SEVERITIES.find((s) => s.value === i.severity)?.label ?? i.severity}
        </Badge>
      ),
    },
    // 5 Dec critique, F17: on the Open / In repair / … tabs every row has the tab's status, and the narrow column
    // cut the badge to "OP…" (at 1280 px too). The column shows only on "All", where it tells rows apart, and its
    // badge keeps its full width there.
    ...(filter === 'ALL'
      ? [
          {
            header: 'Status',
            render: (i: Incident) => (
              <Badge color={statusColor(i.status)} style={{ minWidth: 'max-content' }}>
                {statusLabel(i.status)}
              </Badge>
            ),
          },
        ]
      : []),
    {
      header: 'Reported',
      render: (i) => {
        const user = users[i.reportedById]
        return (
          <div>
            <Text size="sm">{formatDateTime(i.createdAt)}</Text>
            {user ? (
              <Tooltip label={user.email}>
                <Text size="xs" c="dimmed">
                  {user.fullName}
                </Text>
              </Tooltip>
            ) : (
              <Text size="xs" c="dimmed">
                user #{i.reportedById}
              </Text>
            )}
            {/* Same idea as the Contact button on Matei's Reservations desk: ask the reporter for details or tell
                them what happens next, without leaving the queue. The label starts with the visible word. */}
            <Button
              variant="subtle"
              size="compact-xs"
              px={0}
              leftSection={<IconMail size={14} />}
              aria-label={`Contact the reporter of report #${i.id}`}
              onClick={() => setContactFor(i)}
            >
              Contact
            </Button>
          </div>
        )
      },
    },
    {
      header: 'Photo',
      render: (i) =>
        i.hasPhoto ? (
          <Tooltip label="View photo">
            <ActionIcon variant="subtle" aria-label={`View photo of incident #${i.id}`} onClick={() => setPhotoOf(i.id)}>
              <IconPhoto size={18} />
            </ActionIcon>
          </Tooltip>
        ) : null,
    },
    {
      header: 'Action',
      render: (i) => {
        if (i.status === 'RESOLVED' || i.status === 'REJECTED') {
          return (
            <div>
              <Text size="sm">{formatDateTime(i.resolvedAt)}</Text>
              {i.resolutionNotes && (
                <Text size="xs" c="dimmed" lineClamp={2} maw="30ch">
                  {i.resolutionNotes}
                </Text>
              )}
            </div>
          )
        }
        return (
          <Group gap="xs" wrap="nowrap">
            {i.status === 'OPEN' && (
              <Tooltip
                label="Takes the equipment out of use now and moves its bookings"
                disabled={takesOutOfUseAtOnce(i.severity)}
              >
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconTool size={14} />}
                  loading={startingId === i.id}
                  onClick={() => handleStartRepair(i)}
                >
                  Start repair
                </Button>
              </Tooltip>
            )}
            <Button
              size="xs"
              variant="light"
              color="green"
              leftSection={<IconCheck size={14} />}
              // While Start repair is running for this row, a second action would only get a 409.
              disabled={startingId === i.id}
              onClick={() => setClosing({ incident: i, outcome: 'resolve' })}
            >
              Resolve
            </Button>
            <Button
              size="xs"
              variant="subtle"
              color="red"
              leftSection={<IconX size={14} />}
              disabled={startingId === i.id}
              onClick={() => setClosing({ incident: i, outcome: 'reject' })}
            >
              Reject
            </Button>
          </Group>
        )
      },
    },
  ]

  return (
    <>
      <PageHeader
        title="Incident queue"
        description="Reported problems, most urgent first (Critical to Low, then the oldest). High/Critical reports and repairs in progress keep the equipment out of use; Low/Medium stay in use until you start the repair. Closing the last one makes it available again."
      />

      {/* aria-label: without it a screen reader only says "radio group" (#467 item 17). */}
      <SegmentedControl
        aria-label="Filter incidents by status"
        data={FILTERS}
        value={filter}
        onChange={handleFilterChange}
        mb="md"
      />

      {reporterId !== null && (
        <Alert color="gray" icon={<IconUser size={18} />} mb="md">
          <Group justify="space-between" gap="xs">
            <Text size="sm">
              Showing only the reports by{' '}
              <Text span fw={600}>
                {users[reporterId]?.fullName ?? `user #${reporterId}`}
              </Text>
              .
            </Text>
            <Button size="xs" variant="subtle" color="gray" onClick={clearReporter}>
              Show all reporters
            </Button>
          </Group>
        </Alert>
      )}
      {notice && (
        <Alert color="green" icon={<IconCheck size={18} />} withCloseButton onClose={() => setNotice(null)} mb="md">
          {notice}
        </Alert>
      )}
      <ErrorAlert error={error} />

      <PagedTable
        page={pageData}
        columns={columns}
        rowKey={(i) => i.id}
        onPageChange={(next) => {
          // Mantine also calls this for the current page; without the guard loading would stay true.
          if (next === pageNumber) return
          setLoading(true)
          setPageNumber(next)
        }}
        loading={loading}
        emptyText={
          reporterId !== null
            ? 'No reports from this user with this status.'
            : filter === 'OPEN'
              ? 'No open incidents. Nothing to triage.'
              : 'No incidents with this status.'
        }
      />

      {closing && (
        <CloseIncidentModal
          incident={closing.incident}
          outcome={closing.outcome}
          onClose={() => setClosing(null)}
          onDone={handleClosed}
        />
      )}
      {photoOf !== null && <IncidentPhotoModal incidentId={photoOf} onClose={() => setPhotoOf(null)} />}
      {contactFor && (
        <ContactUserModal
          userId={contactFor.reportedById}
          recipientLabel={users[contactFor.reportedById]?.fullName ?? `user #${contactFor.reportedById}`}
          initialSubject={`About your report #${contactFor.id}`}
          onClose={() => setContactFor(null)}
          onSent={() => setNotice(`Message sent to the reporter of report #${contactFor.id}.`)}
        />
      )}
    </>
  )
}
