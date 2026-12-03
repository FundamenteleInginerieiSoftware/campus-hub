package com.campus.notification.web;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request body for {@code POST /api/v1/admin/notifications/users/{userId}} (#432).
 *
 * <p>Limits keep subjects readable in e-mail clients and live toast banners while allowing a clear
 * explanation in the body.
 */
public record AdminMessageRequest(
        @NotBlank(message = "Subject is required")
        @Size(max = MAX_SUBJECT_LENGTH, message = "Subject must be at most 150 characters")
        String subject,

        @NotBlank(message = "Message body is required")
        @Size(max = MAX_BODY_LENGTH, message = "Message body must be at most 2000 characters")
        String body) {

    public static final int MAX_SUBJECT_LENGTH = 150;
    public static final int MAX_BODY_LENGTH = 2000;
}
