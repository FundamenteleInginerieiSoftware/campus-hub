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

// The three steps of the panel: what a student does, in the order they do it.
const STEPS = [
  'Book a 30-minute slot, up to 14 days ahead.',
  'Pick it up at the lab desk with your pickup pass.',
  'Broken? Report it with a photo. Your next bookings move to a matching unit on their own.',
]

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
      {/* 5 Dec critique F37: the panel was empty blue with two lines at the bottom. Now it explains the app in three
          steps (facts from the product, no invented numbers), with the brand headline kept at the bottom. White on
          campus blue is 5.82:1; the old opacity 0.9 on the text is gone (no dimming text with opacity, colour rules). */}
      <Box
        component="aside"
        aria-label="About Campus Hub"
        visibleFrom="md"
        bg="var(--mantine-primary-color-filled)"
        c="white"
        p={48}
        style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 40 }}
      >
        <Group gap="xs">
          <IconFlask size={22} aria-hidden="true" />
          <Text fw={700} c="white">
            Campus Hub
          </Text>
        </Group>

        <Box component="ol" aria-label="How it works" m={0} p={0} style={{ listStyle: 'none' }}>
          {STEPS.map((step, index) => (
            <Box component="li" key={step} mb="lg" style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
              <Box
                aria-hidden="true"
                w={28}
                h={28}
                bg="white"
                c="var(--mantine-primary-color-filled)"
                fw={700}
                style={{ borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0 }}
              >
                {index + 1}
              </Box>
              <Text c="white" maw={420} pt={2}>
                {step}
              </Text>
            </Box>
          ))}
        </Box>

        <div>
          <Title order={2} c="white" mb="sm">
            Book the bench. Report what breaks.
          </Title>
          <Text maw={520} c="white">
            Oscilloscopes, kits, headsets and cameras from three labs, in 30-minute slots up to 14 days ahead. If an
            item is reported broken, every upcoming booking moves to a matching item on its own.
          </Text>
        </div>
      </Box>
    </SimpleGrid>
  )
}
