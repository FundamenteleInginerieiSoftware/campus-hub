import { Button, CloseButton, FileButton, Group, Stack, Text } from '@mantine/core'
import { IconCamera, IconPhoto } from '@tabler/icons-react'
import { useRef } from 'react'
import { PHOTO_TYPES } from '../api/incidents.ts'

type Props = {
  label: string
  value: File | null
  onChange: (file: File | null) => void
  error: string | null
  disabled?: boolean
}

// Used by the Report a problem form and the photo panel on the incident details page (#396).
// Two buttons, not one input with capture="environment": on Android that attribute opens the camera
// directly and hides the gallery, so a student who already took the photo could not pick it.
// On a laptop "Take photo" just opens the file picker, like "Choose file".
export default function PhotoPicker({ label, value, onChange, error, disabled = false }: Props) {
  // Clearing the hidden <input>s lets the same file be picked again after removing it
  // (the browser fires no change event when the value stays the same).
  const resetCamera = useRef<() => void>(null)
  const resetFiles = useRef<() => void>(null)
  const accept = PHOTO_TYPES.join(',')

  function clear() {
    resetCamera.current?.()
    resetFiles.current?.()
    onChange(null)
  }

  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        {label}
      </Text>
      <Group gap="xs">
        <FileButton onChange={onChange} accept={accept} capture="environment" resetRef={resetCamera} disabled={disabled}>
          {(props) => (
            <Button {...props} variant="default" leftSection={<IconCamera size={16} />} disabled={disabled}>
              Take photo
            </Button>
          )}
        </FileButton>
        <FileButton onChange={onChange} accept={accept} resetRef={resetFiles} disabled={disabled}>
          {(props) => (
            <Button {...props} variant="default" leftSection={<IconPhoto size={16} />} disabled={disabled}>
              Choose file
            </Button>
          )}
        </FileButton>
        {value && (
          <Group gap={4} wrap="nowrap" style={{ minWidth: 0 }}>
            <Text size="sm" truncate maw={200}>
              {value.name}
            </Text>
            {/* size md = 28 px: "sm" was 22 px, under the 24 px minimum touch target of WCAG 2.5.8 (#467 item 12). */}
            <CloseButton size="md" aria-label="Remove the photo" onClick={clear} disabled={disabled} />
          </Group>
        )}
      </Group>
      {error ? (
        // role="alert": a screen reader reads the rejection at once (it used to appear silently). The error colour is
        // darker than plain red (#fa5252, 3.28:1 on white), so the text passes WCAG AA (#467 item 12).
        <Text size="xs" c="var(--mantine-color-error)" role="alert">
          {error}
        </Text>
      ) : (
        <Text size="xs" c="dimmed">
          JPEG, PNG or WebP. Large phone photos are made smaller automatically.
        </Text>
      )}
    </Stack>
  )
}
