import { Badge, Card, Group, SimpleGrid, Text, ThemeIcon } from '@mantine/core'
import { IconCalendarStats, IconClock, IconCpu, IconUserOff } from '@tabler/icons-react'
import type { ReservationSummary } from '../../api/reservations.ts'

function formatUsageHours(usedMinutes: number): string {
  if (usedMinutes <= 0) return '0 h'
  if (usedMinutes < 60) return `${usedMinutes} min`
  const hours = usedMinutes / 60
  return Number.isInteger(hours) ? `${hours} h` : `${hours.toFixed(1)} h`
}

type Props = {
  summary: ReservationSummary
}

/**
 * Compact student usage summary card on My reservations (#410):
 * monthly bookings, hours actually checked out, no-show count, and most-booked equipment.
 */
export default function MyUsageCard({ summary }: Props) {
  return (
    <Card withBorder padding="md" radius="md" bg="var(--app-surface)" mb="lg">
      <Group justify="space-between" align="center" mb="sm" wrap="wrap">
        <div>
          <Text size="sm" fw={700}>
            My usage
          </Text>
          <Text size="xs" c="dimmed">
            Your lab activity summary and attendance habits
          </Text>
        </div>
        {summary.noShowCount > 0 ? (
          <Badge color="orange" variant="light" size="sm">
            {summary.noShowCount} {summary.noShowCount === 1 ? 'no-show' : 'no-shows'} — cancel ahead if plans change
          </Badge>
        ) : (
          <Badge color="campus" variant="light" size="sm">
            0 no-shows
          </Badge>
        )}
      </Group>

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="sm">
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={34} radius="md" variant="light" color="campus">
            <IconCalendarStats size={18} />
          </ThemeIcon>
          <div>
            <Text size="xs" c="dimmed" fw={600} tt="uppercase">
              Bookings this month
            </Text>
            <Text fw={700} size="lg">
              {summary.bookingsThisMonth}
            </Text>
          </div>
        </Group>

        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={34} radius="md" variant="light" color="teal">
            <IconClock size={18} />
          </ThemeIcon>
          <div>
            <Text size="xs" c="dimmed" fw={600} tt="uppercase">
              Hours used
            </Text>
            <Text fw={700} size="lg">
              {formatUsageHours(summary.usedMinutes)}
            </Text>
          </div>
        </Group>

        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={34} radius="md" variant="light" color={summary.noShowCount > 0 ? 'orange' : 'green'}>
            <IconUserOff size={18} />
          </ThemeIcon>
          <div>
            <Text size="xs" c="dimmed" fw={600} tt="uppercase">
              No-shows
            </Text>
            <Text fw={700} size="lg">
              {summary.noShowCount}
            </Text>
          </div>
        </Group>

        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={34} radius="md" variant="light" color="grape">
            <IconCpu size={18} />
          </ThemeIcon>
          <div style={{ minWidth: 0 }}>
            <Text size="xs" c="dimmed" fw={600} tt="uppercase">
              Most-booked
            </Text>
            {summary.topAssetName ? (
              <Text fw={700} size="sm" truncate>
                {summary.topAssetName} ({summary.topAssetCount})
              </Text>
            ) : (
              <Text size="sm" c="dimmed">
                No bookings yet
              </Text>
            )}
          </div>
        </Group>
      </SimpleGrid>
    </Card>
  )
}
