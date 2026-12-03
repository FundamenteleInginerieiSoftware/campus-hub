import {
  ActionIcon,
  Badge,
  Button,
  Center,
  Divider,
  Group,
  Indicator,
  Loader,
  Popover,
  ScrollArea,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core'
import { IconBell, IconChecks } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { subscribeLive } from '../api/live.ts'
import {
  getMyNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  type SavedNotification,
} from '../api/notifications.ts'
import ErrorAlert from '../components/ErrorAlert.tsx'

const PAGE_SIZE = 15

// Backend sends local campus times without offset ("2026-12-03T14:05:19").
function formatCampusTimestamp(iso: string): string {
  const [datePart, timePart] = iso.split('T')
  if (!datePart) return iso
  const [year, month, day] = datePart.split('-')
  const hhmm = timePart ? timePart.slice(0, 5) : ''
  return `${day}.${month}.${year} ${hhmm}`.trim()
}

function nowIsoStamp(): string {
  return new Date().toISOString()
}

/**
 * Header notification bell with unread badge and saved inbox popover (#411).
 *
 * Mount once in `AppLayout.tsx` (owned by Stefania, just like `<LiveToasts />` in #345).
 * Listens to `subscribeLive` so incoming SSE notifications bump the unread count immediately
 * without polling, and persists read state via `GET /api/v1/notifications/me` and
 * `POST /api/v1/notifications/me/read-all`.
 */
export default function NotificationBell() {
  const [opened, setOpened] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [items, setItems] = useState<SavedNotification[]>([])
  const [page, setPage] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const openedRef = useRef(opened)
  useEffect(() => {
    openedRef.current = opened
  }, [opened])

  const loadPage = useCallback(async (targetPage: number, append: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const data = await getMyNotifications(targetPage, PAGE_SIZE)
      setItems((prev) => (append ? [...prev, ...data.content] : data.content))
      setPage(data.page)
      setTotalPages(data.totalPages)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  // Fetch initial unread count on mount and bump live whenever an SSE notification arrives.
  useEffect(() => {
    let active = true
    getUnreadNotificationCount()
      .then((res) => {
        if (active) setUnreadCount(res.unreadCount)
      })
      .catch(() => {
        // Keep badge at 0 if unread count check fails transiently.
      })

    const unsubscribe = subscribeLive(() => {
      if (!active) return
      setUnreadCount((prev) => prev + 1)
      if (openedRef.current) {
        void loadPage(0, false)
      }
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [loadPage])

  const handleToggle = () => {
    const next = !opened
    setOpened(next)
    if (next) {
      void loadPage(0, false)
    }
  }

  const handleMarkAllRead = async () => {
    setMarkingAll(true)
    setError(null)
    try {
      await markAllNotificationsRead()
      const nowIso = nowIsoStamp()
      setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })))
      setUnreadCount(0)
    } catch (err) {
      setError(err)
    } finally {
      setMarkingAll(false)
    }
  }

  const handleMarkOneRead = async (item: SavedNotification) => {
    if (item.readAt) return
    try {
      await markNotificationRead(item.id)
      const nowIso = nowIsoStamp()
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, readAt: nowIso } : n)))
      setUnreadCount((prev) => Math.max(0, prev - 1))
    } catch {
      // Ignore transient click error; user can retry or use "Mark all read".
    }
  }

  const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount)

  return (
    <Popover opened={opened} onChange={setOpened} width={360} position="bottom-end" shadow="md" withinPortal>
      <Popover.Target>
        <Indicator
          label={badgeLabel}
          size={18}
          color="red"
          disabled={unreadCount === 0}
          offset={4}
        >
          <ActionIcon
            variant="subtle"
            size="lg"
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
            onClick={handleToggle}
          >
            <IconBell size={20} />
          </ActionIcon>
        </Indicator>
      </Popover.Target>

      <Popover.Dropdown p="sm">
        <Group justify="space-between" align="center" mb="xs">
          <Group gap={6}>
            <Text fw={600} size="sm">
              Notifications
            </Text>
            {unreadCount > 0 ? (
              <Badge size="xs" color="red" variant="light">
                {unreadCount} unread
              </Badge>
            ) : null}
          </Group>

          <Button
            variant="subtle"
            size="compact-xs"
            leftSection={<IconChecks size={14} />}
            disabled={unreadCount === 0}
            loading={markingAll}
            onClick={handleMarkAllRead}
          >
            Mark all read
          </Button>
        </Group>

        <Divider mb="xs" />

        {error ? <ErrorAlert error={error} /> : null}

        {loading && items.length === 0 ? (
          <Center py="lg">
            <Loader size="sm" />
          </Center>
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed" ta="center" py="lg">
            No notifications yet.
          </Text>
        ) : (
          <ScrollArea.Autosize mah={360} offsetScrollbars>
            <Stack gap="xs">
              {items.map((item) => {
                const isUnread = item.readAt === null
                return (
                  <UnstyledButton
                    key={item.id}
                    onClick={() => void handleMarkOneRead(item)}
                    style={{
                      display: 'block',
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: isUnread ? 'var(--mantine-color-blue-light)' : 'transparent',
                      cursor: isUnread ? 'pointer' : 'default',
                    }}
                  >
                    <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
                      <Text size="sm" fw={isUnread ? 700 : 500} lineClamp={1}>
                        {item.subject}
                      </Text>
                      {isUnread ? (
                        <Badge size="xs" color="blue" variant="dot" style={{ flexShrink: 0 }}>
                          New
                        </Badge>
                      ) : null}
                    </Group>
                    <Text size="xs" c="dimmed" mt={2} style={{ whiteSpace: 'pre-wrap' }}>
                      {item.body}
                    </Text>
                    <Text size="xs" c="dimmed" mt={4} ta="right">
                      {formatCampusTimestamp(item.createdAt)}
                    </Text>
                  </UnstyledButton>
                )
              })}

              {page + 1 < totalPages ? (
                <Button
                  variant="subtle"
                  size="xs"
                  loading={loading}
                  onClick={() => void loadPage(page + 1, true)}
                >
                  Load older notifications
                </Button>
              ) : null}
            </Stack>
          </ScrollArea.Autosize>
        )}
      </Popover.Dropdown>
    </Popover>
  )
}
