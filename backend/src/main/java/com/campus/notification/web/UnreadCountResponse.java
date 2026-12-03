package com.campus.notification.web;

/** Response record for {@code GET /api/v1/notifications/me/unread-count} (#411). */
public record UnreadCountResponse(long unreadCount) {}
