import {
  Avatar,
  Badge,
  Box,
  Button,
  Center,
  CopyButton,
  Grid,
  Group,
  Loader,
  Modal,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core'
import { IconCalendar, IconCheck, IconCopy, IconMaximize, IconShieldLock, IconSun } from '@tabler/icons-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { fetchPickupPass, type PickupPass } from '../api/pickupPass.ts'
import { useAuth } from '../auth/useAuth.ts'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'
import {
  countdownPercent,
  formatPickupCode,
  isExpiringSoon,
  secondsRemaining,
  studentInitials,
} from './pickupPassHelpers.ts'

const PICKUP_STEPS = [
  {
    title: 'Show QR or code',
    body: 'Let staff scan the QR or read out the 6 digits.',
  },
  {
    title: 'Staff verifies your pass',
    body: 'Your upcoming confirmed bookings open automatically.',
  },
  {
    title: 'Inspect and collect',
    body: 'Check the equipment condition before leaving the desk.',
  },
] as const

export default function PickupPassPage() {
  const { user } = useAuth()
  const [pass, setPass] = useState<PickupPass | null>(null)
  // When the shown code stops working, as a clock time. The progress bar is computed from it, so the
  // countdown cannot drift and there is no second counter to keep in step.
  const [expiresAt, setExpiresAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  // Adding 1 asks the backend for a code again (timer at 0, tab visible again, "Try again").
  const [reloadToken, setReloadToken] = useState(0)
  const [focusOpen, setFocusOpen] = useState(false)

  function reload() {
    setError(null) // a retry must not show the old alert next to the new request
    setReloadToken((t) => t + 1)
  }

  // Every change of reloadToken fetches one code. "ignore" drops the answer of an older request.
  useEffect(() => {
    let ignore = false
    fetchPickupPass()
      .then((fresh) => {
        if (ignore) return
        setPass(fresh)
        setExpiresAt(Date.now() + fresh.validForSeconds * 1000)
        setNow(Date.now())
      })
      .catch((err) => {
        if (ignore) return
        // Bug fixed: after a failed refresh the old code stayed on screen with "0s", so a student could
        // show an expired code at the desk. Fix: drop the code, so only the error and "Try again" show.
        setPass(null)
        setError(err)
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [reloadToken])

  // One tick per second. At 0 the code is already old on the backend, so ask for the next one.
  useEffect(() => {
    if (!pass) return
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= expiresAt) {
        clearInterval(timer)
        reload()
      }
    }, 1000)
    return () => clearInterval(timer)
    // reload only calls state setters, which never change
  }, [pass, expiresAt])

  // A hidden tab (phone locked) has its timers paused or slowed, so the shown code may be old when
  // the student comes back: fetch a fresh one at once.
  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  function retry() {
    setLoading(true)
    reload()
  }

  const secondsLeft = secondsRemaining(expiresAt, now)
  const pct = countdownPercent(secondsLeft)
  const expiringSoon = isExpiringSoon(secondsLeft)

  return (
    <Box maw={880} mx="auto" w="100%">
      <PageHeader
        title="Pickup pass"
        description="Show this pass at the desk when collecting reserved equipment."
        actions={
          <Button component={Link} to="/reservations" variant="default" leftSection={<IconCalendar size={16} />}>
            My reservations
          </Button>
        }
      />
      <ErrorAlert error={error} />
      {error !== null && (
        <Button variant="default" onClick={retry} loading={loading} mb="md">
          Try again
        </Button>
      )}
      {loading && !pass && (
        <Center py="xl">
          <Loader />
        </Center>
      )}
      {pass && (
        <Grid gap="lg" align="flex-start">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Paper withBorder radius="md" p={{ base: 'md', sm: 'lg' }} bg="var(--app-surface)">
              <Stack gap="lg">
                <Group justify="space-between" align="center" gap="sm" wrap="nowrap">
                  {user && (
                    <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                      <Avatar radius="xl" size={40} color="campus" aria-hidden="true">
                        {studentInitials(user.fullName)}
                      </Avatar>
                      <Box style={{ minWidth: 0 }}>
                        <Text fw={600} size="sm" truncate>
                          {user.fullName}
                        </Text>
                        <Text size="xs" c="dimmed" truncate>
                          {user.email}
                        </Text>
                      </Box>
                    </Group>
                  )}
                  <Badge
                    variant="light"
                    color={expiringSoon ? 'orange' : 'green'}
                    size="md"
                    style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
                    leftSection={
                      <Box
                        component="span"
                        aria-hidden="true"
                        style={{
                          display: 'inline-block',
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          backgroundColor: 'currentColor',
                        }}
                      />
                    }
                  >
                    {expiringSoon ? 'Refreshing' : 'Active'} · {secondsLeft}s
                  </Badge>
                </Group>

                {/* Recessed frame around the QR so it sits apart from the card surface in both light and dark modes. */}
                <Center
                  bg="var(--mantine-color-body)"
                  p={{ base: 'md', sm: 'lg' }}
                  style={{
                    border: '1px solid var(--mantine-color-default-border)',
                    borderRadius: 'var(--mantine-radius-md)',
                  }}
                >
                  {/* Always dark on white, also in the dark theme: cameras read inverted QR codes badly.
                      The key makes React draw a new image whenever the code rotates. The digits below stay
                      as the fallback for a desk without a camera. */}
                  <Box style={{ background: '#ffffff', padding: 12, borderRadius: 10 }}>
                    <QRCodeSVG
                      key={pass.qrText}
                      value={pass.qrText}
                      size={212}
                      level="M"
                      marginSize={0}
                      role="img"
                      aria-label="Pickup QR code"
                      style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
                    />
                  </Box>
                </Center>

                {/* Visible label instead of aria-label on <Text> (which would hide the digits or be ignored on a <p>);
                    aria-live="polite" lets screen readers announce each rotated code without interrupting. */}
                <Stack align="center" gap={2}>
                  <Text size="xs" c="dimmed" fw={500}>
                    Pickup code
                  </Text>
                  <Text
                    fz={{ base: 34, sm: 40 }}
                    fw={700}
                    ff="monospace"
                    lh={1.1}
                    style={{ letterSpacing: '0.06em', whiteSpace: 'nowrap' }}
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {formatPickupCode(pass.code)}
                  </Text>
                </Stack>

                <Stack gap={6} w="100%">
                  <Progress
                    value={pct}
                    color={expiringSoon ? 'orange' : 'campus'}
                    size="sm"
                    radius="xl"
                    aria-label="Time left before pickup code refreshes"
                  />
                  <Text
                    size="xs"
                    ta="center"
                    c={expiringSoon ? 'orange' : 'dimmed'}
                    fw={expiringSoon ? 600 : 400}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    New code in {secondsLeft}s
                  </Text>
                </Stack>

                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" w="100%">
                  <CopyButton value={pass.code} timeout={1800}>
                    {({ copied, copy }) => (
                      <Button
                        variant="default"
                        onClick={copy}
                        leftSection={copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                      >
                        {copied ? 'Copied' : 'Copy code'}
                      </Button>
                    )}
                  </CopyButton>
                  <Button variant="light" onClick={() => setFocusOpen(true)} leftSection={<IconMaximize size={16} />}>
                    Full-screen QR
                  </Button>
                </SimpleGrid>
              </Stack>
            </Paper>
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 5 }}>
            <Stack gap="md">
              <Paper withBorder radius="md" p={{ base: 'md', sm: 'lg' }} bg="var(--app-surface)">
                <Title order={2} size="h5" mb="md">
                  How pickup works
                </Title>
                <Stack gap="md">
                  {PICKUP_STEPS.map((step, index) => (
                    <Group key={step.title} align="flex-start" gap="sm" wrap="nowrap">
                      <ThemeIcon
                        size={24}
                        radius="xl"
                        variant="light"
                        color="campus"
                        aria-hidden="true"
                        mt={2}
                        style={{ flexShrink: 0 }}
                      >
                        <Text size="xs" fw={700} lh={1}>
                          {index + 1}
                        </Text>
                      </ThemeIcon>
                      <Box>
                        <Text size="sm" fw={600}>
                          {step.title}
                        </Text>
                        <Text size="xs" c="dimmed" mt={2}>
                          {step.body}
                        </Text>
                      </Box>
                    </Group>
                  ))}
                </Stack>
              </Paper>

              <Paper withBorder radius="md" p={{ base: 'md', sm: 'lg' }} bg="var(--app-surface)">
                <Title order={2} size="h5" mb="md">
                  Good to know
                </Title>
                <Stack gap="md">
                  <Group align="flex-start" gap="sm" wrap="nowrap">
                    <ThemeIcon
                      size={28}
                      radius="md"
                      variant="light"
                      color="campus"
                      aria-hidden="true"
                      mt={2}
                      style={{ flexShrink: 0 }}
                    >
                      <IconShieldLock size={16} />
                    </ThemeIcon>
                    <Box>
                      <Text size="sm" fw={600}>
                        Refreshes every 30 seconds
                      </Text>
                      <Text size="xs" c="dimmed" mt={2}>
                        Screenshots stop working in under a minute, so don&apos;t share them.
                      </Text>
                    </Box>
                  </Group>
                  <Group align="flex-start" gap="sm" wrap="nowrap">
                    <ThemeIcon
                      size={28}
                      radius="md"
                      variant="light"
                      color="campus"
                      aria-hidden="true"
                      mt={2}
                      style={{ flexShrink: 0 }}
                    >
                      <IconSun size={16} />
                    </ThemeIcon>
                    <Box>
                      <Text size="sm" fw={600}>
                        Scanning in dark mode or low light?
                      </Text>
                      <Text size="xs" c="dimmed" mt={2}>
                        Open Full-screen QR for a bright high-contrast view.
                      </Text>
                    </Box>
                  </Group>
                </Stack>
              </Paper>
            </Stack>
          </Grid.Col>
        </Grid>
      )}

      {/* Keep opened tied to pass !== null so a failed refresh immediately closes the scan view
          instead of leaving an expired QR on screen. */}
      <Modal
        opened={focusOpen && pass !== null}
        onClose={() => setFocusOpen(false)}
        centered
        title="Full-screen pickup QR"
        size="sm"
      >
        {pass && (
          <Stack gap="md">
            {/* Fixed dark-on-white colors inside the scan card so contrast stays high even in dark mode. */}
            <Box style={{ background: '#ffffff', color: '#0d1320', borderRadius: 12, padding: 20 }}>
              <Stack align="center" gap="sm">
                {user && (
                  <Text size="sm" fw={600} ta="center" style={{ color: '#0d1320' }}>
                    {user.fullName}
                  </Text>
                )}
                <QRCodeSVG
                  key={pass.qrText}
                  value={pass.qrText}
                  size={250}
                  level="M"
                  marginSize={0}
                  role="img"
                  aria-label="Full-screen pickup QR code"
                  style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
                />
                <Text
                  fz={36}
                  fw={700}
                  ff="monospace"
                  lh={1.1}
                  style={{ color: '#0d1320', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}
                >
                  {formatPickupCode(pass.code)}
                </Text>
                <Text size="xs" ta="center" style={{ color: '#495057', fontVariantNumeric: 'tabular-nums' }}>
                  Refreshes automatically in {secondsLeft}s
                </Text>
              </Stack>
            </Box>
            <Button variant="default" fullWidth onClick={() => setFocusOpen(false)}>
              Close scan view
            </Button>
          </Stack>
        )}
      </Modal>
    </Box>
  )
}
