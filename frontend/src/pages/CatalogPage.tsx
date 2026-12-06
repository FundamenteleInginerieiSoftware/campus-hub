import {
  Badge,
  Button,
  Card,
  Center,
  Collapse,
  Group,
  Loader,
  Modal,
  Pagination,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks'
import {
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconCalendarPlus,
  IconCpu,
  IconDoor,
  IconFolder,
  IconSearch,
  IconX,
} from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../auth/useAuth.ts'
import CalendarBookingView from '../components/CalendarBookingView.tsx'
import {
  getCategories,
  getLabRooms,
  searchAssets,
  type Asset,
  type AssetStatus,
  type Category,
  type LabRoom,
} from '../api/catalog.ts'
import { checkAvailability, nowInBucharest } from '../api/reservations.ts'
import type { PageResponse } from '../api/types.ts'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { DEFAULT_DURATION_MINUTES } from '../components/reservation/bookingRules.ts'
import { statusBadgeColor } from './catalog/assetStatus.ts'
import SlotAvailabilityBar from './catalog/SlotAvailabilityBar.tsx'
import { buildStartTimeOptions, toSlotWindow } from './catalog/slotHelpers.ts'

// Accessible names for Mantine Pagination's icon-only arrow controls (axe button-name, WCAG 4.1.2, #468).
const PAGINATION_LABELS = {
  first: 'First page',
  previous: 'Previous page',
  next: 'Next page',
  last: 'Last page',
} as const

function statusLabel(status: AssetStatus): string {
  switch (status) {
    case 'AVAILABLE':
      return 'Available'
    case 'UNDER_MAINTENANCE':
      return 'Under Maintenance'
    case 'RETIRED':
      return 'Retired'
    default:
      return status
  }
}

export default function CatalogPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  // Matches ReservationsDeskPage: full-screen modals on 390 px phones so the calendar isn't cramped (#468).
  const isPhone = useMediaQuery('(max-width: 36em)')
  // Collapsible filter drawer on phones so equipment cards are visible above the fold (5 Dec design review F3).
  const [filtersOpened, setFiltersOpened] = useState(false)

  // Quick book modal state
  const [quickBookAsset, setQuickBookAsset] = useState<Asset | null>(null)

  // Data states
  const [categories, setCategories] = useState<Category[]>([])
  const [labRooms, setLabRooms] = useState<LabRoom[]>([])
  const [pageData, setPageData] = useState<PageResponse<Asset>>({
    content: [],
    page: 0,
    size: 12,
    totalElements: 0,
    totalPages: 0,
  })

  // Filter states
  const [search, setSearch] = useState('')
  const [debouncedSearch] = useDebouncedValue(search, 300)
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [labRoomId, setLabRoomId] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [page, setPage] = useState(0)

  // Optional "Free in this slot" filter states (#404)
  const [slotDay, setSlotDay] = useState<string | null>(null)
  const [slotStartTime, setSlotStartTime] = useState<string | null>(null)
  const [slotDuration, setSlotDuration] = useState<number>(DEFAULT_DURATION_MINUTES)
  const [onlyFree, setOnlyFree] = useState(true)
  const [freeAssetIds, setFreeAssetIds] = useState<Set<number> | null>(null)
  const [checkingSlot, setCheckingSlot] = useState(false)
  const [slotError, setSlotError] = useState<unknown | null>(null)

  // Loading & error states
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown | null>(null)

  // Load dropdown options once on mount
  useEffect(() => {
    Promise.all([getCategories(), getLabRooms()])
      .then(([cats, rooms]) => {
        setCategories(cats)
        setLabRooms(rooms)
      })
      .catch((err) => {
        setError(err)
      })
  }, [])

  // Fetch paginated equipment whenever filters or page changes
  useEffect(() => {
    let active = true

    async function loadAssets() {
      // Bug fixed (#230): the spinner turned on per keystroke, but no fetch ran when the debounced text didn't change.
      // Fix: the effect alone manages the loading spinner right when an API fetch begins.
      setLoading(true)

      try {
        const data = await searchAssets({
          search: debouncedSearch.trim() || undefined,
          categoryId: categoryId ? Number(categoryId) : undefined,
          labRoomId: labRoomId ? Number(labRoomId) : undefined,
          status: (status as AssetStatus) || undefined,
          page,
          size: 12,
          sort: 'name,asc',
        })
        if (active) {
          setPageData(data)
          setError(null)
        }
      } catch (err) {
        if (active) {
          setError(err)
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadAssets()

    return () => {
      active = false
    }
  }, [debouncedSearch, categoryId, labRoomId, status, page])

  // Check slot availability via Calin's GET /api/v1/reservations/availability whenever a slot is active (#404).
  useEffect(() => {
    let active = true

    async function loadSlotAvailability() {
      if (!slotDay || !slotStartTime) {
        setFreeAssetIds(null)
        setSlotError(null)
        setCheckingSlot(false)
        return
      }

      // Bug fixed (#468): if the chosen start time has elapsed while the page stayed open, clear it
      // instead of firing a 409 BOOKING_IN_PAST request while the Select renders blank.
      const validTimes = buildStartTimeOptions(slotDay, slotDuration, nowInBucharest())
      if (!validTimes.includes(slotStartTime)) {
        setSlotStartTime(null)
        setFreeAssetIds(null)
        setSlotError(null)
        setCheckingSlot(false)
        return
      }

      const targetCategoryIds = categoryId
        ? [Number(categoryId)]
        : Array.from(new Set(pageData.content.map((a) => a.categoryId)))

      if (targetCategoryIds.length === 0) {
        setFreeAssetIds(new Set())
        setSlotError(null)
        setCheckingSlot(false)
        return
      }

      const { startTime, endTime } = toSlotWindow({
        day: slotDay,
        startTime: slotStartTime,
        durationMinutes: slotDuration,
      })

      setCheckingSlot(true)
      setFreeAssetIds(null)
      setSlotError(null)

      try {
        const responses = await Promise.all(
          targetCategoryIds.map((cid) => checkAvailability({ categoryId: cid, startTime, endTime })),
        )
        if (!active) return
        const merged = new Set<number>()
        for (const res of responses) {
          for (const id of res.availableAssetIds) {
            merged.add(id)
          }
        }
        setFreeAssetIds(merged)
      } catch (err) {
        if (active) {
          setSlotError(err)
          setFreeAssetIds(null)
        }
      } finally {
        if (active) setCheckingSlot(false)
      }
    }

    void loadSlotAvailability()

    return () => {
      active = false
    }
  }, [slotDay, slotStartTime, slotDuration, categoryId, pageData.content])

  const handleClearSlot = () => {
    setSlotDay(null)
    setSlotStartTime(null)
    setSlotDuration(DEFAULT_DURATION_MINUTES)
    setFreeAssetIds(null)
    setSlotError(null)
  }

  const handleResetFilters = () => {
    setSearch('')
    setCategoryId(null)
    setLabRoomId(null)
    setStatus(null)
    setPage(0)
    handleClearSlot()
  }

  const slotActive = Boolean(slotDay && slotStartTime)
  const slotReady = slotActive && !checkingSlot && freeAssetIds !== null
  const activeFilterCount =
    (categoryId ? 1 : 0) + (labRoomId ? 1 : 0) + (status ? 1 : 0) + (slotDay ? 1 : 0)
  const hasAnyFilter = Boolean(search) || activeFilterCount > 0
  const displayedAssets =
    slotReady && onlyFree ? pageData.content.filter((a) => freeAssetIds.has(a.id)) : pageData.content
  const freeCountOnPage = slotReady ? pageData.content.filter((a) => freeAssetIds.has(a.id)).length : null

  const categoryOptions = categories.map((c) => ({
    value: String(c.id),
    label: c.name,
  }))

  const labRoomOptions = labRooms.map((r) => ({
    value: String(r.id),
    label: `${r.code} - ${r.name}`,
  }))

  const statusOptions = [
    { value: 'AVAILABLE', label: 'Available' },
    { value: 'UNDER_MAINTENANCE', label: 'Under Maintenance' },
    ...(isAdmin ? [{ value: 'RETIRED', label: 'Retired' }] : []),
  ]

  return (
    <Stack gap="lg">
      <PageHeader
        title="Equipment Catalog"
        description="Browse lab equipment, check real-time availability, and reserve time slots for your practical sessions."
        actions={
          isAdmin ? (
            <Button component={Link} to="/admin/inventory" variant="light" color="campus">
              Manage Inventory
            </Button>
          ) : undefined
        }
      />

      {error ? <ErrorAlert error={error} /> : null}
      {slotError ? <ErrorAlert error={slotError} /> : null}

      {/* Filter and Search Bar — visible labels instead of placeholder-only (WCAG 1.3.1/3.3.2, #468).
          On phones (< sm), extra filters collapse behind a toggle so equipment cards stay above the fold (F3). */}
      <Paper withBorder p="md" radius="md" bg="var(--app-surface)">
        {isPhone ? (
          <Group align="end" gap="xs" wrap="nowrap">
            <TextInput
              style={{ flex: 1 }}
              label="Search"
              placeholder="Search name, model, serial..."
              value={search}
              onChange={(e) => {
                setSearch(e.currentTarget.value)
                setPage(0)
              }}
              leftSection={<IconSearch size={16} />}
            />
            <Button
              variant={filtersOpened || activeFilterCount > 0 ? 'light' : 'default'}
              color="campus"
              leftSection={<IconAdjustmentsHorizontal size={16} />}
              onClick={() => setFiltersOpened((v) => !v)}
              aria-expanded={filtersOpened}
            >
              {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
            </Button>
          </Group>
        ) : null}

        <Collapse expanded={!isPhone || filtersOpened}>
          <SimpleGrid cols={{ base: 1, sm: 2, md: isAdmin ? 5 : 4 }} spacing="sm" mt={isPhone ? 'sm' : 0}>
            {!isPhone ? (
              <TextInput
                label="Search"
                placeholder="Search name, model, serial..."
                value={search}
                onChange={(e) => {
                  setSearch(e.currentTarget.value)
                  setPage(0)
                }}
                leftSection={<IconSearch size={16} />}
              />
            ) : null}

            <Select
              label="Category"
              placeholder="All categories"
              data={categoryOptions}
              value={categoryId}
              onChange={(val) => {
                setCategoryId(val)
                setPage(0)
              }}
              clearable
              searchable
            />

            <Select
              label="Lab room"
              placeholder="All labs"
              data={labRoomOptions}
              value={labRoomId}
              onChange={(val) => {
                setLabRoomId(val)
                setPage(0)
              }}
              clearable
              searchable
            />

            {isAdmin ? (
              <Select
                label="Status"
                placeholder="All statuses"
                data={statusOptions}
                value={status}
                onChange={(val) => {
                  setStatus(val)
                  setPage(0)
                }}
                clearable
              />
            ) : null}

            {hasAnyFilter ? (
              <Button
                variant="subtle"
                color="gray"
                style={{ alignSelf: 'end' }}
                onClick={handleResetFilters}
                leftSection={<IconX size={16} />}
              >
                Clear filters
              </Button>
            ) : null}
          </SimpleGrid>

          <SlotAvailabilityBar
            slotDay={slotDay}
            slotStartTime={slotStartTime}
            slotDuration={slotDuration}
            onlyFree={onlyFree}
            checking={checkingSlot}
            freeCountOnPage={freeCountOnPage}
            totalOnPage={pageData.content.length}
            onSlotDayChange={setSlotDay}
            onSlotStartTimeChange={setSlotStartTime}
            onSlotDurationChange={setSlotDuration}
            onOnlyFreeChange={setOnlyFree}
            onClearSlot={handleClearSlot}
          />
        </Collapse>
      </Paper>

      {/* Content Grid */}
      {loading ? (
        <Center py="xl">
          <Loader size="lg" />
        </Center>
      ) : (
        <>
          {displayedAssets.length === 0 ? (
            <Paper withBorder p="xl" ta="center" radius="md" bg="var(--app-surface)">
              <ThemeIcon size={48} radius="xl" color="gray" variant="light" mb="sm">
                <IconSearch size={24} />
              </ThemeIcon>
              <Text fw={600} size="lg">
                {slotReady && onlyFree && pageData.content.length > 0
                  ? 'No equipment free in this time slot'
                  : 'No equipment found'}
              </Text>
              <Text c="dimmed" size="sm" mt={4} mb="md">
                {slotReady && onlyFree && pageData.content.length > 0
                  ? 'Every matching unit on this page is busy or under maintenance during the chosen window. Try another time slot, turn off "Only free", or check another page.'
                  : 'No assets match your search criteria. Try clearing or relaxing the filters.'}
              </Text>
              <Group justify="center" gap="sm">
                {slotActive ? (
                  <Button variant="default" onClick={handleClearSlot}>
                    Clear Slot
                  </Button>
                ) : null}
                <Button variant="light" onClick={handleResetFilters}>
                  Reset Filters
                </Button>
              </Group>
            </Paper>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
              {displayedAssets.map((asset) => {
                const isMaintenance = asset.status === 'UNDER_MAINTENANCE'
                const isRetired = asset.status === 'RETIRED'
                const isFreeInSlot = slotReady ? freeAssetIds.has(asset.id) : null

                return (
                  <Card
                    key={asset.id}
                    withBorder
                    shadow="xs"
                    radius="md"
                    p="md"
                    bg="var(--app-surface)"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Stack gap="xs">
                      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                        <Badge variant="light" color="campus" size="sm" leftSection={<IconFolder size={12} />}>
                          {asset.categoryName}
                        </Badge>
                        <Group gap={4} wrap="wrap">
                          {isFreeInSlot !== null && !isMaintenance && !isRetired ? (
                            <Badge color={isFreeInSlot ? 'teal' : 'gray'} variant="light" size="sm">
                              {isFreeInSlot ? 'Free in slot' : 'Busy in slot'}
                            </Badge>
                          ) : null}
                          {/* Bug fixed (#468): filled teal failed 4.5:1 contrast; card/table status badges use light variant. */}
                          <Badge color={statusBadgeColor(asset.status)} variant="light" size="sm">
                            {statusLabel(asset.status)}
                          </Badge>
                        </Group>
                      </Group>

                    <div>
                      {/* Bug fixed (5 Dec design review P1): dropped card opacity (3.25:1 in dark mode); use c="dimmed" on retired titles instead. */}
                      <Text fw={600} size="md" lineClamp={1} title={asset.name} c={isRetired ? 'dimmed' : undefined}>
                        {asset.name}
                      </Text>
                      <Group gap={6} mt={2}>
                        <ThemeIcon size="xs" color="gray" variant="transparent">
                          <IconCpu size={12} />
                        </ThemeIcon>
                        <Text size="xs" c="dimmed">
                          Model: {asset.model}
                        </Text>
                      </Group>
                    </div>

                    <Group gap={6}>
                      <ThemeIcon size="xs" color="gray" variant="transparent">
                        <IconDoor size={12} />
                      </ThemeIcon>
                      <Text size="xs" c="dimmed">
                        {asset.labRoomCode} ({asset.labRoomName})
                      </Text>
                    </Group>

                    {asset.description ? (
                      <Text size="xs" c="dimmed" lineClamp={2} mt={4}>
                        {asset.description}
                      </Text>
                    ) : null}
                  </Stack>

                  <Group mt="md" justify="space-between" align="center">
                    <Text size="xs" c="dimmed">
                      S/N: {asset.serialNumber}
                    </Text>

                    {isMaintenance ? (
                      <Tooltip label="Currently undergoing repair, but details are viewable">
                        <Button
                          component={Link}
                          to={`/catalog/${asset.id}`}
                          variant="light"
                          color="yellow"
                          size="xs"
                          leftSection={<IconAlertTriangle size={14} />}
                        >
                          Under Repair
                        </Button>
                      </Tooltip>
                    ) : isRetired ? (
                      <Button component={Link} to={`/catalog/${asset.id}`} variant="subtle" color="gray" size="xs">
                        Retired
                      </Button>
                    ) : (
                      <Group gap={6}>
                        <Button
                          variant="light"
                          color="campus"
                          size="xs"
                          leftSection={<IconCalendarPlus size={14} />}
                          onClick={() => setQuickBookAsset(asset)}
                        >
                          Quick Book
                        </Button>
                        <Button component={Link} to={`/catalog/${asset.id}`} variant="subtle" color="teal" size="xs">
                          Details
                        </Button>
                      </Group>
                    )}
                  </Group>
                </Card>
              )
            })}
          </SimpleGrid>
          )}

          {pageData.totalPages > 1 ? (
            <Group justify="space-between" align="center" mt="md">
              <Text size="sm" c="dimmed">
                {slotReady && onlyFree
                  ? `Showing ${displayedAssets.length} free on this page (${pageData.totalElements} total matching)`
                  : `Showing ${displayedAssets.length} of ${pageData.totalElements} assets`}
              </Text>
              <Pagination
                total={pageData.totalPages}
                value={pageData.page + 1}
                onChange={(val) => setPage(val - 1)}
                getControlProps={(control) => ({ 'aria-label': PAGINATION_LABELS[control] })}
              />
            </Group>
          ) : null}
        </>
      )}

      {/* Quick Booking Modal directly on the catalog */}
      {quickBookAsset && (
        <Modal
          opened
          onClose={() => setQuickBookAsset(null)}
          title={
            <div>
              <Text fw={600} size="md">
                Quick Book — {quickBookAsset.name}
              </Text>
              <Text size="xs" c="dimmed">
                Model: {quickBookAsset.model} · Room: {quickBookAsset.labRoomCode} ({quickBookAsset.labRoomName})
              </Text>
            </div>
          }
          size="xl"
          centered
          fullScreen={isPhone}
        >
          <CalendarBookingView
            asset={{
              id: quickBookAsset.id,
              name: quickBookAsset.name,
              model: quickBookAsset.model,
              serialNumber: quickBookAsset.serialNumber,
              status: quickBookAsset.status,
              categoryId: quickBookAsset.categoryId,
              labRoomId: quickBookAsset.labRoomId,
            }}
            initialDay={slotActive ? (slotDay ?? undefined) : undefined}
            initialStartTime={slotActive ? (slotStartTime ?? undefined) : undefined}
            initialDurationMinutes={slotActive ? slotDuration : undefined}
            onBack={() => setQuickBookAsset(null)}
            onSuccess={(reservation) => {
              setQuickBookAsset(null)
              navigate('/reservations', { state: { bookedId: reservation.id } })
            }}
          />
        </Modal>
      )}
    </Stack>
  )
}
