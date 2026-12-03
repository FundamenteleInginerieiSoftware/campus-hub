import { Button, Group, PasswordInput, Stack } from '@mantine/core'
import { useState, type FormEvent } from 'react'
import { changePassword, passwordProblem } from '../api/auth.ts'
import ErrorAlert from './ErrorAlert.tsx'

type Props = {
  // Called after a successful change; the My account page closes the form and shows a green notice.
  onChanged: () => void
  onCancel: () => void
}

// Opened by the "Change password" button of the My account page (#431). It was the Change password window
// (#380); the form and its checks are the same. The page mounts it only while open, so the fields start empty.
export default function ChangePasswordForm({ onChanged, onCancel }: Props) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)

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
    try {
      await changePassword(currentPassword, newPassword)
      // The old password no longer works. This tab stays logged in: changePassword saved the new token
      // (#422); logins on other devices and tabs that kept the old token have to sign in again.
      // The page closes (unmounts) the form now, so submitting is only reset on an error.
      onChanged()
    } catch (err) {
      setError(err)
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Stack>
        <ErrorAlert error={error} />
        <PasswordInput
          autoFocus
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
          <Button variant="default" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Change password
          </Button>
        </Group>
      </Stack>
    </form>
  )
}
