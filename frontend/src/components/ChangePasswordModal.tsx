import { Alert, Button, Group, Modal, PasswordInput, Stack } from '@mantine/core'
import { IconCheck } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { changePassword, passwordProblem } from '../api/auth.ts'
import ErrorAlert from './ErrorAlert.tsx'

type Props = {
  onClose: () => void
}

// Opened from the user box at the bottom of the side menu (AppLayout), for students and admins (#380).
// AppLayout mounts it only while it is open, so every opening starts with empty fields.
export default function ChangePasswordModal({ onClose }: Props) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [done, setDone] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    // Checked here first so the user sees the problem under the field; the backend checks the same
    // length rules again (400 VALIDATION_FAILED). "Same as the current one" is left to the backend
    // (409 PASSWORD_UNCHANGED), because only it knows the stored password.
    const problem = passwordProblem(newPassword)
    const mismatch = newPassword !== confirmPassword ? 'The two new passwords are not the same.' : null
    setNewPasswordError(problem)
    setConfirmError(mismatch)
    if (problem || mismatch) return

    setSubmitting(true)
    setError(null)
    setDone(false)
    try {
      await changePassword(currentPassword, newPassword)
      // The old password no longer works. This tab stays logged in: changePassword saved the new token
      // (#422); logins on other devices and tabs that kept the old token have to sign in again.
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setDone(true)
    } catch (err) {
      setError(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal opened onClose={() => !submitting && onClose()} title="Change password" centered>
      <form onSubmit={handleSubmit}>
        <Stack>
          <ErrorAlert error={error} />
          {done && (
            <Alert color="green" icon={<IconCheck size={18} />}>
              Your password was changed. Use the new one the next time you log in.
            </Alert>
          )}
          <PasswordInput
            data-autofocus
            label="Current password"
            autoComplete="current-password"
            required
            disabled={submitting}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.currentTarget.value)}
          />
          <PasswordInput
            label="New password"
            description="8 to 72 characters"
            autoComplete="new-password"
            required
            disabled={submitting}
            value={newPassword}
            error={newPasswordError}
            onChange={(event) => {
              setNewPassword(event.currentTarget.value)
              setNewPasswordError(null)
            }}
          />
          <PasswordInput
            label="Confirm new password"
            autoComplete="new-password"
            required
            disabled={submitting}
            value={confirmPassword}
            error={confirmError}
            onChange={(event) => {
              setConfirmPassword(event.currentTarget.value)
              setConfirmError(null)
            }}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={submitting}>
              {done ? 'Close' : 'Cancel'}
            </Button>
            <Button type="submit" loading={submitting}>
              Change password
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
