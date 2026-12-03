import { createTheme, type CSSVariablesResolver, type MantineColorsTuple } from '@mantine/core'

// One place for the look of the whole app, taken from the redesigned prototype
// (docs/prototype/campus-hub-redesign.html). Change colors and fonts here, not in single pages.

// Shades of the prototype's accent blue (#1f5fd0 is index 6, the one Mantine uses for buttons).
const campus: MantineColorsTuple = [
  '#e3ecfc',
  '#c9d9f8',
  '#a3bff2',
  '#7aa3ec',
  '#5487e2',
  '#3672d9',
  '#1f5fd0',
  '#1a51b3',
  '#163f8f',
  '#10306d',
]

export const theme = createTheme({
  primaryColor: 'campus',
  colors: { campus },
  // The prototype's blue (#1f5fd0, index 6) in both modes. Mantine's default uses the darker index 8 for buttons
  // in dark mode; the team preferred the lighter blue. White text on it is 5.82:1, above WCAG AA (4.5:1).
  primaryShade: { light: 6, dark: 6 },
  // Bug fixed (#467): filled badges and buttons always had white text, which fails WCAG AA on light colours
  // (green 2.36:1, teal 2.55:1, yellow 1.86:1). Fix: Mantine now picks black or white text per background.
  // 0.179 is the luminance where white and black give the same contrast, so whichever it picks is at least
  // 4.58:1, whatever colour a teammate uses (Mantine's default 0.3 would still leave blue.6 at 3.56:1).
  autoContrast: true,
  luminanceThreshold: 0.179,
  // Mantine animations (modals, drawers, collapses) stop when the operating system asks for reduced motion.
  respectReducedMotion: true,
  defaultRadius: 'md',
  fontFamily: '"Google Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
  fontFamilyMonospace: '"Google Sans Code", ui-monospace, Menlo, Consolas, monospace',
  headings: { fontFamily: '"Google Sans", system-ui, -apple-system, "Segoe UI", sans-serif', fontWeight: '600' },
})

// Page background and surfaces from the prototype, for light and dark mode.
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    '--mantine-color-body': '#f4f6fa',
    '--app-surface': '#ffffff',
    // Bug fixed (#467): Mantine's default dimmed grey (#868e96) was 3.07:1 on our page background, below
    // WCAG AA (4.5:1). Fix: a darker grey, set once here so every c="dimmed" text in the app gets it (5.65:1).
    '--mantine-color-dimmed': '#59636e',
    // Same bug for light yellow badges: Mantine's yellow text (#e67700) was 2.69:1 on its pale background.
    '--mantine-color-yellow-light-color': '#8a5200',
    // Bug fixed (#467 item 12): Mantine's error red (#fa5252 light, #e03131 dark) was 3.04:1 and 4.11:1 on our
    // backgrounds. Fix: red.9 here (5.04:1 on the page, 5.46:1 on white) and red.4 in dark mode (7.37:1 on a dark
    // card), so every error text (field errors, the photo error) passes AA.
    '--mantine-color-error': '#c92a2a',
  },
  dark: {
    '--mantine-color-body': '#0d1320',
    '--app-surface': '#141c2b',
    // Dark mode had the same problem (4.44:1 on dark cards); this grey gives 6.77:1.
    '--mantine-color-dimmed': '#9aa4b2',
    '--mantine-color-error': '#ff8787',
  },
})
