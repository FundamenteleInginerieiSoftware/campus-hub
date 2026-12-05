import { Alert, Anchor, Button, Code, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { IconUser } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { errorMessage } from '../api/errorMessages.ts'
import { useAuth } from '../auth/useAuth.ts'
import AuthLayout from '../components/AuthLayout.tsx'
import { canReturnTo, homeFor } from '../layout/navigation.ts'

// Dev seed accounts (api-contract §3). The quick-fill buttons only exist in `npm run dev`, never in the build.
const DEMO_ACCOUNTS = ['student1@campus.test', 'student2@campus.test', 'admin@campus.test']

export default function LoginPage() {
  const { user, login } = useAuth()
  const location = useLocation()
  // Set by RegisterPage when the account was created but the automatic login after it failed (#364).
  const registeredEmail = (location.state as { registeredEmail?: string } | null)?.registeredEmail ?? null
  const [email, setEmail] = useState(registeredEmail ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // The page the user tried to open before being sent here (set by RequireAuth, path + query string), or null.
  const from = (location.state as { from?: string } | null)?.from ?? null

  if (user) {
    return <Navigate to={from && canReturnTo(user.role, from) ? from : homeFor(user.role)} replace />
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    // 5 Dec critique, F12: with `required` the browser showed its own "Please fill out this field" bubble, in another
    // style and language. The form has noValidate now and says it next to the field, in the app's words.
    const missingEmail = email.trim() === '' ? 'Enter your university email.' : null
    const missingPassword = password === '' ? 'Enter your password.' : null
    setEmailError(missingEmail)
    setPasswordError(missingPassword)
    if (missingEmail || missingPassword) return
    setSubmitting(true)
    try {
      // On success the user is set and the <Navigate> above picks the page (the saved one or the role's home).
      await login(email, password)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout title="Sign in" subtitle="Book lab equipment by the half hour and report anything broken.">
      <form onSubmit={handleSubmit} noValidate>
        <Stack>
          {registeredEmail && !error && (
            <Alert color="green">Your account was created. Sign in to continue.</Alert>
          )}
          {error && <Alert color="red">{error}</Alert>}
          <TextInput
            label="University email"
            type="email"
            autoComplete="username"
            required
            value={email}
            error={emailError}
            onChange={(event) => {
              setEmail(event.currentTarget.value)
              setEmailError(null)
            }}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            error={passwordError}
            onChange={(event) => {
              setPassword(event.currentTarget.value)
              setPasswordError(null)
            }}
          />
          <Button type="submit" loading={submitting} fullWidth>
            Sign in
          </Button>
        </Stack>
      </form>

      <Text size="sm" ta="center" mt="xs">
        <Anchor component={Link} to="/forgot-password" underline="always">
          Forgot password?
        </Anchor>
      </Text>

      <Text size="sm" ta="center" mt="xs">
        New here?{' '}
        <Anchor component={Link} to="/register" underline="always">
          Create an account
        </Anchor>
      </Text>

      {import.meta.env.DEV && (
        <Stack gap={4} mt="md">
          <Text size="xs" c="dimmed">
            Test accounts (password: <Code>password</Code>)
          </Text>
          {/* size "compact-sm" instead of "xs": same full-width buttons with the full e-mail, a little shorter, so the
              page fits a laptop screen (657 px) without a scroll bar. Only shown in npm run dev, never in the build.
              5 Dec critique F38: with a grey border on white they looked like more fields to fill in. Now they are
              light grey buttons with a person icon and "Fill" on the right, so they read as "click to fill the form". */}
          {DEMO_ACCOUNTS.map((account) => (
            <Button
              key={account}
              variant="light"
              color="gray"
              size="compact-sm"
              justify="space-between"
              // No border, also in dark mode where colour rule 7 (theme.css) outlines light buttons: a border is
              // exactly what made them look like inputs.
              style={{ border: 'none' }}
              rightSection={
                <Text span size="xs" c="dimmed" aria-hidden="true">
                  Fill
                </Text>
              }
              onClick={() => {
                setEmail(account)
                setPassword('password')
              }}
            >
              {/* The icon sits inside the label: with justify="space-between" a leftSection would push the e-mail
                  to the middle. A <span>, not a Mantine Group (a <div>), because a button may only hold inline content. */}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <IconUser size={14} aria-hidden="true" />
                {account}
              </span>
            </Button>
          ))}
        </Stack>
      )}
    </AuthLayout>
  )
}
