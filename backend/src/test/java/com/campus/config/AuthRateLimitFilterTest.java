package com.campus.config;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class AuthRateLimitFilterTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();
    private final AtomicInteger passedThrough = new AtomicInteger();
    // What the rest of the chain (AuthController) answers. 401 = wrong password, the only login
    // answer that counts.
    private int chainStatus = 401;
    private AuthRateLimitProperties limits;
    private AuthRateLimitFilter filter;

    @BeforeEach
    void setUp() {
        limits = new AuthRateLimitProperties();
        limits.setMaxLoginAttempts(1);
        limits.setMaxRegisterAttempts(1);
        Clock clock = Clock.fixed(Instant.parse("2026-11-10T10:00:00Z"), ZoneOffset.UTC);
        filter = new AuthRateLimitFilter(
                new AuthRateLimiter(clock, limits), limits, new SecurityErrorHandler(jsonMapper));
    }

    @Test
    void secondLoginGets429ProblemDetailWithRetryAfter() throws Exception {
        send(post("/api/v1/auth/login", "198.51.100.3"));
        MockHttpServletResponse blocked = send(post("/api/v1/auth/login", "198.51.100.3"));

        assertThat(passedThrough.get())
                .as("a blocked login must not reach AuthController; see AuthRateLimitFilter.doFilterInternal")
                .isEqualTo(1);
        assertThat(blocked.getStatus())
                .as("see SecurityErrorHandler.writeTooManyRequests")
                .isEqualTo(429);
        assertThat(blocked.getHeader("Retry-After"))
                .as("max 1 failed login per 60 s: wait the full minute; see AuthRateLimiter.tryAcquire")
                .isEqualTo("60");
        JsonNode body = jsonMapper.readTree(blocked.getContentAsString());
        assertThat(body.get("code").asString())
                .as("same ProblemDetail shape as 401/403, with code; see SecurityErrorHandler.writeTooManyRequests")
                .isEqualTo("RATE_LIMIT_EXCEEDED");
        assertThat(body.get("instance").asString()).isEqualTo("/api/v1/auth/login");
    }

    @Test
    void successfulLoginsDontCountAsFailures() throws Exception {
        chainStatus = 200;
        for (int i = 0; i < 5; i++) {
            assertThat(send(post("/api/v1/auth/login", "198.51.100.4")).getStatus())
                    .as(
                            "login %d worked (200): successful logins must not use up the failed-login"
                                    + " limit of 1; see AuthRateLimitFilter.doFilterInternal",
                            i + 1)
                    .isEqualTo(200);
        }

        chainStatus = 401;
        send(post("/api/v1/auth/login", "198.51.100.4"));
        assertThat(send(post("/api/v1/auth/login", "198.51.100.4")).getStatus())
                .as("max 1 failed login: the 2nd wrong password is blocked; see AuthRateLimitFilter.doFilterInternal")
                .isEqualTo(429);
    }

    // PUT /users/me/password checks the current password with BCrypt like login: a stolen token must
    // not give unlimited guesses at it, nor keep BCrypt busy (doc 78).
    @Test
    void wrongCurrentPasswordsAreLimitedLikeFailedLogins() throws Exception {
        chainStatus = 400; // INVALID_CURRENT_PASSWORD
        MockHttpServletResponse first = send(changePassword("198.51.100.8"));
        MockHttpServletResponse second = send(changePassword("198.51.100.8"));

        assertThat(first.getStatus())
                .as("the first wrong current password reaches UserService; see AuthRateLimitFilter.doFilterInternal")
                .isEqualTo(400);
        assertThat(second.getStatus())
                .as(
                        "max 1 failed attempt: the 2nd wrong current password must get 429; see AuthRateLimitFilter.endpointOf")
                .isEqualTo(429);
        assertThat(second.getHeader("Retry-After"))
                .as("same 1-minute window as login; see AuthRateLimiter.tryPasswordCheck")
                .isEqualTo("60");
        assertThat(send(post("/api/v1/auth/login", "198.51.100.8")).getStatus())
                .as(
                        "password-change failures have their own count, separate from login; see AuthRateLimiter.tryPasswordCheck")
                .isEqualTo(400);
    }

    @Test
    void successfulPasswordChangesOnlyHitTheAllAttemptsLimit() throws Exception {
        limits.setMaxLoginRequests(3);
        chainStatus = 200;
        for (int i = 0; i < 3; i++) {
            assertThat(send(changePassword("198.51.100.9")).getStatus())
                    .as(
                            "change %d worked (200): it must not use up the failed-attempt limit of 1; see"
                                    + " AuthRateLimitFilter.doFilterInternal",
                            i + 1)
                    .isEqualTo(200);
        }
        assertThat(send(changePassword("198.51.100.9")).getStatus())
                .as(
                        "max 3 attempts in all per window, even successful ones (BCrypt cost); see AuthRateLimiter.tryPasswordCheck")
                .isEqualTo(429);
    }

    @Test
    void registerCountsEveryAttemptEvenWhenItWorks() throws Exception {
        chainStatus = 201;
        send(post("/api/v1/auth/register", "198.51.100.5"));

        assertThat(send(post("/api/v1/auth/register", "198.51.100.5")).getStatus())
                .as("max 1 registration: accounts must not be created in bulk, so a 201 still counts; see"
                        + " AuthRateLimitFilter.doFilterInternal")
                .isEqualTo(429);
    }

    @Test
    void onlyPostLoginAndRegisterAreCounted() throws Exception {
        MockHttpServletRequest ping = new MockHttpServletRequest("GET", "/api/v1/auth/ping");
        send(ping);
        send(ping);
        send(new MockHttpServletRequest("GET", "/api/v1/auth/login"));
        send(post("/api/v1/reservations", "127.0.0.1"));
        send(post("/api/v1/reservations", "127.0.0.1"));
        send(post("/api/v1/auth/login", "127.0.0.1"));

        assertThat(passedThrough.get())
                .as("ping, GET and other paths don't use up the single login attempt; see"
                        + " AuthRateLimitFilter.doFilterInternal")
                .isEqualTo(6);
    }

    @Test
    void disabledLetsEverythingThrough() throws Exception {
        limits.setEnabled(false);
        for (int i = 0; i < 3; i++) {
            send(post("/api/v1/auth/login", "198.51.100.1"));
        }

        assertThat(passedThrough.get())
                .as("app.auth.rate-limit.enabled=false (application-test.yml); see AuthRateLimitFilter")
                .isEqualTo(3);
    }

    @Test
    void forwardedForIsIgnoredUnlessTrusted() {
        MockHttpServletRequest request = post("/api/v1/auth/login", "198.51.100.9");
        request.addHeader("X-Forwarded-For", "203.0.113.5");

        assertThat(filter.clientOf(request))
                .as("locally X-Forwarded-For comes from the caller and could be anything; see"
                        + " AuthRateLimitFilter.clientOf")
                .isEqualTo("198.51.100.9");
    }

    @Test
    void behindCloudFrontOnlyTheLastForwardedForEntryCounts() throws Exception {
        limits.setTrustForwardedFor(true);
        // CloudFront appends the real client IP; the first entry is whatever the attacker sent.
        MockHttpServletRequest first = post("/api/v1/auth/login", "130.176.0.1");
        first.addHeader("X-Forwarded-For", "10.0.0.1, 203.0.113.5");
        MockHttpServletRequest fakedFirstEntry = post("/api/v1/auth/login", "130.176.0.2");
        fakedFirstEntry.addHeader("X-Forwarded-For", "10.0.0.2, 203.0.113.5");

        assertThat(filter.clientOf(first)).isEqualTo("203.0.113.5");
        send(first);
        assertThat(send(fakedFirstEntry).getStatus())
                .as("changing the client-supplied part of X-Forwarded-For must not reset the count; see"
                        + " AuthRateLimitFilter.clientOf")
                .isEqualTo(429);
    }

    @Test
    void behindCloudFrontASecondForwardedForLineIsNotADisguise() {
        limits.setTrustForwardedFor(true);
        MockHttpServletRequest request = post("/api/v1/auth/login", "130.176.0.3");
        request.addHeader("X-Forwarded-For", "10.9.9.9");
        request.addHeader("X-Forwarded-For", "10.0.0.1, 203.0.113.5");

        assertThat(filter.clientOf(request))
                .as("the client can send its own first X-Forwarded-For line; only the last entry of the LAST"
                        + " line comes from CloudFront; see AuthRateLimitFilter.clientOf")
                .isEqualTo("203.0.113.5");
    }

    @Test
    void ipv6AddressesOfOneNetworkShareACount() {
        assertThat(AuthRateLimitFilter.networkOf("2001:db8:1:2::1"))
                .as("a client could pick a new address in its /64 for every attempt; see"
                        + " AuthRateLimitFilter.networkOf")
                .isEqualTo(AuthRateLimitFilter.networkOf("2001:db8:1:2:ffff::9"))
                .isNotEqualTo(AuthRateLimitFilter.networkOf("2001:db8:1:3::1"));
        assertThat(AuthRateLimitFilter.networkOf("::ffff:198.51.100.7")).isEqualTo("198.51.100.7");
        assertThat(AuthRateLimitFilter.networkOf("not-an-ip"))
                .as("junk never becomes its own entry; see AuthRateLimitFilter.networkOf")
                .isEqualTo("invalid");
    }

    private MockHttpServletResponse send(MockHttpServletRequest request) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, (req, res) -> {
            passedThrough.incrementAndGet();
            ((HttpServletResponse) res).setStatus(chainStatus);
        });
        return response;
    }

    private static MockHttpServletRequest changePassword(String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest("PUT", "/api/v1/users/me/password");
        request.setRemoteAddr(remoteAddr);
        return request;
    }

    private static MockHttpServletRequest post(String uri, String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", uri);
        request.setRemoteAddr(remoteAddr);
        return request;
    }
}
