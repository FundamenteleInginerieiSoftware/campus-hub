import { Loader, Stack, Switch, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import { fetchMySettings, updateMySettings } from '../api/auth.ts'
import ErrorAlert from './ErrorAlert.tsx'

// The "Notifications" section of the My account page (#431). It was the Account settings window (#408);
// the behaviour is the same: the switch saves at once (one setting doesn't need a Save button) and goes
// back to the old position if saving fails.
export default function EmailNotificationsSwitch() {
  const [emailNotifications, setEmailNotifications] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    // The ignore flag drops an answer that arrives after the user left the page.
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
    <Stack>
      <ErrorAlert error={error} />
      {emailNotifications === null ? (
        !error && <Loader size="sm" />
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
  )
}
