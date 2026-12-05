import { Badge, Card, Group, SimpleGrid, Text, ThemeIcon } from '@mantine/core'
import { IconArrowsExchange, IconCalendar, IconCalendarCheck } from '@tabler/icons-react'
import type { ReservationSummary } from '../../api/reservations.ts'
import { MAX_ACTIVE_RESERVATIONS } from './bookingRules.ts'
import MyUsageCard from './MyUsageCard.tsx'

export default function ReservationSummaryCards({
  summary,
  showUsageCard = true,
  compactUsage = false,
}: {
  summary: ReservationSummary
  showUsageCard?: boolean
  compactUsage?: boolean
}) {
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
                <Text size="xs" c="dimmed">
                  of {MAX_ACTIVE_RESERVATIONS} max allowed
                </Text>
              </Group>
              {summary.activeCount >= MAX_ACTIVE_RESERVATIONS && (
                <Badge color="orange" size="xs" variant="light" mt={4}>
                  Limit reached ({MAX_ACTIVE_RESERVATIONS}/{MAX_ACTIVE_RESERVATIONS})
                </Badge>
              )}
            </div>
            <ThemeIcon
              size={36}
              radius="md"
              variant="light"
              color={summary.activeCount >= MAX_ACTIVE_RESERVATIONS ? 'orange' : 'campus'}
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

      {showUsageCard && <MyUsageCard summary={summary} compact={compactUsage} />}
    </>
  )
}
