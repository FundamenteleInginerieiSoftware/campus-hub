import { apiFetch } from './client.ts'

export const MAX_SUBJECT_LENGTH = 150
export const MAX_BODY_LENGTH = 2000

export interface AdminMessagePayload {
  subject: string
  body: string
}

/**
 * Admin-only: sends a direct message to a user via NotificationService (live toast + e-mail in prod)
 * and records an ADMIN_MESSAGE_SENT audit entry (#432).
 */
export function sendAdminMessage(userId: number, payload: AdminMessagePayload): Promise<void> {
  return apiFetch<void>(`/admin/notifications/users/${userId}`, {
    method: 'POST',
    body: payload,
  })
}
