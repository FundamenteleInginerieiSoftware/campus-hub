package com.campus.notification.service;

import com.campus.user.api.UserTokensRevokedEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Closes a user's open SSE streams right after a password change or password reset commits
 * ({@link UserTokensRevokedEvent}), so sessions using a revoked JWT cannot keep receiving live
 * notifications or admin messages for up to 10 minutes.
 *
 * <p>Mirrors {@link UserDisabledLiveStreamListener}: runs {@code AFTER_COMMIT}, needs no
 * {@code REQUIRES_NEW} transaction because it makes no database writes, and is not {@code @Async}
 * because {@code completeAll} is a fast in-memory call.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class UserTokensRevokedLiveStreamListener {

    private final LiveStreams liveStreams;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onUserTokensRevoked(UserTokensRevokedEvent event) {
        try {
            liveStreams.completeAll(event.userId());
        } catch (RuntimeException ex) {
            log.warn("Failed to close live streams for token-revoked userId={}: {}", event.userId(), ex.getMessage());
        }
    }
}
