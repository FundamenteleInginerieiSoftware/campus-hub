import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  ThemeIcon,
} from '@mantine/core'
import { IconAlertTriangle, IconArrowsExchange, IconCalendarTime, IconCheck, IconTool } from '@tabler/icons-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { searchAssets, type Asset } from '../api/catalog.ts'
import { formatCampusDateTime, takesOutOfUseAtOnce, type Incident } from '../api/incidents.ts'
import { simulateMaintenanceImpact, type MaintenanceImpactResponse } from '../api/reassignments.ts'
import { nowInBucharest } from '../api/reservations.ts'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ReportIncidentModal from '../components/ReportIncidentModal.tsx'
import {
  SIMULATOR_TIME_STEPS,
  buildSimulatorDateOptions,
  defaultSimulatorWindow,
  validateMaintenanceWindow,
} from './maintenanceSimulatorHelpers.ts'

const STRATEGY_LABELS: Record<string, string> = {
  SameModelStrategy: 'Same model',
  SameCategoryStrategy: 'Same category',
}

/**
 * Admin dashboard page for simulating planned maintenance impact (#58) without mutating bookings.
 */
export default function MaintenanceSimulatorPage() {
  // Lazy-initialize once on mount so nowInBucharest() / Intl.DateTimeFormat isn't recreated every render (#352 nit).
  const [today] = useState(() => nowInBucharest())
  const [initialDefaults] = useState(() => defaultSimulatorWindow(today))
  const dateOptions = useMemo(() => buildSimulatorDateOptions(today), [today])

  const [assets, setAssets] = useState<Asset[]>([])
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null)
  const [startDate, setStartDate] = useState<string | null>(initialDefaults.startDate)
  const [startTime, setStartTime] = useState<string | null>(initialDefaults.startTime)
  const [endDate, setEndDate] = useState<string | null>(initialDefaults.endDate)
  const [endTime, setEndTime] = useState<string | null>(initialDefaults.endTime)
  const [loadingAssets, setLoadingAssets] = useState(true)
  const [simulating, setSimulating] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [result, setResult] = useState<MaintenanceImpactResponse | null>(null)
  const [reportAssetId, setReportAssetId] = useState<number | null>(null)
  const [reportedNotice, setReportedNotice] = useState<{
    incidentId: number
    assetId: number
    assetName: string
    photoSaved: boolean
    tookOutOfUse: boolean
  } | null>(null)

  useEffect(() => {
    let ignore = false
    searchAssets({ status: 'AVAILABLE', size: 100, sort: 'name,asc' })
      .then((page) => {
        if (ignore) return
        setAssets(page.content)
      })
      .catch((err) => {
        if (!ignore) setError(err)
      })
      .finally(() => {
        if (!ignore) setLoadingAssets(false)
      })
    return () => {
      ignore = true
    }
  }, [])

  function resetSimulationState() {
    setResult(null)
    setError(null)
    setValidationError(null)
    setReportedNotice(null)
  }

  async function handleSimulate() {
    if (!selectedAssetId) return
    resetSimulationState()

    const checked = validateMaintenanceWindow(startDate, startTime, endDate, endTime)
    if (checked.error) {
      setValidationError(checked.error)
      return
    }

    setSimulating(true)
    try {
      const response = await simulateMaintenanceImpact({
        assetId: Number(selectedAssetId),
        windowStart: checked.startIso,
        windowEnd: checked.endIso,
      })
      setResult(response)
    } catch (err) {
      setError(err)
    } finally {
      setSimulating(false)
    }
  }

  function handleReported(incident: Incident, photoSaved: boolean) {
    const tookOutOfUse = takesOutOfUseAtOnce(incident.severity)
    const assetName =
      assets.find((a) => a.id === incident.assetId)?.name ??
      (incident.assetId === result?.assetId ? result.assetName : `Asset #${incident.assetId}`)
    setReportAssetId(null)
    setReportedNotice({
      incidentId: incident.id,
      assetId: incident.assetId,
      assetName,
      photoSaved,
      tookOutOfUse,
    })
    if (tookOutOfUse) {
      // Refresh available asset choices in the background so retired/damaged assets leave the selector.
      searchAssets({ status: 'AVAILABLE', size: 100, sort: 'name,asc' })
        .then((page) => setAssets(page.content))
        .catch(() => {
          // Keep current list if refresh fails; simulation result stays on screen for comparison.
        })
    }
  }

  return (
    <>
      <PageHeader
        title="Maintenance simulator"
        description="See which bookings would move if this unit is taken out for maintenance. Nothing is changed."
      />

      {validationError && (
        <Alert color="red" icon={<IconAlertTriangle size={18} />} mb="md">
          {validationError}
        </Alert>
      )}
      <ErrorAlert error={error} />

      <Card withBorder radius="md" p="md" bg="var(--app-surface)" mb="lg">
        <Stack gap="md">
          <SimpleGrid cols={{ base: 1, md: 3 }}>
            <Select
              label="Equipment unit"
              description="Available equipment units"
              placeholder={loadingAssets ? 'Loading equipment...' : 'Select unit'}
              searchable
              data={assets.map((a) => ({
                value: String(a.id),
                label: `${a.name} (${a.model} · ${a.labRoomCode})`,
              }))}
              value={selectedAssetId}
              onChange={(val) => {
                setSelectedAssetId(val)
                resetSimulationState()
              }}
              disabled={loadingAssets || simulating}
            />

            {/* F24: Mantine 24-hour date + time selects replace native datetime-local (which shows AM/PM in some browsers). */}
            <Group grow gap="xs" align="flex-end">
              <Select
                label="Start date"
                searchable
                data={dateOptions}
                value={startDate}
                onChange={(val) => {
                  setStartDate(val)
                  resetSimulationState()
                }}
                disabled={simulating}
              />
              <Select
                label="Start time (24 h)"
                searchable
                data={SIMULATOR_TIME_STEPS}
                value={startTime}
                onChange={(val) => {
                  setStartTime(val)
                  resetSimulationState()
                }}
                disabled={simulating}
              />
            </Group>

            <Group grow gap="xs" align="flex-end">
              <Select
                label="End date"
                searchable
                data={dateOptions}
                value={endDate}
                onChange={(val) => {
                  setEndDate(val)
                  resetSimulationState()
                }}
                disabled={simulating}
              />
              <Select
                label="End time (24 h)"
                searchable
                data={SIMULATOR_TIME_STEPS}
                value={endTime}
                onChange={(val) => {
                  setEndTime(val)
                  resetSimulationState()
                }}
                disabled={simulating}
              />
            </Group>
          </SimpleGrid>

          <Group justify="flex-end">
            <Button
              leftSection={<IconTool size={16} />}
              onClick={() => void handleSimulate()}
              loading={simulating}
              disabled={!selectedAssetId || !startDate || !startTime || !endDate || !endTime}
            >
              Simulate maintenance impact
            </Button>
          </Group>
        </Stack>
      </Card>

      {!result && !simulating && !error && !validationError && (
        <Card withBorder radius="md" p="md" bg="var(--app-surface)">
          <Text size="sm" c="dimmed">
            Select an equipment unit and maintenance window above to preview which upcoming bookings would move to a
            free substitute and which would be cancelled.
          </Text>
        </Card>
      )}

      {result && (
        <Stack gap="md">
          {reportedNotice && (
            <Alert
              color={reportedNotice.tookOutOfUse ? 'teal' : 'blue'}
              icon={<IconCheck size={18} />}
              withCloseButton
              onClose={() => setReportedNotice(null)}
            >
              <Text size="sm">
                Incident{' '}
                <Anchor component={Link} to={`/incidents/${reportedNotice.incidentId}`} fw={600}>
                  #{reportedNotice.incidentId}
                </Anchor>{' '}
                reported for <b>{reportedNotice.assetName}</b>
                {reportedNotice.photoSaved ? '' : ' (without photo)'}.{' '}
                {reportedNotice.tookOutOfUse
                  ? 'The equipment is now out of service and automatic reassignment has been triggered.'
                  : 'It stays in use until repair starts in the Incident queue.'}{' '}
                <Anchor component={Link} to="/admin/reassignments" fw={600}>
                  Compare in Reassignment log →
                </Anchor>
              </Text>
            </Alert>
          )}

          <Group justify="space-between" align="center" wrap="wrap">
            <Text size="sm" c="dimmed">
              Simulated window for <b>{result.assetName}</b>: {formatCampusDateTime(result.windowStart)} →{' '}
              {formatCampusDateTime(result.windowEnd)}
            </Text>
            <Button
              color="red"
              variant="light"
              size="xs"
              leftSection={<IconAlertTriangle size={14} />}
              disabled={reportedNotice?.assetId === result.assetId && reportedNotice.tookOutOfUse}
              onClick={() => setReportAssetId(result.assetId)}
            >
              Report a problem…
            </Button>
          </Group>

          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
            <Card withBorder padding="sm" radius="md" bg="var(--app-surface)">
              <Group justify="space-between">
                <div>
                  <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                    Affected bookings
                  </Text>
                  <Text fw={700} size="xl" mt={2}>
                    {result.totalAffected}
                  </Text>
                </div>
                <ThemeIcon size={36} radius="md" variant="light" color="blue">
                  <IconCalendarTime size={20} />
                </ThemeIcon>
              </Group>
            </Card>

            <Card withBorder padding="sm" radius="md" bg="var(--app-surface)">
              <Group justify="space-between">
                <div>
                  <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                    Auto-reassignable
                  </Text>
                  <Text fw={700} size="xl" mt={2}>
                    {result.reassignedCount}
                  </Text>
                </div>
                <ThemeIcon size={36} radius="md" variant="light" color="green">
                  <IconArrowsExchange size={20} />
                </ThemeIcon>
              </Group>
            </Card>

            <Card withBorder padding="sm" radius="md" bg="var(--app-surface)">
              <Group justify="space-between">
                <div>
                  <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                    Would force-cancel
                  </Text>
                  <Text fw={700} size="xl" mt={2}>
                    {result.forceCancelledCount}
                  </Text>
                </div>
                <ThemeIcon size={36} radius="md" variant="light" color="red">
                  <IconAlertTriangle size={20} />
                </ThemeIcon>
              </Group>
            </Card>

            <Card withBorder padding="sm" radius="md" bg="var(--app-surface)">
              <Group justify="space-between">
                <div>
                  <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                    Disruption score
                  </Text>
                  <Text fw={700} size="xl" mt={2}>
                    {result.disruptionScore}
                  </Text>
                </div>
                <ThemeIcon
                  size={36}
                  radius="md"
                  variant="light"
                  color={result.disruptionScore === 0 ? 'teal' : result.forceCancelledCount > 0 ? 'red' : 'orange'}
                >
                  {result.disruptionScore === 0 ? <IconCheck size={20} /> : <IconAlertTriangle size={20} />}
                </ThemeIcon>
              </Group>
            </Card>
          </SimpleGrid>

          {result.bookings.length === 0 ? (
            <Alert color="teal" icon={<IconCheck size={18} />}>
              No active upcoming reservations overlap this maintenance window for <b>{result.assetName}</b>.
            </Alert>
          ) : (
            <Card withBorder radius="md" p="md" bg="var(--app-surface)">
              <Text fw={700} size="sm" mb="sm">
                Simulated outcomes for {result.assetName}
              </Text>
              <Table.ScrollContainer minWidth={640}>
                <Table striped highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Booking</Table.Th>
                      <Table.Th>Student</Table.Th>
                      <Table.Th>Time window</Table.Th>
                      <Table.Th>Simulated outcome</Table.Th>
                      <Table.Th>Substitute unit</Table.Th>
                      <Table.Th>Strategy</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {result.bookings.map((b) => (
                      <Table.Tr key={b.reservationId}>
                        <Table.Td>#{b.reservationId}</Table.Td>
                        <Table.Td>Student #{b.userId}</Table.Td>
                        <Table.Td>
                          {formatCampusDateTime(b.startTime)} → {formatCampusDateTime(b.endTime)}
                        </Table.Td>
                        <Table.Td>
                          {b.outcome === 'REASSIGNED' ? (
                            <Badge color="green">Would move</Badge>
                          ) : (
                            <Badge color="red">Would cancel</Badge>
                          )}
                        </Table.Td>
                        <Table.Td>
                          {b.substituteAssetId ? (
                            <Anchor component={Link} to={`/catalog/${b.substituteAssetId}`} size="sm">
                              {b.substituteAssetName}
                            </Anchor>
                          ) : (
                            <Text size="xs" c="dimmed">
                              None free
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td>
                          {b.strategy ? (
                            <Badge variant="light" color="gray">
                              {STRATEGY_LABELS[b.strategy] ?? b.strategy}
                            </Badge>
                          ) : (
                            '—'
                          )}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </Card>
          )}
        </Stack>
      )}

      {reportAssetId !== null && (
        <ReportIncidentModal
          initialAssetId={reportAssetId}
          onClose={() => setReportAssetId(null)}
          onReported={handleReported}
        />
      )}
    </>
  )
}
