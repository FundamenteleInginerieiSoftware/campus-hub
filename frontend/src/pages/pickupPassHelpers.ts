// Pure helpers for PickupPassPage, kept in their own file so every display and
// countdown rule can be unit-tested (see pickupPassHelpers.test.ts).

// Matches backend PickupPassService.STEP_SECONDS: the 6-digit code rotates every 30 s.
export const STEP_SECONDS = 30

// Under this threshold we switch the badge and progress bar to orange so the student
// knows a fresh code is about to appear before they hold the phone up to the scanner.
export const EXPIRING_SOON_SECONDS = 7

// "493027" -> "493 027", easier to read out loud at the desk while keeping leading zeros.
export function formatPickupCode(code: string): string {
  if (code.length < 4) return code
  return `${code.slice(0, 3)} ${code.slice(3)}`
}

// Whole seconds left until expiresAtMs, rounded up so "1s" stays visible for the full
// final second and never goes negative if the timer fires a few milliseconds late.
export function secondsRemaining(expiresAtMs: number, nowMs: number): number {
  return Math.max(Math.ceil((expiresAtMs - nowMs) / 1000), 0)
}

// Progress bar fill (0..100) for the remaining time in the current 30-second window.
export function countdownPercent(secondsLeft: number, stepSeconds: number = STEP_SECONDS): number {
  if (stepSeconds <= 0) return 0
  return Math.min(Math.max((secondsLeft / stepSeconds) * 100, 0), 100)
}

export function isExpiringSoon(secondsLeft: number): boolean {
  return secondsLeft <= EXPIRING_SOON_SECONDS
}

// Up to two uppercase initials for the student avatar; falls back to "?" when blank.
export function studentInitials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  return words
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
}
