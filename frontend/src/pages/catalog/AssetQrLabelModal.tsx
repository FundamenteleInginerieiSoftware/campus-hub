import { Button, Divider, Group, Modal, Paper, Stack, Text, Title } from '@mantine/core'
import { IconPrinter } from '@tabler/icons-react'
import { QRCodeSVG } from 'qrcode.react'
import type { Asset } from '../../api/catalog.ts'

interface AssetQrLabelModalProps {
  asset: Asset | null
  opened: boolean
  onClose: () => void
}

/**
 * Printable QR sticker modal for an equipment asset (#403).
 *
 * Encodes `${window.location.origin}/catalog/${asset.id}` so scanning the physical sticker
 * on a lab unit opens its AssetDetailsPage (with Book + Report a problem buttons).
 * Always renders dark-on-white for reliable camera scanning even in dark mode, and injects
 * a scoped @media print rule while open so `window.print()` prints only the label card.
 */
export default function AssetQrLabelModal({ asset, opened, onClose }: AssetQrLabelModalProps) {
  if (!asset) {
    return null
  }

  const assetUrl = `${window.location.origin}/catalog/${asset.id}`

  return (
    <Modal opened={opened} onClose={onClose} title="Printable QR Asset Label" centered size="sm">
      {opened && (
        <style>{`
          @media print {
            /* Collapse the app root (Mantine portals modals outside #root) so tall pages
               like AssetDetailsPage don't emit trailing blank pages. */
            #root {
              display: none !important;
            }
            body * {
              visibility: hidden !important;
            }
            .asset-qr-label-printable,
            .asset-qr-label-printable * {
              visibility: visible !important;
            }
            .asset-qr-label-printable {
              position: fixed !important;
              left: 16px !important;
              top: 16px !important;
              width: 320px !important;
              border: 1px solid #000 !important;
              background: #fff !important;
              color: #000 !important;
              box-shadow: none !important;
            }
          }
        `}</style>
      )}

      <Stack gap="md">
        {/* Always black-on-white (even in dark theme) so phone cameras scan the QR reliably and
            printing on a sticker sheet has crisp contrast. */}
        <Paper
          className="asset-qr-label-printable"
          withBorder
          p="lg"
          radius="md"
          style={{ background: '#fff', color: '#111' }}
        >
          <Stack align="center" gap="xs">
            <Text size="xs" fw={700} tt="uppercase" style={{ color: '#555', letterSpacing: '0.06em' }}>
              Campus Equipment Hub
            </Text>

            <div style={{ background: '#fff', padding: 8, borderRadius: 6 }}>
              <QRCodeSVG
                value={assetUrl}
                size={180}
                level="M"
                marginSize={0}
                role="img"
                aria-label={`QR code for ${asset.name}`}
              />
            </div>

            {/* Mantine Modal title is h2, so order={3} size="h4" avoids an h2 -> h4 heading skip (#482 review). */}
            <Title order={3} size="h4" ta="center" style={{ color: '#111', lineHeight: 1.25 }}>
              {asset.name}
            </Title>

            <Text size="sm" ta="center" style={{ color: '#333' }}>
              {asset.model} · Room {asset.labRoomCode}
            </Text>

            <Divider w="100%" my={2} color="#ddd" />

            <Text size="sm" fw={700} ff="monospace" style={{ color: '#111' }}>
              S/N: {asset.serialNumber}
            </Text>

            <Text size="xs" ff="monospace" ta="center" style={{ color: '#555', wordBreak: 'break-all' }}>
              {assetUrl}
            </Text>
          </Stack>
        </Paper>

        <Text size="xs" c="dimmed" ta="center">
          Scan with any phone camera to open this asset&apos;s page (Book / Report a problem).
        </Text>

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
            Print label
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
