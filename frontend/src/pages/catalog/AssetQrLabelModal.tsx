import { Button, Divider, Group, Modal, Paper, Stack, Text, Title } from '@mantine/core'
import { IconPrinter } from '@tabler/icons-react'
import { QRCodeSVG } from 'qrcode.react'
import { useRef } from 'react'
import type { Asset } from '../../api/catalog.ts'

interface AssetQrLabelModalProps {
  asset: Asset | null
  opened: boolean
  onClose: () => void
}

const PRINT_STYLES = `
  @page { margin: 12mm; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #111;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  .label {
    width: 320px;
    padding: 20px;
    border: 1px solid #111;
    border-radius: 8px;
    text-align: center;
    box-sizing: border-box;
    background: #fff;
  }
  .brand {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #555;
    margin: 0 0 12px;
  }
  .qr {
    display: inline-block;
    padding: 8px;
    background: #fff;
    margin-bottom: 10px;
  }
  .name {
    font-size: 16px;
    font-weight: 700;
    line-height: 1.25;
    margin: 0 0 4px;
    color: #111;
  }
  .meta {
    font-size: 13px;
    color: #333;
    margin: 0 0 10px;
  }
  hr {
    border: 0;
    border-top: 1px solid #ddd;
    margin: 10px 0;
  }
  .serial {
    font-size: 13px;
    font-weight: 700;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    margin: 0 0 6px;
    color: #111;
  }
  .url {
    font-size: 11px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    color: #555;
    word-break: break-all;
    margin: 0;
  }
`

function appendTextEl(doc: Document, parent: HTMLElement, tag: string, className: string, text: string) {
  const el = doc.createElement(tag)
  el.className = className
  el.textContent = text
  parent.appendChild(el)
}

/**
 * Printable QR sticker modal for an equipment asset (#403).
 *
 * Encodes `${window.location.origin}/catalog/${asset.id}` so scanning the physical sticker
 * on a lab unit opens its AssetDetailsPage (with Book + Report a problem buttons).
 * Always renders dark-on-white for reliable camera scanning even in dark mode, and prints
 * through a temporary hidden iframe so Mantine Modal transforms and dark-mode styles cannot
 * clip or blank the printed page.
 */
export default function AssetQrLabelModal({ asset, opened, onClose }: AssetQrLabelModalProps) {
  const qrWrapperRef = useRef<HTMLDivElement>(null)

  if (!asset) {
    return null
  }

  const assetUrl = `${window.location.origin}/catalog/${asset.id}`

  // Bug fixed: printing via @media print + position: fixed inside Mantine's Modal broke in Chrome
  // Print Preview because the modal's CSS transform/overflow traps fixed children and dark mode
  // leaves the page background dark. Fix: print from a clean hidden iframe built with DOM APIs.
  const handlePrint = () => {
    const svg = qrWrapperRef.current?.querySelector('svg')
    if (!svg) return

    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.position = 'fixed'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.style.visibility = 'hidden'
    document.body.appendChild(iframe)

    const doc = iframe.contentDocument
    const win = iframe.contentWindow
    if (!doc || !win) {
      iframe.remove()
      return
    }

    doc.open()
    doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>')
    doc.close()

    doc.title = `${asset.name} — QR Label`
    const styleEl = doc.createElement('style')
    styleEl.textContent = PRINT_STYLES
    doc.head.appendChild(styleEl)

    const card = doc.createElement('div')
    card.className = 'label'
    appendTextEl(doc, card, 'p', 'brand', 'Campus Equipment Hub')

    const qrBox = doc.createElement('div')
    qrBox.className = 'qr'
    qrBox.appendChild(doc.importNode(svg, true))
    card.appendChild(qrBox)

    appendTextEl(doc, card, 'h1', 'name', asset.name)
    appendTextEl(doc, card, 'p', 'meta', `${asset.model} · Room ${asset.labRoomCode}`)
    card.appendChild(doc.createElement('hr'))
    appendTextEl(doc, card, 'p', 'serial', `S/N: ${asset.serialNumber}`)
    appendTextEl(doc, card, 'p', 'url', assetUrl)
    doc.body.appendChild(card)

    let cleaned = false
    const cleanup = () => {
      if (cleaned) return
      cleaned = true
      iframe.remove()
    }
    win.addEventListener('afterprint', cleanup, { once: true })
    // Fallback cleanup in case a browser doesn't fire afterprint on cancelled dialogs.
    window.setTimeout(cleanup, 60_000)

    win.focus()
    win.print()
  }

  return (
    <Modal opened={opened} onClose={onClose} title="Printable QR Asset Label" centered size="sm">
      <Stack gap="md">
        {/* Always black-on-white (even in dark theme) so phone cameras scan the QR reliably and
            printing on a sticker sheet has crisp contrast. */}
        <Paper withBorder p="lg" radius="md" style={{ background: '#fff', color: '#111' }}>
          <Stack align="center" gap="xs">
            <Text size="xs" fw={700} tt="uppercase" style={{ color: '#555', letterSpacing: '0.06em' }}>
              Campus Equipment Hub
            </Text>

            <div ref={qrWrapperRef} style={{ background: '#fff', padding: 8, borderRadius: 6 }}>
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
          <Button leftSection={<IconPrinter size={16} />} onClick={handlePrint}>
            Print label
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
