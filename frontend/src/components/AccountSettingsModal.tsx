import { Center, Loader, Modal, Stack, Switch, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import { fetchMySettings, updateMySettings } from '../api/auth.ts'
import ErrorAlert from './ErrorAlert.tsx'

type Props = {
  onClose: () => void
}

// Opened from the gear button in the user box of the side menu (AppLayout), for students and admins (#408).
// The switch saves at once: one setting doesn't need a Save button. AppLayout mounts the window only while
// it is open, so every opening reads the current value from the server.
export default function AccountSettingsModal({ onClose }: Props) {
  const [emailNotifications, setEmailNotifications] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    let ignore = false
    fetchMySettings()
      .then((settings) => {
        if (!ignore) setEmailNotifications(settings.emailNotifications)
      })
      .catch((err) => {
        if (!ignore) setError(err)
      })
    return () => {
      ignore = true
    }
  }, [])

  async function toggle(value: boolean) {
    if (saving) return
    const previous = emailNotifications
    // Show the new position at once; if saving fails, put the switch back and say why.
    setEmailNotifications(value)
    setSaving(true)
    setError(null)
    try {
      const saved = await updateMySettings(value)
      setEmailNotifications(saved.emailNotifications)
    } catch (err) {
      setEmailNotifications(previous)
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    // Not closed while a PATCH is in flight (same as ChangePasswordModal), so a failed save can still show its error.
    <Modal opened onClose={() => !saving && onClose()} title="Account settings" centered>
      <Stack>
        <ErrorAlert error={error} />
        {emailNotifications === null ? (
          !error && (
            <Center py="md">
              <Loader size="sm" />
            </Center>
          )
        ) : (
          <Switch
            label="E-mail notifications"
            description="E-mails for booking updates and when one of your reports is closed."
            checked={emailNotifications}
            disabled={saving}
            onChange={(event) => toggle(event.currentTarget.checked)}
          />
        )}
        <Text size="xs" c="dimmed">
          Notifications inside the app always show, whatever you choose here.
        </Text>
      </Stack>
    </Modal>
  )
}
