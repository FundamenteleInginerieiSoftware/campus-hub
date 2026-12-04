package com.campus.notification.web;

import com.campus.notification.domain.Notification;
import java.time.LocalDateTime;

/** API response record representing one saved notification in the user's inbox (#411). */
public record NotificationResponse(
        Long id, String subject, String body, LocalDateTime createdAt, LocalDateTime readAt) {

    public static NotificationResponse from(Notification notification) {
        return new NotificationResponse(
                notification.getId(),
                notification.getSubject(),
                notification.getBody(),
                notification.getCreatedAt(),
                notification.getReadAt());
    }
}
