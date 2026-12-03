import { apiFetch, tokenStorage } from './client.ts'

// Shapes from api-contract §3 (Matei's auth endpoints).
export type Role = 'STUDENT' | 'ADMIN'

export type User = {
  id: number
  email: string
  fullName: string
  role: Role
  // "Member since" (Matei's #436), whole seconds, campus time. Optional: register's answer may not carry it.
  createdAt?: string
}

type LoginResponse = {
  accessToken: string
  expiresIn: number
  user: User
}

export function login(email: string, password: string) {
  return apiFetch<LoginResponse>('/api/v1/auth/login', { method: 'POST', body: { email, password } })
}

export function register(email: string, password: string, fullName: string) {
  return apiFetch<User>('/api/v1/auth/register', { method: 'POST', body: { email, password, fullName } })
}

export function fetchMe() {
  return apiFetch<User>('/api/v1/users/me')
}

// Matei's #436: the backend trims the name and refuses blank or longer than 100 characters (400 VALIDATION_FAILED).
export function updateMyName(fullName: string) {
  return apiFetch<User>('/api/v1/users/me', { method: 'PATCH', body: { fullName } })
}

// Self-service password change (Matei's #379, api-contract §3).
// A wrong current password is 400 INVALID_CURRENT_PASSWORD, not 401: apiFetch logs out on any 401 with a token.
//
// Matei's #422 makes a password change cancel every token issued before it, this tab's too, and answers
// 200 with a fresh token (same body as login). Saving it here keeps this tab logged in; without it the
// next request would get 401 and land on the login page. Before #422 the answer is 204 with no body, so
// nothing is saved and the old token keeps working: this works with both backends, whichever merges first.
// The live stream (live.ts) and other tabs read the token from storage, so they pick the new one up.
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const response = await apiFetch<LoginResponse | undefined>('/api/v1/users/me/password', {
    method: 'PUT',
    body: { currentPassword, newPassword },
  })
  if (response?.accessToken) {
    tokenStorage.set(response.accessToken)
  }
}

// Same limits as the backend (api-contract §3): BCrypt reads at most 72 bytes, and letters like "ș"
// take 2 bytes, so the byte count is checked too. The backend checks again; this only saves a round trip.
// Shared by the Register page and the Change password window.
export function passwordProblem(password: string): string | null {
  if (password.length < 8) {
    return 'At least 8 characters.'
  }
  if (new TextEncoder().encode(password).length > 72) {
    return 'Too long: at most 72 bytes (letters like "ș" count as 2).'
  }
  return null
}

// Per-user settings (Matei's #416, api-contract §3). Only one for now: whether the app may e-mail you.
// Live toasts inside the app are not affected; locally nothing is e-mailed at all (dev notification adapter).
export type UserSettings = { emailNotifications: boolean }

export function fetchMySettings() {
  return apiFetch<UserSettings>('/api/v1/users/me/settings')
}

export function updateMySettings(emailNotifications: boolean) {
  return apiFetch<UserSettings>('/api/v1/users/me/settings', { method: 'PATCH', body: { emailNotifications } })
}
