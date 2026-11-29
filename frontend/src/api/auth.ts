import { apiFetch } from './client.ts'

// Shapes from api-contract §3 (Matei's auth endpoints).
export type Role = 'STUDENT' | 'ADMIN'

export type User = {
  id: number
  email: string
  fullName: string
  role: Role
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

// Self-service password change (Matei's #379, api-contract §3). 204 on success, so nothing comes back.
// A wrong current password is 400 INVALID_CURRENT_PASSWORD, not 401: apiFetch logs out on any 401 with a token.
export function changePassword(currentPassword: string, newPassword: string) {
  return apiFetch<void>('/api/v1/users/me/password', { method: 'PUT', body: { currentPassword, newPassword } })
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
