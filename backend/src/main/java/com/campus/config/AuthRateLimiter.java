package com.campus.config;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Counts login, password-change and register attempts per client, in memory, with a sliding window: a client may
 * make at most N attempts in any period as long as the window (e.g. 10 failed logins in any 60 s).
 * For each client we keep the times of its recent attempts and forget the ones older than the
 * window. A counter that resets every full minute would let a client fit 2N attempts around the
 * reset.
 *
 * <p>Login has two limits: failed logins (10 per minute, against password guessing) and all logins
 * (60 per minute, so one client can't keep the CPU busy with BCrypt by logging in with a correct
 * password in a loop). {@code PUT /api/v1/users/me/password} also checks a password with BCrypt, so
 * it gets the same two limits with its own counts. Register has one: every attempt (5 per 5 minutes).
 * Forgot password and reset password (#430) count every attempt too, each with its own count.
 *
 * <p>In memory only: right for our single EC2 server, and a restart forgets every count. With
 * several servers each would count on its own (known limitation, docs/report/security.md).
 */
@Component
@RequiredArgsConstructor
class AuthRateLimiter {

    /**
     * The answer to one attempt: {@code waitSeconds} 0 means allowed and counted at {@code time},
     * anything else is the seconds to wait (nothing was counted).
     */
    record Attempt(long waitSeconds, Instant time) {}

    private final Clock clock;
    private final AuthRateLimitProperties properties;

    // "login 203.0.113.7" -> times of that client's recent attempts, oldest first. One client uses up
    // to seven entries: "login" (failed logins), "login-all" (every login), the same two for
    // "password-change", "register", "forgot-password" and "reset-password". Blocked
    // attempts are not added, so a list never holds more than its limit.
    // Bug fixed: when the map was full, every new client got a 429, so a few thousand IPv6 networks
    // could fill it and lock everyone else out of login. Fix: a LinkedHashMap in access order (the
    // "true") drops the entry that has been quiet the longest. Losing that count is fine: an attacker
    // who owns a few thousand networks already gets 10 guesses a minute from each of them.
    private final Map<String, ArrayDeque<Instant>> attempts = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, ArrayDeque<Instant>> eldest) {
            return size() > properties.getMaxTrackedClients();
        }
    };

    // synchronized: one lock for the whole map, so parallel requests can't corrupt it or both slip
    // in as the last allowed attempt. A check takes microseconds, nothing next to the ~100 ms BCrypt
    // spends on every login, so waiting for this lock costs nothing measurable.

    /**
     * Checks both limits of an endpoint that checks a password ({@code "login"} or {@code
     * "password-change"}). Allowed only when neither is full; then the attempt is counted in both at
     * once, so 100 parallel guesses can't all pass the check before the first one fails. Refused:
     * nothing is counted, and the wait is the longer of the two. AuthRateLimitFilter gives the
     * failed-attempt slot back with {@link #passwordCheckSucceeded} when the password was not wrong.
     */
    synchronized Attempt tryPasswordCheck(String endpoint, String client) {
        Instant now = clock.instant();
        Duration window = properties.getLoginWindow();
        ArrayDeque<Instant> failed = recent(endpoint + " " + client, window, now);
        ArrayDeque<Instant> all = recent(endpoint + "-all " + client, window, now);
        long wait = Math.max(
                waitSeconds(failed, properties.getMaxLoginAttempts(), window, now),
                waitSeconds(all, properties.getMaxLoginRequests(), window, now));
        if (wait == 0) {
            failed.addLast(now);
            all.addLast(now);
        }
        return new Attempt(wait, now);
    }

    /**
     * The password was not wrong: forget the failed-attempt time {@link #tryPasswordCheck} counted
     * for it, so successful logins don't use up the 10 guesses. The "-all" count keeps it.
     */
    synchronized void passwordCheckSucceeded(String endpoint, String client, Instant time) {
        ArrayDeque<Instant> failed = attempts.get(endpoint + " " + client);
        // Bug fixed: pollLast() removed the newest time, which could belong to a wrong guess that
        // started later, while this login's own (older) time kept blocking. Fix: remove exactly this
        // login's time. Two logins counted at the same instant have equal times, so either can go.
        // If the time already left the window (or the entry was dropped), there is nothing to remove.
        if (failed != null) {
            failed.removeLastOccurrence(time);
        }
    }

    /** Checks the register limit. Every registration counts, also the ones that work. */
    synchronized Attempt tryRegister(String client) {
        return tryEveryAttempt(
                "register " + client, properties.getMaxRegisterAttempts(), properties.getRegisterWindow());
    }

    /**
     * Checks the limit of {@code "forgot-password"} or {@code "reset-password"}, each with its own
     * count. Every attempt counts: a forgot request that answers 204 may have sent an e-mail, and a
     * reset that fails still ran BCrypt.
     */
    synchronized Attempt tryPasswordReset(String endpoint, String client) {
        int max = endpoint.equals("forgot-password")
                ? properties.getMaxForgotPasswordRequests()
                : properties.getMaxResetPasswordAttempts();
        return tryEveryAttempt(endpoint + " " + client, max, properties.getPasswordResetWindow());
    }

    // One count where every attempt stays counted until it leaves the window.
    private Attempt tryEveryAttempt(String key, int max, Duration window) {
        Instant now = clock.instant();
        ArrayDeque<Instant> times = recent(key, window, now);
        long wait = waitSeconds(times, max, window, now);
        if (wait == 0) {
            times.addLast(now);
        }
        return new Attempt(wait, now);
    }

    // The times of this key still inside the window. An attempt exactly one window old no longer
    // counts (t=0 is free again at t=60 s).
    private ArrayDeque<Instant> recent(String key, Duration window, Instant now) {
        ArrayDeque<Instant> times = attempts.computeIfAbsent(key, k -> new ArrayDeque<>());
        Instant windowStart = now.minus(window);
        while (!times.isEmpty() && !times.peekFirst().isAfter(windowStart)) {
            times.removeFirst();
        }
        return times;
    }

    // 0 if there is room, else how long until the oldest counted attempt leaves the window.
    private static long waitSeconds(ArrayDeque<Instant> times, int max, Duration window, Instant now) {
        if (times.size() < max) {
            return 0;
        }
        return secondsUntil(now, times.peekFirst().plus(window));
    }

    // Retry-After is in whole seconds. Rounded up, so a client that waits exactly that long is
    // really allowed; at least 1, because "Retry-After: 0" would invite an instant retry.
    private static long secondsUntil(Instant now, Instant freeAt) {
        Duration wait = Duration.between(now, freeAt);
        long seconds = wait.toSeconds() + (wait.toNanosPart() > 0 ? 1 : 0);
        return Math.max(1, seconds);
    }
}
