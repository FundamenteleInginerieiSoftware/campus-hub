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
 * Counts failed logins and all register attempts per client, in memory, with a sliding window: a
 * client may make at most N attempts in any period as long as the window (e.g. 10 failed logins in
 * any 60 s). For each client we keep the times of its recent attempts and forget the ones older
 * than the window. A counter that resets every full minute would let a client fit 2N attempts
 * around the reset.
 *
 * <p>In memory only: right for our single EC2 server, and a restart forgets every count. With
 * several servers each would count on its own (known limitation, docs/report/security.md).
 */
@Component
@RequiredArgsConstructor
class AuthRateLimiter {

    private final Clock clock;
    private final AuthRateLimitProperties properties;

    // "login 203.0.113.7" -> times of that client's recent attempts, oldest first. Blocked attempts
    // are not added, so a list never holds more than the endpoint's max attempts.
    // Bug fixed: when the map was full, every new client got a 429, so 10,000 IPv6 networks sending
    // ~33 requests a second could lock everyone else out of login. Fix: a LinkedHashMap in access
    // order (the "true") drops the client that has been quiet the longest. Losing that count is
    // fine: an attacker who owns 10,000 networks already has far more guesses than this limit stops.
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
     * Returns 0 when this login may go ahead, else the seconds to wait. A login that goes ahead is
     * counted at once, so 100 parallel guesses can't all pass the check before the first one fails.
     * AuthRateLimitFilter gives the slot back with {@link #loginSucceeded} when the answer wasn't 401.
     */
    synchronized long tryLogin(String client) {
        return tryAcquire("login " + client, properties.getMaxLoginAttempts(), properties.getLoginWindow());
    }

    /**
     * The login was not a wrong password: forget the attempt {@link #tryLogin} counted, so a class
     * behind one campus NAT can all log in at once. It removes the newest time; which one doesn't
     * matter, only how many are left.
     */
    synchronized void loginSucceeded(String client) {
        ArrayDeque<Instant> times = attempts.get("login " + client);
        if (times != null) {
            times.pollLast();
        }
    }

    /** Same as {@link #tryLogin}, with the register limit. Every registration counts. */
    synchronized long tryRegister(String client) {
        return tryAcquire("register " + client, properties.getMaxRegisterAttempts(), properties.getRegisterWindow());
    }

    private long tryAcquire(String key, int maxAttempts, Duration window) {
        Instant now = clock.instant();
        ArrayDeque<Instant> times = attempts.computeIfAbsent(key, k -> new ArrayDeque<>());

        // An attempt exactly one window old no longer counts (t=0 is free again at t=60 s).
        Instant windowStart = now.minus(window);
        while (!times.isEmpty() && !times.peekFirst().isAfter(windowStart)) {
            times.removeFirst();
        }
        if (times.size() >= maxAttempts) {
            // The client may try again once its oldest counted attempt leaves the window.
            return secondsUntil(now, times.peekFirst().plus(window));
        }
        times.addLast(now);
        return 0;
    }

    // Retry-After is in whole seconds. Rounded up, so a client that waits exactly that long is
    // really allowed; at least 1, because "Retry-After: 0" would invite an instant retry.
    private static long secondsUntil(Instant now, Instant freeAt) {
        Duration wait = Duration.between(now, freeAt);
        long seconds = wait.toSeconds() + (wait.toNanosPart() > 0 ? 1 : 0);
        return Math.max(1, seconds);
    }
}
