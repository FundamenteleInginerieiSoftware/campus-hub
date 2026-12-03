import {
  ActionIcon,
  AppShell,
  Avatar,
  Burger,
  Group,
  NavLink,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconFlask, IconKey, IconLogout, IconMoon, IconSettings, IconSun } from '@tabler/icons-react'
import { Link, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/useAuth.ts'
import AccountSettingsModal from '../components/AccountSettingsModal.tsx'
import ChangePasswordModal from '../components/ChangePasswordModal.tsx'
import LiveToasts from '../live/LiveToasts.tsx'
import { menuFor, titleFor } from './navigation.ts'

function initials(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

// The frame around every page after login: side menu on the left, top bar, page in the middle
// (<Outlet /> is where React Router puts the current page). Same structure as the prototype.
export default function AppLayout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [menuOpen, { toggle: toggleMenu, close: closeMenu }] = useDisclosure(false)
  const [passwordOpen, { open: openPassword, close: closePassword }] = useDisclosure(false)
  const [settingsOpen, { open: openSettings, close: closeSettings }] = useDisclosure(false)
  const { setColorScheme } = useMantineColorScheme()
  const colorScheme = useComputedColorScheme('light')

  if (!user) {
    return null
  }

  return (
    // layout="alt": the side menu runs the full height and the top bar sits to its right, as in the prototype.
    <AppShell
      layout="alt"
      header={{ height: 52 }}
      navbar={{ width: 236, breakpoint: 'sm', collapsed: { mobile: !menuOpen } }}
      padding="lg"
    >
      <AppShell.Header px="lg">
        <Group h="100%" gap="sm">
          <Burger opened={menuOpen} onClick={toggleMenu} hiddenFrom="sm" size="sm" aria-label="Menu" />
          <Text fw={600}>{titleFor(location.pathname)}</Text>
          <Tooltip label={colorScheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            <ActionIcon
              ml="auto"
              variant="default"
              size="lg"
              aria-label="Toggle color theme"
              onClick={() => setColorScheme(colorScheme === 'dark' ? 'light' : 'dark')}
            >
              {colorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
            </ActionIcon>
          </Tooltip>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm" bg="var(--app-surface)">
        <AppShell.Section>
          <Group gap="xs" px="xs" pb="md" wrap="nowrap">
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
        </AppShell.Section>

        <AppShell.Section grow>
          {menuFor(user.role).map((group) => (
            <Stack key={group.title} gap={2} mb="sm">
              <Text size="xs" fw={600} c="dimmed" px="xs" pt="xs">
                {group.title}
              </Text>
              {group.items.map((item) => (
                <NavLink
                  key={item.path}
                  component={Link}
                  to={item.path}
                  label={item.label}
                  leftSection={<item.icon size={16} />}
                  active={location.pathname.startsWith(item.path)}
                  onClick={closeMenu}
                  style={{ borderRadius: 'var(--mantine-radius-md)' }}
                />
              ))}
            </Stack>
          ))}
        </AppShell.Section>

        <AppShell.Section>
          {/* Matei's review of #427: with three buttons the card left ~25px for the name and the role ran into the
              icons. The buttons now sit in one tight group and both texts are cut with "..." when they don't fit. */}
          <Group
            gap="xs"
            p="xs"
            wrap="nowrap"
            style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 'var(--mantine-radius-md)' }}
          >
            <Avatar radius="xl" size={32} color="campus">
              {initials(user.fullName)}
            </Avatar>
            <div style={{ minWidth: 0, flex: 1 }}>
              <Text size="sm" fw={600} truncate>
                {user.fullName}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {user.role === 'ADMIN' ? 'Administrator' : 'Student'}
              </Text>
            </div>
            <Group gap={0} wrap="nowrap">
              <Tooltip label="Account settings">
                <ActionIcon size="sm" variant="subtle" color="gray" onClick={openSettings} aria-label="Account settings">
                  <IconSettings size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Change password">
                <ActionIcon size="sm" variant="subtle" color="gray" onClick={openPassword} aria-label="Change password">
                  <IconKey size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Log out">
                <ActionIcon size="sm" variant="subtle" color="gray" onClick={logout} aria-label="Log out">
                  <IconLogout size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>

      {/* Live notifications (#290): mounted here once, so the stream opens after login and closes on logout. */}
      <LiveToasts />

      {/* Mounted only while open, so the fields are empty every time it opens (#380). */}
      {passwordOpen && <ChangePasswordModal onClose={closePassword} />}
      {settingsOpen && <AccountSettingsModal onClose={closeSettings} />}
    </AppShell>
  )
}
