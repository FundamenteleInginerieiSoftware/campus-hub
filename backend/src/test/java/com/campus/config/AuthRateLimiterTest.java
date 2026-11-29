package com.campus.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class AuthRateLimiterTest {

    private static final String IP = "198.51.100.1";

    private MovableClock clock;
    private AuthRateLimitProperties limits;
    private AuthRateLimiter limiter;

    @BeforeEach
    void setUp() {
        clock = new MovableClock(Instant.parse("2026-11-10T10:00:00Z"));
        limits = new AuthRateLimitProperties();
        limits.setMaxLoginAttempts(3);
        limits.setLoginWindow(Duration.ofSeconds(60));
        limits.setMaxRegisterAttempts(2);
        limits.setRegisterWindow(Duration.ofSeconds(300));
        limiter = new AuthRateLimiter(clock, limits);
    }

    @Test
    void allowsUpToTheLimitThenBlocksUntilTheOldestAttemptLeavesTheWindow() {
        for (int attempt = 1; attempt <= 3; attempt++) {
            assertThat(limiter.tryLogin(IP))
                    .as("login %d of 3 within 60 s must be allowed (0); see AuthRateLimiter.tryAcquire", attempt)
                    .isZero();
        }

        clock.advance(Duration.ofSeconds(10));
        assertThat(limiter.tryLogin(IP))
                .as("4th login at t=10 s: wait until the t=0 attempt leaves the 60 s window, 50 s; see"
                        + " AuthRateLimiter.tryAcquire")
                .isEqualTo(50);

        clock.advance(Duration.ofSeconds(50));
        assertThat(limiter.tryLogin(IP))
                .as("at t=60 s the t=0 attempt no longer counts, so one more login is allowed; see"
                        + " AuthRateLimiter.tryAcquire")
                .isZero();
    }

    @Test
    void blockedAttemptsDoNotExtendTheWait() {
        for (int i = 0; i < 3; i++) {
            limiter.tryLogin(IP);
        }
        for (int i = 0; i < 20; i++) {
            limiter.tryLogin(IP); // hammering while blocked
        }

        clock.advance(Duration.ofSeconds(60));
        assertThat(limiter.tryLogin(IP))
                .as("blocked attempts are not stored, so the client is free once the window has passed; see"
                        + " AuthRateLimiter.tryAcquire")
                .isZero();
    }

    @Test
    void retryAfterIsRoundedUpToWholeSecondsAndAtLeastOne() {
        for (int i = 0; i < 3; i++) {
            limiter.tryLogin(IP);
        }

        clock.advance(Duration.ofMillis(500));
        assertThat(limiter.tryLogin(IP))
                .as("59.5 s left must round up to 60, or a client retrying after Retry-After is still blocked;"
                        + " see AuthRateLimiter.secondsUntil")
                .isEqualTo(60);

        clock.advance(Duration.ofMillis(59_400));
        assertThat(limiter.tryLogin(IP))
                .as("0.1 s left must still say 1, never 0; see AuthRateLimiter.secondsUntil")
                .isEqualTo(1);
    }

    @Test
    void loginAndRegisterAndDifferentClientsCountSeparately() {
        for (int i = 0; i < 3; i++) {
            limiter.tryLogin(IP);
        }

        assertThat(limiter.tryLogin("198.51.100.2"))
                .as("another IP has its own count; see AuthRateLimiter.tryLogin")
                .isZero();
        assertThat(limiter.tryRegister(IP))
                .as("the login limit must not block register for the same IP; see AuthRateLimiter.tryRegister")
                .isZero();
        assertThat(limiter.tryRegister(IP)).isZero();
        assertThat(limiter.tryRegister(IP))
                .as("3rd register within 300 s when max is 2: wait the full 300 s; see AuthRateLimiter.tryRegister")
                .isEqualTo(300);
    }

    @Test
    void aLoginThatWorkedGivesItsSlotBack() {
        for (int i = 0; i < 5; i++) {
            assertThat(limiter.tryLogin(IP))
                    .as(
                            "login %d: the earlier ones worked and gave their slot back; see"
                                    + " AuthRateLimiter.loginSucceeded",
                            i + 1)
                    .isZero();
            limiter.loginSucceeded(IP);
        }
    }

    @Test
    void parallelLoginsAreCountedWhileStillRunning() {
        for (int i = 0; i < 3; i++) {
            limiter.tryLogin(IP); // three guesses in flight, none answered yet
        }

        assertThat(limiter.tryLogin(IP))
                .as("a 4th parallel guess must wait even before the first three fail, or a burst of 100"
                        + " would all pass; see AuthRateLimiter.tryLogin")
                .isEqualTo(60);
    }

    @Test
    void whenFullTheQuietestClientIsForgottenAndTheNewcomerIsAllowed() {
        limits.setMaxTrackedClients(2);
        for (int i = 0; i < 3; i++) {
            limiter.tryLogin("198.51.100.1"); // now blocked
        }
        limiter.tryLogin("198.51.100.2");
        limiter.tryLogin("198.51.100.1"); // still blocked, and now the most recently seen

        assertThat(limiter.tryLogin("198.51.100.3"))
                .as("map full: a newcomer must get in (refusing it was a cheap global lockout); the client"
                        + " quiet the longest (.2) is dropped instead; see AuthRateLimiter.attempts")
                .isZero();
        assertThat(limiter.tryLogin("198.51.100.1"))
                .as("the active, blocked client was not the one dropped, so it keeps its count; see"
                        + " AuthRateLimiter.attempts (access-ordered LinkedHashMap)")
                .isPositive();
    }

    // A clock the test can move forward, to check the window without waiting.
    private static final class MovableClock extends Clock {
        private Instant now;

        MovableClock(Instant start) {
            this.now = start;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }
}
