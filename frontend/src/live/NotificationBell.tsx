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
  const requestSeqRef = useRef(0)
  // Bug fixed (#468): monotonic sequence prevents a slow getUnreadNotificationCount() response from
  // resurrecting a stale unread badge after "Mark all read", "Mark one read", or a live SSE bump.
  const unreadSeqRef = useRef(0)
  const markingIdsRef = useRef(new Set<number>())
  useEffect(() => {
    openedRef.current = opened
  }, [opened])

  const loadPage = useCallback(async (targetPage: number, append: boolean) => {
    const seq = ++requestSeqRef.current
    setLoading(true)
    setError(null)
    try {
      const data = await getMyNotifications(targetPage, PAGE_SIZE)
      if (seq !== requestSeqRef.current) return
      setItems((prev) => {
        if (!append) return data.content
        const seen = new Set(prev.map((n) => n.id))
        return [...prev, ...data.content.filter((n) => !seen.has(n.id))]
      })
      setPage(data.page)
      setTotalPages(data.totalPages)
    } catch (err) {
      if (seq === requestSeqRef.current) {
        setError(err)
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false)
      }
    }
  }, [])

  // Fetch initial unread count on mount and bump live whenever an SSE notification arrives.
  useEffect(() => {
    let active = true
    const mountSeq = ++unreadSeqRef.current
    getUnreadNotificationCount()
      .then((res) => {
        if (active && mountSeq === unreadSeqRef.current) setUnreadCount(res.unreadCount)
      })
      .catch(() => {
        // Keep badge at 0 if unread count check fails transiently.
      })

    const unsubscribe = subscribeLive(() => {
      if (!active) return
      unreadSeqRef.current += 1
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
      const seq = ++unreadSeqRef.current
      getUnreadNotificationCount()
        .then((res) => {
          if (seq === unreadSeqRef.current) setUnreadCount(res.unreadCount)
        })
        .catch(() => {
          // Keep current badge count if refresh fails transiently.
        })
    }
  }

  const handleMarkAllRead = async () => {
    setMarkingAll(true)
    setError(null)
    try {
      await markAllNotificationsRead()
      unreadSeqRef.current += 1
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
    if (item.readAt || markingIdsRef.current.has(item.id)) return
    markingIdsRef.current.add(item.id)
    setError(null)
    try {
      await markNotificationRead(item.id)
      unreadSeqRef.current += 1
      const nowIso = nowIsoStamp()
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, readAt: nowIso } : n)))
      setUnreadCount((prev) => Math.max(0, prev - 1))
    } catch (err) {
      setError(err)
    } finally {
      markingIdsRef.current.delete(item.id)
    }
  }

  const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount)

  return (
    <Popover opened={opened} onChange={setOpened} width={360} position="bottom-end" shadow="md" withinPortal>
      {/* Bug fixed (5 Dec design review P1): Popover.Target must wrap the ActionIcon directly so
          aria-haspopup / aria-expanded land on the <button>, not on Indicator's <div> (axe aria-allowed-attr). */}
      <Indicator label={badgeLabel} size={18} color="red" disabled={unreadCount === 0} offset={4}>
        <Popover.Target>
          <ActionIcon
            variant="subtle"
            size="lg"
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
            onClick={handleToggle}
          >
            <IconBell size={20} />
          </ActionIcon>
        </Popover.Target>
      </Indicator>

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
                    disabled={!isUnread}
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
                        <Badge size="xs" color="campus" variant="dot" style={{ flexShrink: 0 }}>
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
