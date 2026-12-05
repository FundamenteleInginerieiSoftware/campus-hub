import { Anchor, Button, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { passwordProblem, register } from '../api/auth.ts'
import { useAuth } from '../auth/useAuth.ts'
import AuthLayout from '../components/AuthLayout.tsx'
import ErrorAlert from '../components/ErrorAlert.tsx'

export default function RegisterPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  if (user) {
    return <Navigate to="/" replace />
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    // Same as Login (5 Dec critique, F12): noValidate, and the empty fields are named next to them.
    const missingName = fullName.trim() === '' ? 'Enter your full name.' : null
    const missingEmail = email.trim() === '' ? 'Enter your university email.' : null
    const problem = passwordProblem(password)
    setNameError(missingName)
    setEmailError(missingEmail)
    setPasswordError(problem)
    if (missingName || missingEmail || problem) {
      return
    }

    setSubmitting(true)
    try {
      // The backend always creates a STUDENT; admins are only added by an admin.
      await register(email, password, fullName)
    } catch (err) {
      setError(err)
      setSubmitting(false)
      return
    }
    try {
      // Log straight in with the same credentials, so the new student lands on the start page.
      await login(email, password)
      navigate('/', { replace: true })
    } catch {
      // #364: the account exists now, so showing the error on this form would make the student register
      // again and get EMAIL_TAKEN. Send them to the login page instead, where they can simply try again.
      navigate('/login', { replace: true, state: { registeredEmail: email } })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Use your university email. New accounts are students; admins are added by an admin."
    >
      <form onSubmit={handleSubmit} noValidate>
        <Stack>
          <ErrorAlert error={error} />
          <TextInput
            label="Full name"
            autoComplete="name"
            placeholder="Maria Ionescu"
            required
            maxLength={100}
            value={fullName}
            error={nameError}
            onChange={(event) => {
              setFullName(event.currentTarget.value)
              setNameError(null)
            }}
          />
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
          <PasswordInput
            label="Password"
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
          <Button type="submit" loading={submitting} fullWidth>
            Create account
          </Button>
        </Stack>
      </form>

      <Text size="sm" ta="center" mt="xs">
        Already have an account?{' '}
        <Anchor component={Link} to="/login" underline="always">
          Sign in
        </Anchor>
      </Text>
    </AuthLayout>
  )
}
