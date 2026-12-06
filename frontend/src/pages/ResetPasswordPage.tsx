import { Alert, Anchor, Button, PasswordInput, Stack, Text } from '@mantine/core'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { passwordProblem } from '../api/auth.ts'
import { ApiError } from '../api/client.ts'
import { errorMessage } from '../api/errorMessages.ts'
import { resetPassword } from '../api/passwordReset.ts'
import { useAuth } from '../auth/useAuth.ts'
import AuthLayout from '../components/AuthLayout.tsx'

// The page the e-mailed link opens: /reset-password?token=... (#430). Public route (Stefania's router).
export default function ResetPasswordPage() {
  const { user, logout } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  // Read once, then dropped from the address bar (below), so the token doesn't stay in the browser
  // history or show on a screen share. The state keeps it for the submit.
  const [token] = useState(() => searchParams.get('token') ?? '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [linkInvalid, setLinkInvalid] = useState(false)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (searchParams.has('token')) {
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    // Bug fixed (#471, F12): `required` without `noValidate` showed the browser's native pop-up instead of
    // inline field errors, and `confirm === password` left `confirmError` empty when both fields were blank.
    // Fix: use `noValidate` and check empty password and empty confirm explicitly alongside passwordProblem.
    // Same length/byte rules as Register and Change password (8 characters, 72 bytes); the backend checks again.
    const problem = password === '' ? 'Enter a new password.' : passwordProblem(password)
    setPasswordError(problem)
    const confirmProblem =
      confirm === ''
        ? 'Repeat the new password.'
        : confirm === password
          ? null
          : 'The two passwords are not the same.'
    setConfirmError(confirmProblem)
    if (problem || confirmProblem) {
      return
    }

    setSubmitting(true)
    try {
      await resetPassword(token, password)
      // The reset ends every login token of the account (#422). If this browser was logged in, start clean,
      // otherwise the login page would send the user away with a token that no longer works.
      if (user) {
        logout()
      }
      setDone(true)
    } catch (err) {
      // An invalid link swaps the form for the "ask for a new link" panel; the rate-limit text is more
      // specific than the generic one in Stefania's errorMessages.ts (the limit counts per network).
      if (err instanceof ApiError && err.code === 'INVALID_RESET_TOKEN') {
        setLinkInvalid(true)
      } else if (err instanceof ApiError && err.code === 'RATE_LIMIT_EXCEEDED') {
        setError('Too many attempts from this network. Wait a few minutes and try again.')
      } else {
        setError(errorMessage(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <AuthLayout title="Password changed" subtitle="Sign in with your new password.">
        <Alert color="green">Your password was changed. Every device that was signed in has been signed out.</Alert>
        <Button component={Link} to="/login" fullWidth mt="md">
          Sign in
        </Button>
      </AuthLayout>
    )
  }

  // No token (the address was typed or cut short), or the backend refused it: one message for every case,
  // the same way the backend gives one code for unknown, expired and used links.
  if (!token || linkInvalid) {
    return (
      <AuthLayout title="This link doesn't work" subtitle="Reset links work once, for 30 minutes.">
        <Alert color="red">
          The link is invalid, has expired, or was already used. Ask for a new one; only the newest link works.
        </Alert>
        <Button component={Link} to="/forgot-password" fullWidth mt="md">
          Send a new link
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Set a new password" subtitle="Choose a new password for your account.">
      <form onSubmit={handleSubmit} noValidate>
        <Stack>
          {error && <Alert color="red">{error}</Alert>}
          <PasswordInput
            label="New password"
            description="8 to 72 characters"
            autoComplete="new-password"
            required
            value={password}
            error={passwordError}
            onChange={(event) => {
              setPassword(event.currentTarget.value)
              setPasswordError(null)
            }}
          />
          <PasswordInput
            label="Repeat the new password"
            autoComplete="new-password"
            required
            value={confirm}
            error={confirmError}
            onChange={(event) => {
              setConfirm(event.currentTarget.value)
              setConfirmError(null)
            }}
          />
          <Button type="submit" loading={submitting} fullWidth>
            Change password
          </Button>
        </Stack>
      </form>

      <Text size="sm" ta="center" mt="xs">
        <Anchor component={Link} to="/login" underline="always">
          Back to sign in
        </Anchor>
      </Text>
    </AuthLayout>
  )
}
