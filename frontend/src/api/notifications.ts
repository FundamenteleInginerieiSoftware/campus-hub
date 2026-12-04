import { apiFetch } from './client.ts'
import type { PageResponse } from './types.ts'

export const MAX_SUBJECT_LENGTH = 150
export const MAX_BODY_LENGTH = 2000

export interface AdminMessagePayload {
  subject: string
  body: string
}

export interface SavedNotification {
  id: number
  subject: string
  body: string
  createdAt: string
  readAt: string | null
}

/**
 * Admin-only: sends a direct message to a user via NotificationService (live toast + e-mail in prod)
 * and records an ADMIN_MESSAGE_SENT audit entry (#432).
 */
export function sendAdminMessage(userId: number, payload: AdminMessagePayload): Promise<void> {
  return apiFetch<void>(`/api/v1/admin/notifications/users/${userId}`, {
    method: 'POST',
    body: payload,
  })
}

/** Lists the logged-in user's saved notifications, newest first (#411). */
export function getMyNotifications(page = 0, size = 15): Promise<PageResponse<SavedNotification>> {
  return apiFetch<PageResponse<SavedNotification>>(`/api/v1/notifications/me?page=${page}&size=${size}`)
}

/** Returns the logged-in user's unread notification count for the header bell badge (#411). */
export function getUnreadNotificationCount(): Promise<{ unreadCount: number }> {
  return apiFetch<{ unreadCount: number }>('/api/v1/notifications/me/unread-count')
}

/** Marks all unread notifications of the logged-in user as read (#411). */
export function markAllNotificationsRead(): Promise<void> {
  return apiFetch<void>('/api/v1/notifications/me/read-all', { method: 'POST' })
}

/** Marks one notification owned by the logged-in user as read (#411). */
export function markNotificationRead(id: number): Promise<void> {
  return apiFetch<void>(`/api/v1/notifications/me/${id}/read`, { method: 'POST' })
}
