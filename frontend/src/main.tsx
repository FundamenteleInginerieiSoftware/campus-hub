// Fonts served by our own app instead of Google Fonts (#467): no extra request to a third-party host before
// the page can paint, and no visitor IP sent to Google. Each file only downloads the scripts a page needs
// (unicode-range), so Romanian letters come from the Latin-extended file. Family names match theme.ts.
import '@fontsource/google-sans/400.css'
import '@fontsource/google-sans/500.css'
import '@fontsource/google-sans/600.css'
import '@fontsource/google-sans/700.css'
import '@fontsource/google-sans-code/400.css'
import '@fontsource/google-sans-code/500.css'
import '@mantine/core/styles.css'
// After Mantine's styles, so the app's colour rules (dark-mode badges) win over Mantine's defaults.
import './theme.css'
import { MantineProvider } from '@mantine/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App.tsx'
import AuthProvider from './auth/AuthProvider.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { cssVariablesResolver, theme } from './theme.ts'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} defaultColorScheme="auto">
      <BrowserRouter>
        {/* Last safety net: an error outside the page area (e.g. a login page chunk) gets "Reload page" too. */}
        <ErrorBoundary>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ErrorBoundary>
      </BrowserRouter>
    </MantineProvider>
  </StrictMode>,
)
