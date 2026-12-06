import { Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconMailForward } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { MAX_BODY_LENGTH, MAX_SUBJECT_LENGTH, sendAdminMessage } from '../api/notifications.ts'
import ErrorAlert from './ErrorAlert.tsx'

export interface ContactUserModalProps {
  /** Recipient user ID. */
  userId: number
  /** Optional display label (e.g. full name or e-mail) shown under the modal title. */
  recipientLabel?: string
  /** Optional prefilled subject, e.g. "About your booking of Rigol DS1054Z #1". */
  initialSubject?: string
  /** Defaults to true so callers can either mount conditionally or toggle `opened`. */
  opened?: boolean
  onClose: () => void
  /** Optional callback fired right after the message is sent successfully. */
  onSent?: () => void
}

interface ContactUserFormProps {
  userId: number
  recipientLabel?: string
  initialSubject: string
  sending: boolean
  setSending: (sending: boolean) => void
  onClose: () => void
  onSent?: () => void
}

function ContactUserForm({
  userId,
  recipientLabel,
  initialSubject,
  sending,
  setSending,
  onClose,
  onSent,
}: ContactUserFormProps) {
  const [subject, setSubject] = useState(initialSubject)
  const [body, setBody] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmedSubject = subject.trim()
    const trimmedBody = body.trim()

    if (!trimmedSubject) {
      setValidationError('Please enter a subject.')
      return
    }
    if (trimmedSubject.length > MAX_SUBJECT_LENGTH) {
      setValidationError(`Subject must be at most ${MAX_SUBJECT_LENGTH} characters.`)
      return
    }
    if (!trimmedBody) {
      setValidationError('Please write a message before sending.')
      return
    }
    if (trimmedBody.length > MAX_BODY_LENGTH) {
      setValidationError(`Message must be at most ${MAX_BODY_LENGTH} characters.`)
      return
    }

    setSending(true)
    setError(null)
    setValidationError(null)
    try {
      await sendAdminMessage(userId, { subject: trimmedSubject, body: trimmedBody })
      onSent?.()
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          To:{' '}
          <Text span fw={600} c="var(--mantine-color-text)">
            {recipientLabel ?? `User #${userId}`}
          </Text>
        </Text>

        {error ? <ErrorAlert error={error} /> : null}
        {validationError ? (
          // Bug fixed (#468): plain c="red" was 3.28:1 on white; --mantine-color-error is WCAG AA in both themes.
          <Text size="sm" c="var(--mantine-color-error)">
            {validationError}
          </Text>
        ) : null}

        <TextInput
          label="Subject"
          placeholder="e.g. About your booking of Rigol DS1054Z #1"
          value={subject}
          onChange={(e) => {
            setSubject(e.currentTarget.value)
            if (validationError) setValidationError(null)
          }}
          maxLength={MAX_SUBJECT_LENGTH}
          description={`${subject.trim().length} / ${MAX_SUBJECT_LENGTH} characters`}
          required
          disabled={sending}
        />

        <Textarea
          label="Message"
          placeholder="Write a short, clear message for the student..."
          value={body}
          onChange={(e) => {
            setBody(e.currentTarget.value)
            if (validationError) setValidationError(null)
          }}
          minRows={4}
          autosize
          maxLength={MAX_BODY_LENGTH}
          description={`${body.trim().length} / ${MAX_BODY_LENGTH} characters`}
          required
          disabled={sending}
        />

        <Text size="xs" c="dimmed">
          Delivered as a live in-app notification and by e-mail (when e-mail notifications are enabled).
        </Text>

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button type="submit" leftSection={<IconMailForward size={16} />} loading={sending}>
            Send message
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

/**
 * Shared admin modal for contacting a student (#432).
 *
 * Used by Matei's Reservations desk and Stefania's admin Incident queue. Calls Liviu's
 * `POST /api/v1/admin/notifications/users/{userId}` endpoint, which sends both a live in-app
 * toast and an e-mail (in prod, unless the user opted out) and records `ADMIN_MESSAGE_SENT` in
 * the audit log.
 */
export default function ContactUserModal({
  userId,
  recipientLabel,
  initialSubject = '',
  opened = true,
  onClose,
  onSent,
}: ContactUserModalProps) {
  const isPhone = useMediaQuery('(max-width: 36em)')
  const [sending, setSending] = useState(false)

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Contact student"
      centered
      fullScreen={isPhone}
      closeOnClickOutside={!sending}
      closeOnEscape={!sending}
      withCloseButton={!sending}
    >
      {/* Keyed mount resets form state cleanly on open/recipient change without a setState effect. */}
      {opened ? (
        <ContactUserForm
          key={`${userId}:${initialSubject}`}
          userId={userId}
          recipientLabel={recipientLabel}
          initialSubject={initialSubject}
          sending={sending}
          setSending={setSending}
          onClose={onClose}
          onSent={onSent}
        />
      ) : null}
    </Modal>
  )
}
