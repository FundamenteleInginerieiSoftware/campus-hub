import {
  Badge,
  Button,
  Card,
  Center,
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
import { useDebouncedValue } from '@mantine/hooks'
import {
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
import { checkAvailability } from '../api/reservations.ts'
import type { PageResponse } from '../api/types.ts'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { DEFAULT_DURATION_MINUTES } from '../components/reservation/bookingRules.ts'
import { statusBadgeColor } from './catalog/assetStatus.ts'
import SlotAvailabilityBar from './catalog/SlotAvailabilityBar.tsx'
import { toSlotWindow } from './catalog/slotHelpers.ts'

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

    // Bug fixed (#230): the spinner turned on per keystroke, but no fetch ran when the debounced text didn't change.
    // Fix: the effect alone manages the loading spinner right when an API fetch begins.
    // Microtask avoids React cascading render / linter warning when updating state inside an effect.
    void Promise.resolve().then(() => {
      if (active) setLoading(true)
    })

    searchAssets({
      search: debouncedSearch.trim() || undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      labRoomId: labRoomId ? Number(labRoomId) : undefined,
      status: (status as AssetStatus) || undefined,
      page,
      size: 12,
      sort: 'name,asc',
    })
      .then((data) => {
        if (active) {
          setPageData(data)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) {
          setError(err)
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [debouncedSearch, categoryId, labRoomId, status, page])

  // Check slot availability via Calin's GET /api/v1/reservations/availability whenever a slot is active (#404).
  useEffect(() => {
    if (!slotDay || !slotStartTime) {
      void Promise.resolve().then(() => {
        setFreeAssetIds(null)
        setSlotError(null)
        setCheckingSlot(false)
      })
      return
    }

    const targetCategoryIds = categoryId
      ? [Number(categoryId)]
      : Array.from(new Set(pageData.content.map((a) => a.categoryId)))

    if (targetCategoryIds.length === 0) {
      void Promise.resolve().then(() => {
        setFreeAssetIds(new Set())
        setSlotError(null)
        setCheckingSlot(false)
      })
      return
    }

    let active = true
    const { startTime, endTime } = toSlotWindow({
      day: slotDay,
      startTime: slotStartTime,
      durationMinutes: slotDuration,
    })

    void Promise.resolve().then(() => {
      if (active) {
        setCheckingSlot(true)
        setFreeAssetIds(null)
        setSlotError(null)
      }
    })

    Promise.all(targetCategoryIds.map((cid) => checkAvailability({ categoryId: cid, startTime, endTime })))
      .then((responses) => {
        if (!active) return
        const merged = new Set<number>()
        for (const res of responses) {
          for (const id of res.availableAssetIds) {
            merged.add(id)
          }
        }
        setFreeAssetIds(merged)
      })
      .catch((err) => {
        if (active) {
          setSlotError(err)
          setFreeAssetIds(null)
        }
      })
      .finally(() => {
        if (active) setCheckingSlot(false)
      })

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
            <Button component={Link} to="/admin/inventory" variant="light" color="blue">
              Manage Inventory
            </Button>
          ) : undefined
        }
      />

      {error ? <ErrorAlert error={error} /> : null}
      {slotError ? <ErrorAlert error={slotError} /> : null}

      {/* Filter and Search Bar */}
      <Paper withBorder p="md" radius="md">
        <SimpleGrid cols={{ base: 1, sm: 2, md: isAdmin ? 5 : 4 }} spacing="sm">
          <TextInput
            placeholder="Search name, model, serial..."
            value={search}
            onChange={(e) => {
              setSearch(e.currentTarget.value)
              setPage(0)
            }}
            leftSection={<IconSearch size={16} />}
          />

          <Select
            placeholder="All Categories"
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
            placeholder="All Labs"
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
              placeholder="All Statuses"
              data={statusOptions}
              value={status}
              onChange={(val) => {
                setStatus(val)
                setPage(0)
              }}
              clearable
            />
          ) : null}

          <Button
            variant="subtle"
            color="gray"
            onClick={handleResetFilters}
            leftSection={<IconX size={16} />}
            disabled={!search && !categoryId && !labRoomId && !status && !slotDay}
          >
            Clear Filters
          </Button>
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
      </Paper>

      {/* Content Grid */}
      {loading ? (
        <Center py="xl">
          <Loader size="lg" />
        </Center>
      ) : (
        <>
          {displayedAssets.length === 0 ? (
            <Paper withBorder p="xl" ta="center" radius="md">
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
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      opacity: isRetired ? 0.6 : isMaintenance ? 0.85 : 1,
                    }}
                  >
                    <Stack gap="xs">
                      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                        <Badge variant="light" color="blue" size="sm" leftSection={<IconFolder size={12} />}>
                          {asset.categoryName}
                        </Badge>
                        <Group gap={4} wrap="wrap">
                          {isFreeInSlot !== null && !isMaintenance && !isRetired ? (
                            <Badge color={isFreeInSlot ? 'teal' : 'gray'} variant="light" size="sm">
                              {isFreeInSlot ? 'Free in slot' : 'Busy in slot'}
                            </Badge>
                          ) : null}
                          <Badge color={statusBadgeColor(asset.status)} variant="filled" size="sm">
                            {statusLabel(asset.status)}
                          </Badge>
                        </Group>
                      </Group>

                    <div>
                      <Text fw={600} size="md" lineClamp={1} title={asset.name}>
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
                          color="blue"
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
