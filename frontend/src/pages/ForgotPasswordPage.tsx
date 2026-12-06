import { Alert, Anchor, Button, Stack, Text, TextInput } from '@mantine/core'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../api/client.ts'
import { errorMessage } from '../api/errorMessages.ts'
import { requestPasswordReset } from '../api/passwordReset.ts'
import AuthLayout from '../components/AuthLayout.tsx'

// Matches Login/Register on blank input and catches malformed addresses before hitting the API.
function emailProblem(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed === '') {
    return 'Enter your university email.'
  }
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(trimmed)) {
    return 'Enter a valid university email address.'
  }
  return null
}

// "Forgot password?" from the login page (#430). Public route /forgot-password (Stefania's router).
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    // Bug fixed (#471, F12): `required` + `type="email"` without `noValidate` showed the browser's own
    // pop-up instead of an inline message under the field. Fix: validate here and set `emailError` like LoginPage.
    const problem = emailProblem(email)
    setEmailError(problem)
    if (problem) {
      return
    }
    setSubmitting(true)
    try {
      await requestPasswordReset(email.trim())
      setSent(true)
    } catch (err) {
      // More specific than the generic text in Stefania's errorMessages.ts: the rate limit counts per network.
      setError(
        err instanceof ApiError && err.code === 'RATE_LIMIT_EXCEEDED'
          ? 'Too many requests from this network. Wait a few minutes and try again.'
          : errorMessage(err),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your university email and we will send you a link to set a new one."
    >
      {sent ? (
        // The same text whether the e-mail has an account or not: the backend answers 204 either way, so
        // nobody can use this page to find out who is registered.
        <Alert color="green">
          If that e-mail has an account, a link is on its way. It works once, for 30 minutes. Check your spam folder
          too.
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <Stack>
            {error && <Alert color="red">{error}</Alert>}
            <TextInput
              label="University email"
              type="email"
              autoComplete="username"
              required
              maxLength={255}
              value={email}
              error={emailError}
              onChange={(event) => {
                setEmail(event.currentTarget.value)
                setEmailError(null)
              }}
            />
            <Button type="submit" loading={submitting} fullWidth>
              Send the link
            </Button>
          </Stack>
        </form>
      )}

      <Text size="sm" ta="center" mt="xs">
        Remembered it?{' '}
        <Anchor component={Link} to="/login" underline="always">
          Sign in
        </Anchor>
      </Text>
    </AuthLayout>
  )
}
