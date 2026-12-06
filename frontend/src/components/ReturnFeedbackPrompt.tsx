import { ActionIcon, Button, Group, Stack, Text, Textarea } from '@mantine/core'
import { IconCheck, IconThumbDown, IconThumbUp } from '@tabler/icons-react'
import { useState } from 'react'
import { ApiError } from '../api/client.ts'
import { giveReturnFeedback } from '../api/incidents.ts'
import ErrorAlert from './ErrorAlert.tsx'

// Same limit as the backend (ReturnFeedbackRequest, VARCHAR(500)).
const MAX_NOTE = 500

type Props = {
  reservationId: number
  /** Called once the answer is saved (or was already saved), so the page can hide the prompt for this booking. */
  onAnswered?: (ok: boolean) => void
}

/**
 * "Was it working?" for one RETURNED booking (#409). Calin mounts it on the returned rows of My reservations
 * (#469 P2-6); to skip bookings that already have an answer, load the ids once with
 * `fetchAnsweredReturnFeedback()` and don't render the prompt for them.
 *
 * Thumbs up is saved at once. Thumbs down opens an optional note first: it becomes a complaint on the
 * Equipment health page, so a few words help the admin.
 */
export default function ReturnFeedbackPrompt({ reservationId, onAnswered }: Props) {
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [answered, setAnswered] = useState(false)

  async function send(ok: boolean) {
    if (sending) return
    setSending(true)
    setError(null)
    try {
      await giveReturnFeedback(reservationId, ok, ok ? null : note.trim() || null)
      setAnswered(true)
      onAnswered?.(ok)
    } catch (err) {
      // Answered in another tab meanwhile: nothing left to ask, so treat it like a success.
      if (err instanceof ApiError && err.code === 'FEEDBACK_ALREADY_GIVEN') {
        setAnswered(true)
        onAnswered?.(ok)
      } else {
        setError(err)
      }
    } finally {
      setSending(false)
    }
  }

  if (answered) {
    return (
      <Group gap={4} wrap="nowrap" role="status">
        <IconCheck size={14} aria-hidden="true" />
        <Text size="xs" c="dimmed">
          Thanks for the feedback.
        </Text>
      </Group>
    )
  }

  return (
    <Stack gap={6}>
      <Group gap="xs" wrap="nowrap">
        <Text size="xs" c="dimmed">
          Was it working?
        </Text>
        <ActionIcon
          variant="light"
          color="green"
          aria-label={`Yes, it was working (booking #${reservationId})`}
          onClick={() => send(true)}
          disabled={sending}
        >
          <IconThumbUp size={16} />
        </ActionIcon>
        <ActionIcon
          variant="light"
          color="red"
          aria-label={`No, something was wrong (booking #${reservationId})`}
          aria-expanded={noteOpen}
          onClick={() => setNoteOpen(true)}
          disabled={sending}
        >
          <IconThumbDown size={16} />
        </ActionIcon>
      </Group>
      {noteOpen && (
        <>
          <Textarea
            label="What was wrong? (optional)"
            size="xs"
            autosize
            minRows={2}
            maxLength={MAX_NOTE}
            value={note}
            onChange={(event) => setNote(event.currentTarget.value)}
            disabled={sending}
          />
          <Group gap="xs">
            <Button size="compact-xs" variant="default" onClick={() => setNoteOpen(false)} disabled={sending}>
              Cancel
            </Button>
            {/* Colour rule 7: sending feedback destroys nothing, so the dialog's main action is campus blue; red stays
                on the thumbs-down above, where it means "something was wrong". */}
            <Button size="compact-xs" onClick={() => send(false)} loading={sending}>
              Send
            </Button>
          </Group>
        </>
      )}
      <ErrorAlert error={error} />
    </Stack>
  )
}
