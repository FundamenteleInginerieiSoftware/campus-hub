import { Badge, Card, Group, SimpleGrid, Text, ThemeIcon } from '@mantine/core'
import { IconArrowsExchange, IconCalendar, IconCalendarCheck } from '@tabler/icons-react'
import type { ReservationSummary } from '../../api/reservations.ts'
import { MAX_ACTIVE_RESERVATIONS, hasReachedActiveBookingLimit } from './bookingRules.ts'
import MyUsageCard from './MyUsageCard.tsx'

export default function ReservationSummaryCards({
  summary,
  compactUsage = false,
  isAdmin = false,
}: {
  summary: ReservationSummary
  compactUsage?: boolean
  isAdmin?: boolean
}) {
  // Bug fixed: admin accounts have no 2-booking cap on the backend, so showing "of 2 max allowed"
  // and "Limit reached (2/2)" once an admin had 2+ active bookings was misleading.
  // Fix: hide the student cap text for admins and compute the limit state via hasReachedActiveBookingLimit.
  const limitReached = hasReachedActiveBookingLimit(summary.activeCount, isAdmin)

  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 3 }} mb="lg">
        <Card withBorder padding="sm" radius="md" bg="var(--app-surface)">
          <Group justify="space-between">
            <div>
              <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                Active bookings
              </Text>
              <Group gap="xs" align="baseline" mt={2}>
                <Text fw={700} size="xl">
                  {summary.activeCount}
                </Text>
                {!isAdmin && (
                  <Text size="xs" c="dimmed">
                    of {MAX_ACTIVE_RESERVATIONS} max allowed
                  </Text>
                )}
              </Group>
              {limitReached && (
                <Badge color="orange" size="xs" variant="light" mt={4}>
                  Limit reached ({MAX_ACTIVE_RESERVATIONS}/{MAX_ACTIVE_RESERVATIONS})
                </Badge>
              )}
            </div>
            <ThemeIcon
              size={36}
              radius="md"
              variant="light"
              color={limitReached ? 'orange' : 'campus'}
            >
              <IconCalendar size={20} />
            </ThemeIcon>
          </Group>
        </Card>

        <Card withBorder padding="sm" radius="md" bg="var(--app-surface)">
          <Group justify="space-between">
            <div>
              <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                Completed
              </Text>
              <Text fw={700} size="xl" mt={2}>
                {summary.completedCount}
              </Text>
            </div>
            <ThemeIcon size={36} radius="md" variant="light" color="green">
              <IconCalendarCheck size={20} />
            </ThemeIcon>
          </Group>
        </Card>

        <Card withBorder padding="sm" radius="md" bg="var(--app-surface)">
          <Group justify="space-between">
            <div>
              <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                Reassigned
              </Text>
              <Group gap="xs" align="baseline" mt={2}>
                <Text fw={700} size="xl">
                  {summary.reassignedCount}
                </Text>
                <Text size="xs" c="dimmed">
                  moved to a working unit
                </Text>
              </Group>
            </div>
            <ThemeIcon size={36} radius="md" variant="light" color="blue">
              <IconArrowsExchange size={20} />
            </ThemeIcon>
          </Group>
        </Card>
      </SimpleGrid>

      <MyUsageCard summary={summary} compact={compactUsage} />
    </>
  )
}
