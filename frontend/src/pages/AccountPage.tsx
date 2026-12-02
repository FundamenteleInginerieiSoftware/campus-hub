import { Alert, Badge, Button, Card, Group, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconCheck } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { updateMyName } from '../api/auth.ts'
import { useAuth } from '../auth/useAuth.ts'
import ChangePasswordForm from '../components/ChangePasswordForm.tsx'
import EmailNotificationsSwitch from '../components/EmailNotificationsSwitch.tsx'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'

// Same limit as the backend (Matei's #436): the name is trimmed, 1 to 100 characters.
const MAX_NAME_LENGTH = 100

// "2026-11-02T09:00:00" (campus time, no offset) -> "2 November 2026". Only the date part is used, so the
// browser's own time zone can't move it to another day.
function formatMemberSince(createdAt: string): string {
  const [y, m, d] = createdAt.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

// My account (#431), for students and admins: profile, password and e-mail notifications on one page.
// Opened from the user card at the bottom of the side menu (AppLayout). It replaces the two windows of
// #380 (change password) and #408 (account settings).
export default function AccountPage() {
  const { user, updateUser } = useAuth()
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [saved, setSaved] = useState(false)

  // RequireAuth only shows this page with a user; the check keeps TypeScript happy.
  if (!user) {
    return null
  }

  const trimmed = fullName.trim()
  const unchanged = trimmed === user.fullName

  async function handleSaveName(event: FormEvent) {
    event.preventDefault()
    if (saving || unchanged) return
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
    setSaved(false)
    try {
      const updated = await updateMyName(trimmed)
      // Puts the new name in the side menu at once, without asking the server again.
      updateUser(updated)
      setFullName(updated.fullName)
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title="My account" description="Your profile, password and e-mail notifications." />

      <Stack maw={560}>
        <Card withBorder padding="lg">
          <Title order={4} mb="md">
            Profile
          </Title>
          <form onSubmit={handleSaveName}>
            <Stack>
              <ErrorAlert error={error} />
              {saved && (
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
                  setSaved(false)
                }}
              />
              <Group gap="xl">
                <div>
                  <Text size="xs" c="dimmed">
                    E-mail
                  </Text>
                  <Text size="sm">{user.email}</Text>
                </div>
                <div>
                  <Text size="xs" c="dimmed">
                    Role
                  </Text>
                  <Badge variant="light" color={user.role === 'ADMIN' ? 'grape' : 'blue'}>
                    {user.role === 'ADMIN' ? 'Administrator' : 'Student'}
                  </Badge>
                </div>
                {user.createdAt && (
                  <div>
                    <Text size="xs" c="dimmed">
                      Member since
                    </Text>
                    <Text size="sm">{formatMemberSince(user.createdAt)}</Text>
                  </div>
                )}
              </Group>
              <Group justify="flex-end">
                <Button type="submit" loading={saving} disabled={unchanged}>
                  Save name
                </Button>
              </Group>
            </Stack>
          </form>
        </Card>

        <Card withBorder padding="lg">
          <Title order={4} mb="md">
            Password
          </Title>
          <ChangePasswordForm />
        </Card>

        <Card withBorder padding="lg">
          <Title order={4} mb="md">
            Notifications
          </Title>
          <EmailNotificationsSwitch />
        </Card>
      </Stack>
    </>
  )
}
