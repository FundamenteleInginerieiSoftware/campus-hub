import { Alert, Button, Text } from '@mantine/core'
import { IconAlertTriangle, IconRefresh } from '@tabler/icons-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { failed: boolean }

/**
 * Catches a page that fails while loading or drawing, and offers a reload instead of a blank white screen.
 *
 * Bug fixed (Matei's 5 Dec bug hunt on #467): every page after the login is a lazy chunk (#474). After a deploy the
 * old chunk file names are gone (or the network drops for a second), the import fails, and with no error boundary
 * React unmounted the whole app into an empty page. AppLayout puts one around the page area (keyed by the path, so
 * moving to another menu entry clears the error), main.tsx one around the whole app.
 *
 * A class component on purpose: React only lets class components catch errors in their children
 * (getDerivedStateFromError); there is no hook for it.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept in the browser console for whoever debugs it; the user only sees the message below.
    console.error('Page failed to load', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Alert color="red" icon={<IconAlertTriangle size={18} />} title="This page could not be loaded" m="md">
        <Text size="sm" mb="sm">
          The app may have been updated, or the connection dropped for a moment. Reloading usually fixes it.
        </Text>
        <Button leftSection={<IconRefresh size={16} />} onClick={() => window.location.reload()}>
          Reload page
        </Button>
      </Alert>
    )
  }
}
