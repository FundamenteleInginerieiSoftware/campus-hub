import { Alert, Badge, createTheme, Modal, rem, type CSSVariablesResolver, type MantineColorsTuple } from '@mantine/core'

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

// Dark mode surfaces, borders and text (5 Dec 2026 colour rules, docs/modules/frontend.md). Mantine's own `dark`
// palette is a neutral grey (#2e2e2e inputs and stripes, #424242 borders, #c9c9c9 text); on our navy page and cards
// it looked muddy, almost brown, and every Mantine part (inputs, borders, striped rows, menus, windows) used it.
// This is the same ten steps tinted to the page's navy (hue ~220), so all of them match without touching any page.
// Mantine uses: 0 text, 2-3 dimmed and placeholder text, 4 borders, 5 hover, 6 inputs / default buttons / stripes,
// 7 windows and menus (= --app-surface), 9 = page (--mantine-color-body). Light mode never reads this palette.
// Text on a card (#141c2b): 0 = 13.2:1, 1 = 9.6:1, 2 = 6.5:1, 3 = 4.9:1 (WCAG AA needs 4.5:1).
const dark: MantineColorsTuple = [
  '#dce3ef',
  '#b8c3d6',
  '#93a0b8',
  '#7c89a3',
  '#36435e',
  '#2a3650',
  '#1c2639',
  '#141c2b',
  '#101726',
  '#0d1320',
]

export const theme = createTheme({
  primaryColor: 'campus',
  colors: { campus, dark },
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
  components: {
    // 5 Dec critique F8 + F44: badges were ALL CAPS at 10-11 px ("OPEN", "ACTIVE"), loud and hard to read. Now
    // they show the label as written ("Open", "In repair", sentence case like the rest of the app), at 12 px
    // (11 px for size xs), a little taller so the text keeps its padding. Set once here for every page.
    Badge: Badge.extend({
      defaultProps: { tt: 'none' },
      vars: (_theme, props) => {
        const size = props.size ?? 'md'
        if (size === 'xs') return { root: { '--badge-fz': rem(11), '--badge-height': rem(18) } }
        if (size === 'sm') return { root: { '--badge-fz': rem(12), '--badge-height': rem(20) } }
        if (size === 'md') return { root: { '--badge-fz': rem(12), '--badge-height': rem(22) } }
        return { root: {} }
      },
    }),
    // Bug fixed (found by axe on the Incident queue notice): the X of a closable Mantine Alert is an icon-only
    // button with no name. Fix, once for every Alert with withCloseButton in the app.
    Alert: Alert.extend({ defaultProps: { closeButtonLabel: 'Dismiss' } }),
    // Bug fixed (#467 item 20, found by axe on every open window): the X of a Mantine Modal is an icon-only button
    // with no name, and the window's title bar is a <header>, which screen readers list as a second page banner.
    // Fix, once for every window in the app: the X is called "Close", and the title bar loses its landmark role
    // (the window itself is already a dialog with this title).
    Modal: Modal.extend({
      defaultProps: {
        closeButtonProps: { 'aria-label': 'Close' },
        attributes: { header: { role: 'presentation' } },
      },
    }),
  },
})

// Colour rule 4 (5 Dec 2026): in dark mode Mantine builds the "light" variant (light buttons such as Start repair /
// Resolve, light badges, light alerts) from a colour's darkest shade, so Start repair (#081837) was darker than the
// card and Resolve (#16451f) a muddy green. Instead: the colour's base shade (6) at 28% over the card, hover at 36%,
// text its light shade 2: 6.7:1 to 8.4:1 for every colour. Gray keeps the navy steps set below.
function mixHex(color: string, base: string, amount: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return (
    '#' +
    [0, 1, 2]
      .map((i) => Math.round(channel(color, i) * amount + channel(base, i) * (1 - amount)))
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  )
}

const DARK_SURFACE = '#141c2b'

function darkLightVariants(colors: Record<string, MantineColorsTuple>): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [name, shades] of Object.entries(colors)) {
    if (name === 'dark' || name === 'gray') continue
    vars[`--mantine-color-${name}-light`] = mixHex(shades[6], DARK_SURFACE, 0.28)
    vars[`--mantine-color-${name}-light-hover`] = mixHex(shades[6], DARK_SURFACE, 0.36)
    vars[`--mantine-color-${name}-light-color`] = shades[2]
  }
  return vars
}

// Text written in a colour (`<Text c="teal">`, `c="red"`, `c="blue"`…) uses Mantine's `--mantine-color-<name>-text`.
// Bug fixed (6 Dec check, found on Calin's booking panel): in light mode that is the bright shade 6, 1.7:1 (yellow)
// to 4.3:1 (indigo) on white, below WCAG AA (4.5:1); in dark mode campus, indigo and violet fell to 3.7–4.1:1 on
// their own tinted background. Fix, once for every page: the lightest shade that reaches at least 4.5:1 on white, the
// page, a striped row AND the colour's own light tint (light mode), or on a card, a striped row and the tint (dark).
// Where theme.ts already darkened a colour's light-variant text, the same value is reused. Measured with axe's formula.
const LIGHT_TEXT_COLOURS: Record<string, string> = {
  '--mantine-color-red-text': '#c62929', // 4.63:1 (same as red light-color)
  '--mantine-color-pink-text': '#c2255c', // pink.8, 4.55:1
  '--mantine-color-grape-text': '#862e9c', // grape.9, 5.59:1
  '--mantine-color-violet-text': '#6741d9', // violet.8, 4.77:1
  '--mantine-color-indigo-text': '#364fc7', // indigo.9, 5.34:1
  '--mantine-color-blue-text': '#1864ab', // blue.9, 4.93:1
  '--mantine-color-cyan-text': '#0b7285', // cyan.9, 4.77:1
  '--mantine-color-teal-text': '#077957', // 4.68:1 (same as teal light-color)
  '--mantine-color-green-text': '#267a37', // 4.67:1 (same as green light-color)
  '--mantine-color-lime-text': '#4c7a0a', // 4.63:1 (same as lime light-color)
  '--mantine-color-yellow-text': '#8a5200', // 5.73:1 (same as yellow light-color)
  '--mantine-color-orange-text': '#bc3e0d', // 4.61:1 (same as orange light-color)
  '--mantine-color-gray-text': '#495057', // gray.7, 7.35:1 (same as gray light-color)
  '--mantine-color-campus-text': '#1a51b3', // campus.7, 5.14:1 (campus.6 was 4.09:1 on its tint)
}
const DARK_TEXT_COLOURS: Record<string, string> = {
  '--mantine-color-campus-text': '#7aa3ec', // campus.3, 5.21:1 (same as the dark-mode link colour)
  '--mantine-color-indigo-text': '#91a7ff', // indigo.3, 5.30:1
  '--mantine-color-violet-text': '#b197fc', // violet.3, 5.27:1
}

// Page background and surfaces from the prototype, for light and dark mode.
export const cssVariablesResolver: CSSVariablesResolver = (theme) => ({
  variables: {},
  light: {
    ...LIGHT_TEXT_COLOURS,
    '--mantine-color-body': '#f4f6fa',
    '--app-surface': '#ffffff',
    // Bug fixed (#467): Mantine's default dimmed grey (#868e96) was 3.07:1 on our page background, below
    // WCAG AA (4.5:1). Fix: a darker grey, set once here so every c="dimmed" text in the app gets it (5.65:1).
    '--mantine-color-dimmed': '#59636e',
    // 5 Dec critique F45: Mantine's placeholder grey (#adb5bd, "Email or name", "Any role") was 2.07:1 on a white
    // input. This grey is 4.74:1, still lighter than typed text (black) so a hint never looks like a value.
    '--mantine-color-placeholder': '#6b7480',
    // Same bug for light yellow badges: Mantine's yellow text (#e67700) was 2.69:1 on its pale background.
    '--mantine-color-yellow-light-color': '#8a5200',
    // Same bug, found by the #467 item 20 scan, for the other light badges and light buttons: Mantine's text was
    // 3.62:1 (orange), 3.81:1 (green), 4.33:1 (teal), 3.33:1 (lime) and 4.51:1 (red) on their pale background. These
    // are the same hues made darker until they reach at least 4.6:1.
    '--mantine-color-orange-light-color': '#bc3e0d',
    '--mantine-color-green-light-color': '#267a37',
    '--mantine-color-teal-light-color': '#077957',
    '--mantine-color-lime-light-color': '#4c7a0a',
    '--mantine-color-red-light-color': '#c62929',
    // Same bug for gray light badges (found while checking F44): Mantine's #868e96 was 2.8:1 to 3.0:1 on the pale
    // gray chip. gray.7 is 6.9:1 to 7.4:1 (on the page, a card and a striped row).
    '--mantine-color-gray-light-color': '#495057',
    // And for gray outline badges (the "System job" chip itself): text and border were #868e96, 3.15:1 on a white row.
    // gray.7 again, 9:1 on white; the border keeps the chip shape.
    '--mantine-color-gray-outline': '#495057',
    // Bug fixed (#467 item 12): Mantine's error red (#fa5252 light, #e03131 dark) was 3.04:1 and 4.11:1 on our
    // backgrounds. Fix: red.9 here (5.04:1 on the page, 5.46:1 on white) and red.4 in dark mode (7.37:1 on a dark
    // card), so every error text (field errors, the photo error) passes AA.
    '--mantine-color-error': '#c92a2a',
  },
  dark: {
    ...darkLightVariants(theme.colors),
    ...DARK_TEXT_COLOURS,
    '--mantine-color-body': '#0d1320',
    '--app-surface': '#141c2b',
    // Dark mode had the same problem (4.44:1 on dark cards); this grey gives 6.77:1.
    '--mantine-color-dimmed': '#9aa4b2',
    // F45 in dark mode: Mantine reads dark.3 (#7c89a3), 4.3:1 on a dark input (#1c2639). This one is 5.09:1 and
    // still dimmer than typed text (dark.0).
    '--mantine-color-placeholder': '#8a96ae',
    '--mantine-color-error': '#ff8787',
    // Bug fixed (#467 item 20, found by axe): links in dark mode (campus.4 #5487e2) were 3.84:1 on the grey
    // striped table rows. Fix: campus.3, 5.35:1 on striped rows and 6.73:1 on cards.
    '--mantine-color-anchor': '#7aa3ec',
    // Colour rule 4: Mantine's light gray in dark mode (used by "Low", "Rejected", neutral chips) is rgba(17,19,21),
    // an almost black chip that vanished on the navy cards. Fix: the navy hover step with secondary text (7.9:1).
    '--mantine-color-gray-light': '#2a3650',
    '--mantine-color-gray-light-hover': '#36435e',
    '--mantine-color-gray-light-color': '#dce3ef',
  },
})
