package com.campus.user.service;

import com.campus.user.api.UserDisabledEvent;
import com.campus.user.repository.PasswordResetTokenRepository;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Marks all unused password-reset links for a user as used when an admin disables the account.
 *
 * <p>Bug fixed: disabling an account previously left unused reset links untouched, so re-enabling
 * the account within 30 minutes revived any pre-disable reset link. Fix: listen synchronously inside
 * {@code AdminUserService.disable}'s transaction (where the {@code users} row is already locked,
 * matching the {@code users -> password_reset_tokens} lock order of {@code PasswordResetService})
 * and mark every unused link used atomically with the disable.
 */
@Component
@RequiredArgsConstructor
class UserDisabledResetTokenListener {

    private final PasswordResetTokenRepository tokenRepository;
    private final Clock clock;

    @EventListener
    void onUserDisabled(UserDisabledEvent event) {
        tokenRepository.markUnusedAsUsed(
                event.userId(), LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS));
    }
}
