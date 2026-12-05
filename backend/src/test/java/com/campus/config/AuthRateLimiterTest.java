package com.campus.config;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.constraints.Min;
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
        limits.setMaxLoginRequests(5);
        limits.setLoginWindow(Duration.ofSeconds(60));
        limits.setMaxRegisterAttempts(2);
        limits.setRegisterWindow(Duration.ofSeconds(300));
        limiter = new AuthRateLimiter(clock, limits);
    }

    @Test
    void allowsUpToTheLimitThenBlocksUntilTheOldestAttemptLeavesTheWindow() {
        for (int attempt = 1; attempt <= 3; attempt++) {
            assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                    .as("login %d of 3 within 60 s must be allowed (0); see AuthRateLimiter.tryAcquire", attempt)
                    .isZero();
        }

        clock.advance(Duration.ofSeconds(10));
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("4th login at t=10 s: wait until the t=0 attempt leaves the 60 s window, 50 s; see"
                        + " AuthRateLimiter.tryAcquire")
                .isEqualTo(50);

        clock.advance(Duration.ofSeconds(50));
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("at t=60 s the t=0 attempt no longer counts, so one more login is allowed; see"
                        + " AuthRateLimiter.tryAcquire")
                .isZero();
    }

    @Test
    void blockedAttemptsDoNotExtendTheWait() {
        for (int i = 0; i < 3; i++) {
            limiter.tryPasswordCheck("login", IP);
        }
        for (int i = 0; i < 20; i++) {
            limiter.tryPasswordCheck("login", IP); // hammering while blocked
        }

        clock.advance(Duration.ofSeconds(60));
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("blocked attempts are not stored, so the client is free once the window has passed; see"
                        + " AuthRateLimiter.tryAcquire")
                .isZero();
    }

    @Test
    void retryAfterIsRoundedUpToWholeSecondsAndAtLeastOne() {
        for (int i = 0; i < 3; i++) {
            limiter.tryPasswordCheck("login", IP);
        }

        clock.advance(Duration.ofMillis(500));
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("59.5 s left must round up to 60, or a client retrying after Retry-After is still blocked;"
                        + " see AuthRateLimiter.secondsUntil")
                .isEqualTo(60);

        clock.advance(Duration.ofMillis(59_400));
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("0.1 s left must still say 1, never 0; see AuthRateLimiter.secondsUntil")
                .isEqualTo(1);
    }

    // Forgot password (#430): every attempt counts, each endpoint and client on its own, and the other
    // limits are not touched.
    @Test
    void forgotAndResetPasswordCountEveryAttemptSeparately() {
        limits.setMaxForgotPasswordRequests(2);
        limits.setMaxResetPasswordAttempts(1);
        limits.setPasswordResetWindow(Duration.ofSeconds(900));

        assertThat(limiter.tryPasswordReset("forgot-password", IP).waitSeconds())
                .isZero();
        assertThat(limiter.tryPasswordReset("forgot-password", IP).waitSeconds())
                .isZero();
        assertThat(limiter.tryPasswordReset("forgot-password", IP).waitSeconds())
                .as(
                        "3rd forgot-password within 900 s when max is 2: wait the full 900 s; see AuthRateLimiter.tryPasswordReset")
                .isEqualTo(900);
        assertThat(limiter.tryPasswordReset("reset-password", IP).waitSeconds())
                .as("reset-password has its own count, not forgot-password's; see AuthRateLimiter.tryPasswordReset")
                .isZero();
        assertThat(limiter.tryPasswordReset("reset-password", IP).waitSeconds())
                .as("2nd reset-password when max is 1 must wait; see AuthRateLimiter.tryPasswordReset")
                .isEqualTo(900);
        assertThat(limiter.tryPasswordReset("forgot-password", "198.51.100.2").waitSeconds())
                .as("another IP has its own forgot-password count; see AuthRateLimiter.tryPasswordReset")
                .isZero();
        assertThat(limiter.tryRegister(IP).waitSeconds())
                .as("the reset limits must not block register for the same IP; see AuthRateLimiter.tryRegister")
                .isZero();
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("the reset limits must not block login for the same IP; see AuthRateLimiter.tryPasswordCheck")
                .isZero();
    }

    @Test
    void maxTrackedClientsMinimumAllowsOneClientsSevenKeysWithoutSelfEviction() throws Exception {
        Min min = AuthRateLimitProperties.class
                .getDeclaredField("maxTrackedClients")
                .getAnnotation(Min.class);
        assertThat(min)
                .as("maxTrackedClients must enforce a @Min constraint; see AuthRateLimitProperties")
                .isNotNull();
        assertThat(min.value())
                .as("maxTrackedClients must be at least 7 so tryPasswordCheck keys cannot evict each other; "
                        + "see AuthRateLimitProperties.maxTrackedClients")
                .isGreaterThanOrEqualTo(7);

        limits.setMaxTrackedClients((int) min.value());
        for (int i = 0; i < 3; i++) {
            assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds()).isZero();
        }
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("at minimum maxTrackedClients, 4th failed login must be rate limited; see AuthRateLimiter")
                .isEqualTo(60);
    }

    @Test
    void loginAndRegisterAndDifferentClientsCountSeparately() {
        for (int i = 0; i < 3; i++) {
            limiter.tryPasswordCheck("login", IP);
        }

        assertThat(limiter.tryPasswordCheck("login", "198.51.100.2").waitSeconds())
                .as("another IP has its own count; see AuthRateLimiter.tryPasswordCheck")
                .isZero();
        assertThat(limiter.tryRegister(IP).waitSeconds())
                .as("the login limit must not block register for the same IP; see AuthRateLimiter.tryRegister")
                .isZero();
        assertThat(limiter.tryRegister(IP).waitSeconds()).isZero();
        assertThat(limiter.tryRegister(IP).waitSeconds())
                .as("3rd register within 300 s when max is 2: wait the full 300 s; see AuthRateLimiter.tryRegister")
                .isEqualTo(300);
    }

    @Test
    void aLoginThatWorkedGivesItsSlotBack() {
        for (int i = 0; i < 5; i++) {
            AuthRateLimiter.Attempt attempt = limiter.tryPasswordCheck("login", IP);
            assertThat(attempt.waitSeconds())
                    .as(
                            "login %d (failed-login limit 3): the earlier ones worked and gave their slot"
                                    + " back; see AuthRateLimiter.passwordCheckSucceeded",
                            i + 1)
                    .isZero();
            limiter.passwordCheckSucceeded("login", IP, attempt.time());
        }
    }

    @Test
    void aLoginThatWorkedGivesBackItsOwnTimeNotTheNewest() {
        AuthRateLimiter.Attempt slowGoodLogin = limiter.tryPasswordCheck("login", IP); // t=0, BCrypt still running
        clock.advance(Duration.ofSeconds(30));
        limiter.tryPasswordCheck("login", IP); // t=30, wrong guess
        clock.advance(Duration.ofSeconds(1));
        limiter.tryPasswordCheck("login", IP); // t=31, wrong guess
        limiter.passwordCheckSucceeded("login", IP, slowGoodLogin.time()); // the t=0 login finally answers 200
        clock.advance(Duration.ofSeconds(1));
        limiter.tryPasswordCheck("login", IP); // t=32, wrong guess: the 3 counted failures are t=30, 31, 32

        clock.advance(Duration.ofSeconds(28));
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("at t=60 the three wrong guesses (t=30..32) still fill the limit of 3: the good login"
                        + " must give back its own t=0, not the newest guess (pollLast let a 4th guess in);"
                        + " see AuthRateLimiter.passwordCheckSucceeded")
                .isEqualTo(30);
    }

    @Test
    void successfulLoginsHitTheLooserAllLoginsLimit() {
        for (int i = 0; i < 5; i++) {
            limiter.passwordCheckSucceeded(
                    "login", IP, limiter.tryPasswordCheck("login", IP).time());
        }

        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("6th login within 60 s when max-login-requests is 5: refused even though every one"
                        + " worked, so a correct password can't keep BCrypt busy; see AuthRateLimiter.tryPasswordCheck")
                .isEqualTo(60);
    }

    @Test
    void whenBothLoginLimitsAreFullTheLongerWaitWins() {
        limiter.passwordCheckSucceeded(
                "login", IP, limiter.tryPasswordCheck("login", IP).time()); // t=0, worked
        limiter.passwordCheckSucceeded(
                "login", IP, limiter.tryPasswordCheck("login", IP).time()); // t=0, worked
        clock.advance(Duration.ofSeconds(10));
        for (int i = 0; i < 3; i++) {
            limiter.tryPasswordCheck("login", IP); // t=10, wrong guesses: failed 3 of 3, all 5 of 5
        }

        clock.advance(Duration.ofSeconds(10));
        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("at t=20 all-logins frees up at t=60 (40 s) but failed logins only at t=70 (50 s): the"
                        + " client must be told the longer wait; see AuthRateLimiter.tryPasswordCheck")
                .isEqualTo(50);
    }

    @Test
    void parallelLoginsAreCountedWhileStillRunning() {
        for (int i = 0; i < 3; i++) {
            limiter.tryPasswordCheck("login", IP); // three guesses in flight, none answered yet
        }

        assertThat(limiter.tryPasswordCheck("login", IP).waitSeconds())
                .as("a 4th parallel guess must wait even before the first three fail, or a burst of 100"
                        + " would all pass; see AuthRateLimiter.tryPasswordCheck")
                .isEqualTo(60);
    }

    @Test
    void passwordCheckSucceededIsANoOpWhenNoFailedEntryExists() {
        limiter.passwordCheckSucceeded("login", "198.51.100.99", clock.instant());

        assertThat(limiter.tryPasswordCheck("login", "198.51.100.99").waitSeconds())
                .as(
                        "calling passwordCheckSucceeded for an untracked or evicted client must not throw or block future attempts; see AuthRateLimiter.passwordCheckSucceeded")
                .isZero();
    }

    @Test
    void whenFullTheQuietestClientIsForgottenAndTheNewcomerIsAllowed() {
        limits.setMaxTrackedClients(4); // each login client uses two entries: "login" and "login-all"
        for (int i = 0; i < 3; i++) {
            limiter.tryPasswordCheck("login", "198.51.100.1"); // now blocked
        }
        limiter.tryPasswordCheck("login", "198.51.100.2");
        limiter.tryPasswordCheck("login", "198.51.100.1"); // still blocked, and now the most recently seen

        assertThat(limiter.tryPasswordCheck("login", "198.51.100.3").waitSeconds())
                .as("map full: a newcomer must get in (refusing it was a cheap global lockout); the client"
                        + " quiet the longest (.2, both entries) is dropped instead; see AuthRateLimiter.attempts")
                .isZero();
        assertThat(limiter.tryPasswordCheck("login", "198.51.100.1").waitSeconds())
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
