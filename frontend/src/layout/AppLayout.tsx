import {
  ActionIcon,
  AppShell,
  Avatar,
  Burger,
  CloseButton,
  Group,
  NavLink,
  ScrollArea,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme,
  VisuallyHidden,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconFlask, IconLogout, IconMoon, IconSun } from '@tabler/icons-react'
import { Suspense, useEffect, useRef } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/useAuth.ts'
import PageLoader from '../components/PageLoader.tsx'
import ErrorBoundary from '../components/ErrorBoundary.tsx'
import LiveToasts from '../live/LiveToasts.tsx'
import NotificationBell from '../live/NotificationBell.tsx'
import './AppLayout.css'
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
  const { setColorScheme } = useMantineColorScheme()
  const colorScheme = useComputedColorScheme('light')
  const firstRender = useRef(true)
  const pageTitle = titleFor(location.pathname)
  const burgerRef = useRef<HTMLButtonElement>(null)
  const closeMenuRef = useRef<HTMLButtonElement>(null)

  // Bug fixed (5 Dec critique, F1): on a phone the open menu covers the whole screen, the top bar included (layout
  // "alt"), so its own burger could not be pressed and Escape did nothing: the only way out was to pick a page.
  // Fix: the menu has its own close button (phone only), Escape closes it, and the focus moves into the menu when
  // it opens and back to the burger when it closes, so keyboard and screen reader users are never stranded.
  useEffect(() => {
    if (!menuOpen) return
    closeMenuRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu()
        burgerRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen, closeMenu])

  // #467 item 10: a menu click does not reload the page, so the browser tab and screen readers would never learn
  // that the page changed. We set the tab title, then move the focus to the new page's <h1> (PageHeader gives it
  // tabIndex -1), which screen readers read out. Not on the first render: there the browser already starts at the top.
  // Hooks must run before the early "return null" below.
  useEffect(() => {
    // An address with no menu entry (the 404 page) gets the plain "Campus Hub" from titleFor; without this check
    // the tab said "Campus Hub · Campus Hub" (found by the #467 item 20 scan).
    document.title = pageTitle === 'Campus Hub' ? pageTitle : `${pageTitle} · Campus Hub`
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    // Bug fixed while testing: looking once on the next frame missed pages that are downloaded or load their data
    // first (Inventory, Equipment health, My account): their <h1> appears later, so the focus stayed on <body>.
    // Fix: look again every 50 ms for up to 2 s; if a page never shows an <h1>, focus <main> instead.
    let tries = 0
    const timer = window.setInterval(() => {
      const heading = document.querySelector<HTMLElement>('main h1')
      tries += 1
      if (heading || tries >= 40) {
        window.clearInterval(timer)
        const target = heading ?? document.getElementById('main-content')
        target?.focus({ preventScroll: true })
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [location.pathname, pageTitle])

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
      {/* #467 item 10: hidden until a keyboard user presses Tab; Enter skips the 10-entry menu (AppLayout.css). */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <AppShell.Header px="lg">
        <Group h="100%" gap="sm">
          {/* #467 item 11: screen readers hear whether the menu is open and which element it controls. */}
          <Burger
            ref={burgerRef}
            opened={menuOpen}
            onClick={toggleMenu}
            hiddenFrom="sm"
            size="sm"
            aria-label="Menu"
            aria-expanded={menuOpen}
            aria-controls="app-navbar"
          />
          <Text fw={600}>{pageTitle}</Text>
          {/* Liviu's saved inbox (#411), mounted once here like <LiveToasts /> below: the bell is on every page
              after login, for students and admins, and its count goes up with each live message. */}
          <Group gap="xs" ml="auto" wrap="nowrap">
            <NotificationBell />
            <Tooltip label={colorScheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
              <ActionIcon
                variant="default"
                size="lg"
                aria-label="Toggle color theme"
                onClick={() => setColorScheme(colorScheme === 'dark' ? 'light' : 'dark')}
              >
                {colorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar id="app-navbar" p="sm" bg="var(--app-surface)">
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
            <CloseButton
              ref={closeMenuRef}
              hiddenFrom="sm"
              ml="auto"
              size="lg"
              aria-label="Close menu"
              onClick={() => {
                closeMenu()
                burgerRef.current?.focus()
              }}
            />
          </Group>
        </AppShell.Section>

        {/* #467 item 11: the menu scrolls on a short screen or at 200% zoom, so the user card stays reachable. */}
        <AppShell.Section grow component={ScrollArea}>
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
                  // The active entry was shown only by colour; aria-current tells screen readers too (#467 item 11).
                  aria-current={location.pathname.startsWith(item.path) ? 'page' : undefined}
                  onClick={closeMenu}
                  style={{ borderRadius: 'var(--mantine-radius-md)' }}
                />
              ))}
            </Stack>
          ))}
        </AppShell.Section>

        <AppShell.Section>
          {/* The card opens My account (#431): profile, password and e-mail settings live there, so only
              Log out stays next to it. With three buttons here the name had about 25px (Matei's review of #427). */}
          <Group
            gap="xs"
            p="xs"
            wrap="nowrap"
            style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 'var(--mantine-radius-md)' }}
          >
            <Tooltip label="My account" position="top-start">
              <UnstyledButton
                component={Link}
                to="/account"
                onClick={closeMenu}
                style={{ display: 'flex', alignItems: 'center', gap: 'var(--mantine-spacing-xs)', minWidth: 0, flex: 1 }}
              >
                {/* WCAG 2.5.3 (Lighthouse label-content-name-mismatch, Calin's note on #469): the link used to be
                    called "My account" while it shows a name, so a voice user saying the name could not click it.
                    Now its name is the text it shows plus a hidden "My account"; the initials are hidden from
                    screen readers, so the name is not read as "C A Campus Admin". */}
                <Avatar radius="xl" size={32} color="campus" aria-hidden="true">
                  {initials(user.fullName)}
                </Avatar>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <Text size="sm" fw={600} truncate>
                    {user.fullName}
                  </Text>
                  <Text size="xs" c="dimmed" truncate>
                    {user.role === 'ADMIN' ? 'Administrator' : 'Student'}
                  </Text>
                  <VisuallyHidden> (My account)</VisuallyHidden>
                </div>
              </UnstyledButton>
            </Tooltip>
            <Tooltip label="Log out">
              <ActionIcon variant="subtle" color="gray" onClick={logout} aria-label="Log out">
                <IconLogout size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </AppShell.Section>
      </AppShell.Navbar>

      {/* id + tabIndex: target of the skip link and the focus fallback (#467 item 10). Suspense keeps the menu on
          screen while a lazy page downloads (#467 item 7): a lazy page waits at the nearest Suspense above it.
          ErrorBoundary: a page chunk that fails to load shows "Reload page" here, with the menu still working;
          keyed by the path, so going to another page clears the error. */}
      <AppShell.Main id="main-content" tabIndex={-1} style={{ outline: 'none' }}>
        <ErrorBoundary key={location.pathname}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </AppShell.Main>

      {/* Live notifications (#290): mounted here once, so the stream opens after login and closes on logout. */}
      <LiveToasts />
    </AppShell>
  )
}
