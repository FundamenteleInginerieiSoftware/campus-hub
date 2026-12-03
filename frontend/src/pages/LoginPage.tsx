import { Alert, Anchor, Button, Group, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { errorMessage } from '../api/errorMessages.ts'
import { useAuth } from '../auth/useAuth.ts'
import AuthLayout from '../components/AuthLayout.tsx'

// Dev seed accounts (api-contract §3). The quick-fill buttons only exist in `npm run dev`, never in the build.
const DEMO_ACCOUNTS = ['student1@campus.test', 'student2@campus.test', 'admin@campus.test']

export default function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // Set by RegisterPage when the account was created but the automatic login after it failed (#364).
  const registeredEmail = (location.state as { registeredEmail?: string } | null)?.registeredEmail ?? null
  const [email, setEmail] = useState(registeredEmail ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // The page the user tried to open before being sent here (set by RequireAuth, path + query string), or the start page.
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  if (user) {
    return <Navigate to={from} replace />
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await login(email, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout title="Sign in" subtitle="Book lab equipment by the half hour and report anything broken.">
      <form onSubmit={handleSubmit}>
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
            onChange={(event) => setEmail(event.currentTarget.value)}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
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
            Dev accounts, password <code>password</code>
          </Text>
          {/* One row instead of three full-width buttons, so the login page fits a 768px-high screen without
              scrolling (Stefania's check while taking the #473 screenshots). The e-mail is the button's title. */}
          <Group gap={6} wrap="wrap">
            {DEMO_ACCOUNTS.map((account) => (
              <Button
                key={account}
                variant="default"
                size="compact-xs"
                title={account}
                onClick={() => {
                  setEmail(account)
                  setPassword('password')
                }}
              >
                {account.split('@')[0]}
              </Button>
            ))}
          </Group>
        </Stack>
      )}
    </AuthLayout>
  )
}
