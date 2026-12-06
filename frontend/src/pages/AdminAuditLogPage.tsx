import { Anchor, Badge, Button, Group, Paper, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconFilterOff, IconRefresh } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { searchAuditLogs, type AuditLogEntry } from '../api/audit.ts'
import type { PageResponse } from '../api/types.ts'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PagedTable, { type Column } from '../components/PagedTable.tsx'
import { formatDateTime } from '../format/dates.ts'

const PAGE_SIZE = 20

const ENTITY_TYPE_OPTIONS = [
  { value: 'ASSET', label: 'Asset (ASSET)' },
  { value: 'CATEGORY', label: 'Category (CATEGORY)' },
  { value: 'LAB_ROOM', label: 'Lab Room (LAB_ROOM)' },
  { value: 'Reservation', label: 'Reservation' },
  { value: 'ReservationBundle', label: 'Reservation Bundle (ReservationBundle)' },
  { value: 'ReservationHold', label: 'Reservation Hold (ReservationHold)' },
  { value: 'ReservationTransfer', label: 'Reservation Transfer (ReservationTransfer)' },
  { value: 'WaitlistEntry', label: 'Waitlist Entry (WaitlistEntry)' },
  { value: 'INCIDENT', label: 'Incident (INCIDENT)' },
  { value: 'USER', label: 'User (USER)' },
]

const ACTION_OPTIONS = [
  {
    group: 'Catalog & Inventory',
    items: [
      'ASSET_CREATED',
      'ASSET_UPDATED',
      'ASSET_RETIRED',
      'CATEGORY_CREATED',
      'CATEGORY_UPDATED',
      'CATEGORY_DELETED',
      'LAB_ROOM_CREATED',
      'LAB_ROOM_UPDATED',
      'LAB_ROOM_DELETED',
    ],
  },
  {
    group: 'Reservations & Reassignment',
    items: [
      'CREATE_RESERVATION',
      'CREATE_BUNDLE_RESERVATION',
      'EXTEND_RESERVATION',
      'CANCEL_RESERVATION',
      'CHECK_OUT_RESERVATION',
      'RETURN_RESERVATION',
      'HOLD_ACQUIRED',
      'HOLD_RELEASED',
      'TRANSFER_INITIATED',
      'TRANSFER_ACCEPTED',
      'TRANSFER_REJECTED',
      'TRANSFER_CANCELLED',
      'REASSIGN_RESERVATION',
      'FORCE_CANCEL_RESERVATION',
      'AUTO_NO_SHOW',
      'MARK_OVERDUE',
      'CALENDAR_FEED_CREATED',
      'CALENDAR_FEED_REVOKED',
      'JOIN_WAITLIST',
      'CANCEL_WAITLIST',
      'SKIP_WAITLIST_QUOTA_FULL',
      'PROMOTE_WAITLIST',
    ],
  },
  {
    group: 'Incidents',
    items: [
      'INCIDENT_REPORTED',
      'INCIDENT_REPAIR_STARTED',
      'INCIDENT_RESOLVED',
      'INCIDENT_REJECTED',
      'INCIDENT_PHOTO_ADDED',
      'INCIDENT_PHOTO_REPLACED',
    ],
  },
  {
    group: 'Users',
    items: [
      'USER_DISABLED',
      'USER_ENABLED',
      'USER_ROLE_CHANGED',
      'USER_PROFILE_UPDATED',
      'USER_SETTINGS_CHANGED',
      'USER_PASSWORD_CHANGED',
      'USER_PASSWORD_RESET_REQUESTED',
      'USER_PASSWORD_RESET',
      'PICKUP_PASS_VERIFIED',
    ],
  },
  {
    group: 'Notifications',
    items: ['ADMIN_MESSAGE_SENT'],
  },
]

// Human-readable action labels so badges never show raw SCREAMING_SNAKE_CASE codes (5 Dec design review F18).
const ACTION_LABELS: Record<string, string> = {
  ASSET_CREATED: 'Asset created',
  ASSET_UPDATED: 'Asset updated',
  ASSET_RETIRED: 'Asset retired',
  CATEGORY_CREATED: 'Category created',
  CATEGORY_UPDATED: 'Category updated',
  CATEGORY_DELETED: 'Category deleted',
  LAB_ROOM_CREATED: 'Lab room created',
  LAB_ROOM_UPDATED: 'Lab room updated',
  LAB_ROOM_DELETED: 'Lab room deleted',
  CREATE_RESERVATION: 'Booking created',
  CREATE_BUNDLE_RESERVATION: 'Bundle booked',
  EXTEND_RESERVATION: 'Booking extended',
  CANCEL_RESERVATION: 'Booking cancelled',
  CHECK_OUT_RESERVATION: 'Checked out',
  RETURN_RESERVATION: 'Returned',
  HOLD_ACQUIRED: 'Slot held',
  HOLD_RELEASED: 'Hold released',
  TRANSFER_INITIATED: 'Transfer requested',
  TRANSFER_ACCEPTED: 'Transfer accepted',
  TRANSFER_REJECTED: 'Transfer rejected',
  TRANSFER_CANCELLED: 'Transfer cancelled',
  REASSIGN_RESERVATION: 'Booking moved',
  FORCE_CANCEL_RESERVATION: 'Force-cancelled',
  AUTO_NO_SHOW: 'Auto no-show',
  MARK_OVERDUE: 'Marked overdue',
  CALENDAR_FEED_CREATED: 'Calendar link created',
  CALENDAR_FEED_REVOKED: 'Calendar link revoked',
  JOIN_WAITLIST: 'Joined waitlist',
  CANCEL_WAITLIST: 'Left waitlist',
  SKIP_WAITLIST_QUOTA_FULL: 'Waitlist skipped (quota)',
  PROMOTE_WAITLIST: 'Promoted from waitlist',
  INCIDENT_REPORTED: 'Incident reported',
  INCIDENT_REPAIR_STARTED: 'Repair started',
  INCIDENT_RESOLVED: 'Incident resolved',
  INCIDENT_REJECTED: 'Incident rejected',
  INCIDENT_PHOTO_ADDED: 'Photo added',
  INCIDENT_PHOTO_REPLACED: 'Photo replaced',
  USER_DISABLED: 'User disabled',
  USER_ENABLED: 'User enabled',
  USER_ROLE_CHANGED: 'Role changed',
  USER_PROFILE_UPDATED: 'Profile updated',
  USER_SETTINGS_CHANGED: 'Settings changed',
  USER_PASSWORD_CHANGED: 'Password changed',
  USER_PASSWORD_RESET_REQUESTED: 'Password reset requested',
  USER_PASSWORD_RESET: 'Password reset',
  PICKUP_PASS_VERIFIED: 'Pickup pass verified',
  ADMIN_MESSAGE_SENT: 'Admin message sent',
}

function formatActionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action]
  const words = action.toLowerCase().replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// Uses the shared app date format ("3 Dec 2026, 14:05:09") without timezone shifts (5 Dec design review F6).
function formatTimestamp(iso: string): string {
  const formatted = formatDateTime(iso)
  const timePart = iso.split('T')[1] ?? ''
  return timePart.length >= 8 ? `${formatted}:${timePart.slice(6, 8)}` : formatted
}

// Bug fixed (#468): Mantine light-variant green (~2.25:1), orange (~2.35:1), and red (~3.05:1)
// fail WCAG AA 4.5:1 on light surfaces. With theme.ts autoContrast + luminanceThreshold 0.179 (#473),
// filled badges pick black or white text at >= 4.58:1 in both light and dark modes; campus stays light.
const FILLED_ACTION_COLORS = new Set(['green', 'orange', 'red'])

function actionBadgeColor(action: string): string {
  if (
    action.endsWith('_CREATED') ||
    action.startsWith('CREATE_') ||
    action.endsWith('_RESOLVED') ||
    action.endsWith('_ENABLED') ||
    action.startsWith('RETURN_') ||
    action === 'TRANSFER_ACCEPTED'
  ) {
    return 'green'
  }
  if (
    action.endsWith('_RETIRED') ||
    action.endsWith('_DELETED') ||
    action.includes('CANCEL') ||
    action.endsWith('_OVERDUE') ||
    action.endsWith('_NO_SHOW') ||
    action.endsWith('_DISABLED') ||
    action.endsWith('_REJECTED') ||
    action.endsWith('_REVOKED') ||
    action === 'HOLD_RELEASED' ||
    action === 'TRANSFER_REJECTED'
  ) {
    return 'red'
  }
  if (
    action.endsWith('_UPDATED') ||
    action.startsWith('REASSIGN_') ||
    action.endsWith('_STARTED') ||
    action.endsWith('_CHANGED') ||
    action.startsWith('EXTEND_') ||
    action === 'HOLD_ACQUIRED' ||
    action === 'TRANSFER_INITIATED'
  ) {
    return 'orange'
  }
  return 'campus'
}

function parsePositiveId(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const num = Number(trimmed)
  return Number.isInteger(num) && num > 0 ? num : undefined
}

export default function AdminAuditLogPage() {
  const [entityType, setEntityType] = useState<string | null>(null)
  const [action, setAction] = useState<string | null>(null)
  const [actorIdInput, setActorIdInput] = useState('')
  const [entityIdInput, setEntityIdInput] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  // Debounce text inputs so typing an ID doesn't fire a query on every keystroke.
  const [debouncedActorId] = useDebouncedValue(actorIdInput, 300)
  const [debouncedEntityId] = useDebouncedValue(entityIdInput, 300)

  const [pageNumber, setPageNumber] = useState(0)
  const [pageData, setPageData] = useState<PageResponse<AuditLogEntry> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const hasActiveFilters =
    Boolean(entityType) ||
    Boolean(action) ||
    actorIdInput.trim() !== '' ||
    entityIdInput.trim() !== '' ||
    fromDate !== '' ||
    toDate !== ''

  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate)
  const actorIdInvalid = debouncedActorId.trim() !== '' && parsePositiveId(debouncedActorId) === undefined
  const entityIdInvalid = debouncedEntityId.trim() !== '' && parsePositiveId(debouncedEntityId) === undefined

  useEffect(() => {
    let ignore = false

    async function loadAuditLogs() {
      // Bug fixed (#468): invalid Actor ID / Entity ID previously skipped filtering and fetched all rows
      // underneath the red validation error. Guard them alongside dateRangeInvalid.
      if (dateRangeInvalid || actorIdInvalid || entityIdInvalid) {
        setPageData(null)
        setError(null)
        setLoading(false)
        return
      }

      setLoading(true)

      const actorId = parsePositiveId(debouncedActorId)
      const entityId = parsePositiveId(debouncedEntityId)
      // Convert YYYY-MM-DD date inputs to local ISO-8601 bounds without timezone offset.
      const fromIso = fromDate ? `${fromDate}T00:00:00` : undefined
      const toIso = toDate ? `${toDate}T23:59:59` : undefined

      try {
        const response = await searchAuditLogs({
          actorId,
          action: action ?? undefined,
          entityType: entityType ?? undefined,
          entityId,
          from: fromIso,
          to: toIso,
          page: pageNumber,
          size: PAGE_SIZE,
          sort: 'createdAt,desc',
        })
        if (!ignore) {
          setPageData(response)
          setError(null)
        }
      } catch (err: unknown) {
        if (!ignore) {
          setError(err)
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }

    void loadAuditLogs()

    return () => {
      ignore = true
    }
  }, [
    entityType,
    action,
    debouncedActorId,
    debouncedEntityId,
    fromDate,
    toDate,
    dateRangeInvalid,
    actorIdInvalid,
    entityIdInvalid,
    pageNumber,
    reloadToken,
  ])

  function handleResetFilters() {
    setEntityType(null)
    setAction(null)
    setActorIdInput('')
    setEntityIdInput('')
    setFromDate('')
    setToDate('')
    setPageNumber(0)
  }

  function handleRefresh() {
    setReloadToken((value) => value + 1)
  }

  const columns: Column<AuditLogEntry>[] = [
    {
      header: 'Time',
      render: (row) => (
        <Text size="sm" ff="monospace">
          {formatTimestamp(row.createdAt)}
        </Text>
      ),
    },
    {
      header: 'Action',
      render: (row) => {
        const color = actionBadgeColor(row.action)
        return (
          <Badge variant={FILLED_ACTION_COLORS.has(color) ? 'filled' : 'light'} color={color}>
            {formatActionLabel(row.action)}
          </Badge>
        )
      },
    },
    {
      header: 'Entity',
      render: (row) => {
        const label = row.entityId !== null ? `${row.entityType} #${row.entityId}` : row.entityType
        if (row.entityType === 'ASSET' && row.entityId !== null) {
          return (
            <Anchor component={Link} to={`/catalog/${row.entityId}`} size="sm" fw={500}>
              {label}
            </Anchor>
          )
        }
        if (row.entityType === 'INCIDENT' && row.entityId !== null) {
          return (
            <Anchor component={Link} to={`/incidents/${row.entityId}`} size="sm" fw={500}>
              {label}
            </Anchor>
          )
        }
        return (
          <Text size="sm" fw={500}>
            {label}
          </Text>
        )
      },
    },
    {
      header: 'Actor',
      render: (row) =>
        row.actorId !== null ? (
          <Text size="sm">User #{row.actorId}</Text>
        ) : (
          // Bug fixed (5 Dec design review P2): outline gray was 3.15:1 in light mode; light gray uses the themed token.
          <Badge variant="light" color="gray" size="sm">
            System job
          </Badge>
        ),
    },
    {
      header: 'Details',
      render: (row) => (
        <Text size="sm" c={row.details ? undefined : 'dimmed'}>
          {row.details ?? '—'}
        </Text>
      ),
    },
  ]

  return (
    <Stack gap="md">
      <PageHeader
        title="Audit log"
        description="System-wide trail of inventory changes, reservations, incident triage and user administration."
        actions={
          <Button variant="default" leftSection={<IconRefresh size={16} />} onClick={handleRefresh} loading={loading}>
            Refresh
          </Button>
        }
      />

      <ErrorAlert error={error} />

      <Paper withBorder p="md" bg="var(--app-surface)">
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm">
            <Select
              label="Entity type"
              placeholder="All entity types"
              data={ENTITY_TYPE_OPTIONS}
              value={entityType}
              onChange={(val) => {
                setEntityType(val)
                setPageNumber(0)
              }}
              clearable
              searchable
            />

            <Select
              label="Action"
              placeholder="All actions"
              data={ACTION_OPTIONS}
              value={action}
              onChange={(val) => {
                setAction(val)
                setPageNumber(0)
              }}
              clearable
              searchable
            />

            <Group grow gap="xs">
              <TextInput
                label="Actor ID"
                placeholder="e.g. 3"
                value={actorIdInput}
                onChange={(event) => {
                  setActorIdInput(event.currentTarget.value)
                  setPageNumber(0)
                }}
                error={
                  actorIdInput.trim() !== '' && parsePositiveId(actorIdInput) === undefined
                    ? 'Must be a positive number'
                    : undefined
                }
              />
              <TextInput
                label="Entity ID"
                placeholder="e.g. 1"
                value={entityIdInput}
                onChange={(event) => {
                  setEntityIdInput(event.currentTarget.value)
                  setPageNumber(0)
                }}
                error={
                  entityIdInput.trim() !== '' && parsePositiveId(entityIdInput) === undefined
                    ? 'Must be a positive number'
                    : undefined
                }
              />
            </Group>

            <TextInput
              label="From date"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.currentTarget.value)
                setPageNumber(0)
              }}
            />

            <TextInput
              label="To date"
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.currentTarget.value)
                setPageNumber(0)
              }}
              error={dateRangeInvalid ? 'To date must be on or after From date' : undefined}
            />

            <Group align="flex-end">
              <Button
                variant="subtle"
                color="gray"
                leftSection={<IconFilterOff size={16} />}
                onClick={handleResetFilters}
                disabled={!hasActiveFilters && pageNumber === 0}
              >
                Reset filters
              </Button>
            </Group>
          </SimpleGrid>
        </Stack>
      </Paper>

      <PagedTable
        page={pageData}
        columns={columns}
        rowKey={(row) => row.id}
        loading={loading}
        emptyText="No audit log entries match the selected filters."
        onPageChange={(nextPage) => setPageNumber(nextPage)}
      />
    </Stack>
  )
}
