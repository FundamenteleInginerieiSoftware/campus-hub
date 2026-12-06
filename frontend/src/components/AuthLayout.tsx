import {
  ActionIcon,
  Box,
  Group,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core'
import { IconFlask, IconMoon, IconSun } from '@tabler/icons-react'
import { useEffect, type ReactNode } from 'react'

type Props = {
  title: string
  subtitle: string
  children: ReactNode
}

// Split screen shared by the login and register pages, as in the prototype:
// the form on the left, the blue panel on the right (hidden on phones).
export default function AuthLayout({ title, subtitle, children }: Props) {
  const { setColorScheme } = useMantineColorScheme()
  const colorScheme = useComputedColorScheme('light')

  // #467 item 10, same idea as AppLayout: the browser tab says which page this is.
  useEffect(() => {
    document.title = `${title} · Campus Hub`
  }, [title])

  return (
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing={0} mih="100vh" pos="relative">
      {/* The login pages had no theme button, so dark mode only came from the operating system (#473 review).
          Same button as the top bar of AppLayout; the choice is remembered for after the login. */}
      <Tooltip label={colorScheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
        <ActionIcon
          pos="absolute"
          top={16}
          right={16}
          variant="default"
          size="lg"
          aria-label="Toggle color theme"
          onClick={() => setColorScheme(colorScheme === 'dark' ? 'light' : 'dark')}
          style={{ zIndex: 1 }}
        >
          {colorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
        </ActionIcon>
      </Tooltip>
      {/* #467 item 9: the form column is the page's <main> landmark (the login pages have no AppShell).
          px 40, py 16 (was 40 all round): with the dev accounts the column was taller than a laptop screen,
          so the page scrolled and the form no longer looked centred. */}
      <Stack component="main" justify="center" px={40} py={16} maw={440} w="100%" mx="auto">
        <Group gap="xs" mb="sm">
          <ThemeIcon size={28} radius="md">
            <IconFlask size={16} />
          </ThemeIcon>
          <div>
            <Text fw={700} lh={1.2}>
              Campus Hub
            </Text>
            <Text size="xs" c="dimmed">
              Lab equipment desk
            </Text>
          </div>
        </Group>

        <Title order={1} size="h2">
          {title}
        </Title>
        <Text c="dimmed" mb="sm">
          {subtitle}
        </Text>

        {children}
      </Stack>

      {/* The panel uses the same blue as the buttons (Mantine's filled primary colour, campus.6 in both modes since
          theme.ts sets primaryShade), so the page never shows two different blues side by side. */}
      {/* aside: the panel is outside <main>, and text outside every landmark is skipped by screen-reader landmark
          navigation (axe "region", found by the #467 item 20 scan). */}
      <Box
        component="aside"
        aria-label="About Campus Hub"
        visibleFrom="md"
        bg="var(--mantine-primary-color-filled)"
        c="white"
        p={48}
        style={{ display: 'grid', alignContent: 'end' }}
      >
        <Title order={2} c="white" mb="sm">
          Book the bench. Report what breaks.
        </Title>
        {/* Full white (5.82:1 on campus blue): colour rule "never dim text with opacity" (5 Dec audit); the title above
            already gives the hierarchy. */}
        <Text maw={520} c="white">
          Oscilloscopes, kits, headsets and cameras from three labs, in 30-minute slots up to 14 days ahead. If an item
          is reported broken, every upcoming booking moves to a matching item on its own.
        </Text>
      </Box>
    </SimpleGrid>
  )
}
