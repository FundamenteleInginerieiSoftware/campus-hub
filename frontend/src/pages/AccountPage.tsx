import { Alert, Avatar, Badge, Button, Card, Group, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconCalendar, IconCheck, IconLock, IconMail } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { updateMyName } from '../api/auth.ts'
import { useAuth } from '../auth/useAuth.ts'
import ChangePasswordForm from '../components/ChangePasswordForm.tsx'
import EmailNotificationsSwitch from '../components/EmailNotificationsSwitch.tsx'
import ErrorAlert from '../components/ErrorAlert.tsx'

// Same limit as the backend (Matei's #436): the name is trimmed, 1 to 100 characters.
const MAX_NAME_LENGTH = 100

// "2026-11-02T09:00:00" (campus time, no offset) -> "2 November 2026". Only the date part is used, so the
// browser's own time zone can't move it to another day.
function formatMemberSince(createdAt: string): string {
  const [y, m, d] = createdAt.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function initials(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

// My account (#431), for students and admins. Opened from the user card at the bottom of the side menu
// (AppLayout); it replaces the two windows of #380 (change password) and #408 (account settings).
// Layout: who you are on top, then Profile + Notifications on the left and Security on the right
// (one column on a phone). The password form stays closed until asked for, because it is rarely used.
export default function AccountPage() {
  const { user, updateUser } = useAuth()
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [nameSaved, setNameSaved] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [passwordChanged, setPasswordChanged] = useState(false)

  // RequireAuth only shows this page with a user; the check keeps TypeScript happy.
  if (!user) {
    return null
  }

  const trimmed = fullName.trim()
  const nameChanged = trimmed !== user.fullName
  const roleLabel = user.role === 'ADMIN' ? 'Administrator' : 'Student'

  function cancelNameEdit() {
    setFullName(user?.fullName ?? '')
    setNameError(null)
    setError(null)
  }

  async function handleSaveName(event: FormEvent) {
    event.preventDefault()
    if (saving || !nameChanged) return
    if (trimmed.length === 0) {
      setNameError('Enter your name.')
      return
    }
    if (trimmed.length > MAX_NAME_LENGTH) {
      setNameError(`At most ${MAX_NAME_LENGTH} characters.`)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await updateMyName(trimmed)
      // Puts the new name in the side menu and the header at once, without asking the server again.
      updateUser(updated)
      setFullName(updated.fullName)
      setNameSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack maw={960} gap="lg">
      <Card withBorder padding="lg">
        <Group gap="lg" wrap="nowrap">
          <Avatar radius="xl" size={72} color="campus">
            {initials(user.fullName)}
          </Avatar>
          <div style={{ minWidth: 0 }}>
            <Group gap="sm" wrap="wrap">
              {/* The page has no PageHeader: the user's name is its <h1> (#467 item 8). */}
              <Title order={1} size="h2" tabIndex={-1} style={{ overflowWrap: 'anywhere', outline: 'none' }}>
                {user.fullName}
              </Title>
              <Badge variant="light" color={user.role === 'ADMIN' ? 'grape' : 'blue'}>
                {roleLabel}
              </Badge>
            </Group>
            <Group gap="lg" mt={6} wrap="wrap">
              <Group gap={6} wrap="nowrap">
                <IconMail size={16} color="var(--mantine-color-dimmed)" />
                <Text size="sm" c="dimmed">
                  {user.email}
                </Text>
              </Group>
              {user.createdAt && (
                <Group gap={6} wrap="nowrap">
                  <IconCalendar size={16} color="var(--mantine-color-dimmed)" />
                  <Text size="sm" c="dimmed">
                    Member since {formatMemberSince(user.createdAt)}
                  </Text>
                </Group>
              )}
            </Group>
          </div>
        </Group>
      </Card>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg" style={{ alignItems: 'start' }}>
        <Stack gap="lg">
          <Card withBorder padding="lg">
            <Title order={2} size="h4">Profile</Title>
            <Text size="sm" c="dimmed" mb="md">
              The name teammates and the desk see on your bookings and reports.
            </Text>
            <form onSubmit={handleSaveName}>
              <Stack>
                <ErrorAlert error={error} />
                {nameSaved && !nameChanged && (
                  <Alert color="green" icon={<IconCheck size={18} />}>
                    Your name was saved.
                  </Alert>
                )}
                <TextInput
                  label="Full name"
                  required
                  maxLength={MAX_NAME_LENGTH}
                  disabled={saving}
                  value={fullName}
                  error={nameError}
                  onChange={(event) => {
                    setFullName(event.currentTarget.value)
                    setNameError(null)
                    setNameSaved(false)
                  }}
                />
                {/* The buttons show only after a change, so an untouched form has no greyed-out button. */}
                {nameChanged && (
                  <Group justify="flex-end">
                    <Button variant="default" onClick={cancelNameEdit} disabled={saving}>
                      Cancel
                    </Button>
                    <Button type="submit" loading={saving}>
                      Save name
                    </Button>
                  </Group>
                )}
              </Stack>
            </form>
          </Card>

          <Card withBorder padding="lg">
            <Title order={2} size="h4" mb="md">
              Notifications
            </Title>
            <EmailNotificationsSwitch />
          </Card>
        </Stack>

        <Card withBorder padding="lg">
          <Title order={2} size="h4">Security</Title>
          <Text size="sm" c="dimmed" mb="md">
            After a change, every other device has to log in again with the new password.
          </Text>
          {passwordChanged && !passwordOpen && (
            <Alert color="green" icon={<IconCheck size={18} />} mb="md">
              Your password was changed. You stay logged in here.
            </Alert>
          )}
          {passwordOpen ? (
            <ChangePasswordForm
              onCancel={() => setPasswordOpen(false)}
              onChanged={() => {
                setPasswordOpen(false)
                setPasswordChanged(true)
              }}
            />
          ) : (
            <Group justify="space-between" wrap="nowrap">
              <Group gap="sm" wrap="nowrap">
                <IconLock size={20} color="var(--mantine-color-dimmed)" />
                <div>
                  <Text size="sm" fw={500}>
                    Password
                  </Text>
                  <Text size="xs" c="dimmed">
                    8 to 72 characters
                  </Text>
                </div>
              </Group>
              <Button
                variant="light"
                onClick={() => {
                  setPasswordChanged(false)
                  setPasswordOpen(true)
                }}
              >
                Change password
              </Button>
            </Group>
          )}
        </Card>
      </SimpleGrid>
    </Stack>
  )
}
