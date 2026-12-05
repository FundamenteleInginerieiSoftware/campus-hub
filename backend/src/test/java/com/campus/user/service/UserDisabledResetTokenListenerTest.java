package com.campus.user.service;

import static org.mockito.Mockito.verify;

import com.campus.user.api.UserDisabledEvent;
import com.campus.user.repository.PasswordResetTokenRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class UserDisabledResetTokenListenerTest {

    @Mock
    private PasswordResetTokenRepository tokenRepository;

    @Test
    void marksUnusedResetTokensAsUsedTruncatedToWholeSeconds() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-01T08:00:05.789Z"), ZoneId.of("Europe/Bucharest"));
        UserDisabledResetTokenListener listener = new UserDisabledResetTokenListener(tokenRepository, clock);

        listener.onUserDisabled(new UserDisabledEvent(42L, 1L));

        LocalDateTime expectedNow = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        verify(tokenRepository).markUnusedAsUsed(42L, expectedNow);
    }
}
