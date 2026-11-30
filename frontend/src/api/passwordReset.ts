import { apiFetch } from './client.ts'

// Forgot password (Matei's #430, api-contract §3). Both endpoints are public: no login needed, and the
// backend ignores a token if the browser still holds one.

/**
 * POST /api/v1/auth/forgot-password: always 204, whether the e-mail has an account or not, so the page
 * must show the same text either way. 429 RATE_LIMIT_EXCEEDED after 20 requests in 15 minutes.
 */
export function requestPasswordReset(email: string): Promise<void> {
  return apiFetch<void>('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: { email },
  })
}

/**
 * POST /api/v1/auth/reset-password with the token from the e-mailed link: 204, then the user signs in.
 * 400 INVALID_RESET_TOKEN for an unknown, expired or used link (one code for all three, on purpose).
 */
export function resetPassword(token: string, newPassword: string): Promise<void> {
  return apiFetch<void>('/api/v1/auth/reset-password', {
    method: 'POST',
    body: { token, newPassword },
  })
}
