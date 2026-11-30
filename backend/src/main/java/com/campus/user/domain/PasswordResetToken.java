package com.campus.user.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One reset link sent by e-mail (forgot password, #430). Holds the SHA-256 of the link's token, never
 * the token: the raw value exists only in the e-mail. A link works once and only until {@code expiresAt}.
 */
@Entity
@Table(name = "password_reset_tokens")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PasswordResetToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // A plain id, like every reference in this project; the FK is in the migration.
    private Long userId;

    private String tokenHash;

    private LocalDateTime expiresAt;

    // Set when the link is used, or when a newer link or a reset makes it useless.
    private LocalDateTime usedAt;

    @Column(updatable = false)
    private LocalDateTime createdAt;

    // Whole seconds, like every time we store (PostgreSQL TIMESTAMP keeps microseconds, the Clock nanos).
    public PasswordResetToken(Long userId, String tokenHash, LocalDateTime now, Duration lifetime) {
        this.userId = userId;
        this.tokenHash = tokenHash;
        this.createdAt = now.truncatedTo(ChronoUnit.SECONDS);
        this.expiresAt = this.createdAt.plus(lifetime);
    }

    /** Not used yet and not expired. The expiry instant itself already counts as expired. */
    public boolean isUsableAt(LocalDateTime now) {
        return usedAt == null && now.isBefore(expiresAt);
    }
}
