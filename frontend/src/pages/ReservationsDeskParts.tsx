import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Paper,
  PinInput,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { IconAlertTriangle, IconCircleCheckFilled } from '@tabler/icons-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client.ts'
import { errorMessage } from '../api/errorMessages.ts'
import { verifyPickupPass, type VerifiedStudent } from '../api/pickupPass.ts'
import { cancelDeskReservation } from '../api/reservationDesk.ts'
import type { Reservation } from '../api/reservations.ts'
import { cancelDeskErrorMessage, formatDeskSlot, parsePositiveUserId } from './reservationsDeskHelpers.ts'

// Lazy-loaded so the QR scanner and zxing-wasm glue stay out of the main bundle until an admin opens the camera.
const ScanPassPanel = lazy(() => import('./ScanPassPanel.tsx').then((m) => ({ default: m.ScanPassPanel })))

type Props = {
  // When set, the dialog verifies that specific student from a table row;
  // when omitted (top-bar "Scan student pass"), it accepts any student's QR or typed ID + code.
  userId?: number
  studentName?: string
  onClose: () => void
  onVerified: (student: VerifiedStudent) => void
}

// Verifies a student's 6-digit pickup pass (typed or scanned as QR) against Matei's PickupPassService.
// Row-level verify starts on typing; top-bar "Scan student pass" opens straight to the camera for kiosk use.
export function VerifyStudentDialog({ userId, studentName, onClose, onVerified }: Props) {
  const isAnyStudent = userId === undefined
  const [typedUserId, setTypedUserId] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'type' | 'scan'>(isAnyStudent ? 'scan' : 'type')
  const userIdBox = useRef<HTMLInputElement>(null)
  const firstBox = useRef<HTMLInputElement>(null)
  // Guards against double submits within the same render tick (e.g. auto-submit + Enter key).
  const submitting = useRef(false)

  // The inputs are disabled while checking, which drops focus: after an error in type mode,
  // focus Student ID if it is still empty, otherwise focus the first code box to re-type at once.
  useEffect(() => {
    if (busy || !error || mode !== 'type') return
    if (isAnyStudent && parsePositiveUserId(userIdBox.current?.value ?? '') === null) {
      userIdBox.current?.focus()
    } else {
      firstBox.current?.focus()
    }
  }, [busy, error, isAnyStudent, mode])

  async function submit(targetUserId: number, raw: string, fromScan: boolean) {
    // A pasted "493 027" arrives with the space; only the digits count.
    const code = raw.replace(/\s+/g, '')
    if (code.length !== 6 || submitting.current) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      const student = await verifyPickupPass(targetUserId, code)
      setValue('')
      onVerified(student)
      onClose()
    } catch (err) {
      setValue('')
      setError(
        err instanceof ApiError && err.code === 'PICKUP_CODE_INVALID'
          ? isAnyStudent && !fromScan
            ? 'The student ID or code is wrong, or the code has expired. Check the ID and ask the student for the new code.'
            : 'The code is wrong or has expired. Ask the student for the new one.'
          : errorMessage(err),
      )
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function close() {
    if (busy) return
    setTypedUserId('')
    setValue('')
    setError(null)
    onClose()
  }

  const parsedTypedUserId = parsePositiveUserId(typedUserId)
  const canSubmitManual = parsedTypedUserId !== null && value.replace(/\s+/g, '').length === 6

  const title = isAnyStudent
    ? 'Scan student pass'
    : studentName
      ? `Verify ${studentName} (#${userId})`
      : `Verify student #${userId}`

  return (
    <Modal
      opened
      onClose={close}
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
      withCloseButton={!busy}
      title={title}
      centered
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (mode === 'type' && isAnyStudent && parsedTypedUserId !== null) {
            void submit(parsedTypedUserId, value, false)
          }
        }}
      >
        <Stack align="center">
          <SegmentedControl
            aria-label="Verification method"
            value={mode}
            onChange={(next) => {
              setError(null)
              setMode(next as 'type' | 'scan')
            }}
            data={[
              { label: 'Type code', value: 'type' },
              { label: 'Scan QR', value: 'scan' },
            ]}
            disabled={busy}
          />
          {mode === 'scan' ? (
            <Suspense
              fallback={
                <Center py="md">
                  <Loader size="sm" />
                </Center>
              }
            >
              <ScanPassPanel
                userId={userId}
                paused={busy}
                onScan={(scanned) => void submit(scanned.userId, scanned.code, true)}
                onUnavailable={(message) => {
                  setError(message)
                  setMode('type')
                }}
              />
            </Suspense>
          ) : (
            <>
              {isAnyStudent && (
                <TextInput
                  label="Student ID"
                  placeholder="e.g. 4"
                  inputMode="numeric"
                  autoFocus
                  ref={userIdBox}
                  value={typedUserId}
                  onChange={(e) => {
                    // Only digits belong in a numeric user id; strip spaces or letters on paste.
                    setTypedUserId(e.currentTarget.value.replace(/\D+/g, ''))
                  }}
                  disabled={busy}
                  w="100%"
                />
              )}
              <Text size="sm" c="dimmed" ta="center">
                {isAnyStudent
                  ? 'Enter the student ID and the 6-digit code shown on their Pickup pass page.'
                  : 'Ask the student for the 6-digit code on their Pickup pass page.'}
              </Text>
              <PinInput
                length={6}
                type="number"
                oneTimeCode
                autoFocus={!isAnyStudent}
                ref={firstBox}
                value={value}
                onChange={(next) => {
                  setValue(next)
                  // Checked here, not in onComplete: a pasted code did not trigger onComplete in testing.
                  const targetId = isAnyStudent ? parsePositiveUserId(typedUserId) : userId
                  if (targetId !== null) {
                    void submit(targetId, next, false)
                  }
                }}
                disabled={busy}
                aria-label="Pickup code"
              />
            </>
          )}
          {error && (
            <Alert color="red" icon={<IconAlertTriangle size={18} />} w="100%">
              {error}
            </Alert>
          )}
          <Group justify="center" gap="sm">
            <Button variant="default" onClick={close} disabled={busy}>
              Cancel
            </Button>
            {isAnyStudent && mode === 'type' && (
              <Button type="submit" loading={busy} disabled={!canSubmitManual}>
                Verify
              </Button>
            )}
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

// The name and a green check, shown in the Student column once the code was right.
export function VerifiedMark({ student }: { student: VerifiedStudent }) {
  return (
    <Text fw={500} title={student.email}>
      {student.fullName}{' '}
      <IconCircleCheckFilled size={16} color="var(--mantine-color-teal-6)" style={{ verticalAlign: 'text-bottom' }} />
    </Text>
  )
}

type CancelDialogProps = {
  reservation: Reservation
  assetName: string
  studentName: string
  onClose: () => void
  onCancelled: () => void
  onStaleRow?: () => void
}

// Confirmation modal for cancelling a CONFIRMED reservation from the admin desk.
// Calls cancelDeskReservation -> Calin's POST /api/v1/reservations/{id}/cancel, which authorizes
// ADMIN via loadOwnedOrAdminForUpdate (including after startTime and for an admin's own bookings).
export function CancelDeskReservationDialog({
  reservation,
  assetName,
  studentName,
  onClose,
  onCancelled,
  onStaleRow,
}: CancelDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)

  function close() {
    if (busy) return
    setError(null)
    onClose()
  }

  async function handleConfirm() {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      await cancelDeskReservation(reservation.id)
      onCancelled()
    } catch (err) {
      setError(cancelDeskErrorMessage(err))
      // After a 404/409 the booking has usually changed state on the server; refresh the desk behind the modal.
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
        onStaleRow?.()
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <Modal
      opened
      onClose={close}
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
      withCloseButton={!busy}
      title={`Cancel reservation #${reservation.id}`}
      centered
    >
      <Stack gap="md">
        <Text size="sm">
          Are you sure you want to cancel reservation{' '}
          <Text span fw={600}>
            #{reservation.id}
          </Text>
          ? The time slot will become free again and the booking owner will be notified if this belongs to another user.
        </Text>

        <Paper withBorder p="sm" radius="sm" bg="var(--app-surface)">
          <Stack gap={4}>
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                Equipment
              </Text>
              <Text size="sm" fw={500} ta="right">
                {assetName}
              </Text>
            </Group>
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                Student
              </Text>
              <Text size="sm" fw={500} ta="right">
                {studentName}
              </Text>
            </Group>
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                Time slot
              </Text>
              <Text size="sm" fw={500} ta="right">
                {formatDeskSlot(reservation.startTime, reservation.endTime)}
              </Text>
            </Group>
          </Stack>
        </Paper>

        {error && (
          <Alert color="red" icon={<IconAlertTriangle size={18} />}>
            {error}
          </Alert>
        )}

        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={close} disabled={busy}>
            Keep booking
          </Button>
          <Button color="red" onClick={handleConfirm} loading={busy}>
            Cancel reservation
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
