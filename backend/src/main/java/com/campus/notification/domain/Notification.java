package com.campus.notification.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * Persisted user notification row in the {@code notifications} table (#411).
 *
 * <p>Cross-module user reference is stored as a plain {@code Long userId} backed by a SQL foreign
 * key to {@code users(id)}, keeping {@code notification} decoupled from {@code user.domain}.
 */
@Entity
@Table(name = "notifications")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Notification {

    public static final int MAX_SUBJECT_LENGTH = 255;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "subject", nullable = false, length = MAX_SUBJECT_LENGTH)
    private String subject;

    @Column(name = "body", nullable = false, columnDefinition = "TEXT")
    private String body;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "read_at")
    private LocalDateTime readAt;

    public Notification(Long userId, String subject, String body, LocalDateTime createdAt) {
        this.userId = Objects.requireNonNull(userId, "userId must not be null");
        String safeSubject =
                Objects.requireNonNull(subject, "subject must not be null").trim();
        this.subject =
                safeSubject.length() > MAX_SUBJECT_LENGTH ? safeSubject.substring(0, MAX_SUBJECT_LENGTH) : safeSubject;
        this.body = Objects.requireNonNull(body, "body must not be null");
        this.createdAt =
                Objects.requireNonNull(createdAt, "createdAt must not be null").truncatedTo(ChronoUnit.SECONDS);
    }

    /** Marks this notification as read if it has not been read yet (idempotent). */
    public void markRead(LocalDateTime now) {
        if (this.readAt == null) {
            this.readAt = Objects.requireNonNull(now, "now must not be null").truncatedTo(ChronoUnit.SECONDS);
        }
    }
}
