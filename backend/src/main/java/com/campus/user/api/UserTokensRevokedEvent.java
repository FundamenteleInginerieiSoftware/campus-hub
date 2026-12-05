package com.campus.user.api;

/**
 * Published inside the transaction whenever a user's {@code tokenVersion} is bumped by a password
 * change ({@code UserService.changePassword}) or password reset ({@code PasswordResetService.resetPassword}).
 *
 * <p>Unlike {@link UserDisabledEvent}, the account remains enabled and the user may already have a
 * fresh token; listeners (such as Liviu's {@code notification} SSE stream manager) should listen
 * {@code @TransactionalEventListener(phase = AFTER_COMMIT)} and close existing long-lived streams
 * so stolen sessions cannot keep receiving live events after the password changes.
 *
 * @param userId the user whose older JWTs were invalidated
 */
public record UserTokensRevokedEvent(Long userId) {}
