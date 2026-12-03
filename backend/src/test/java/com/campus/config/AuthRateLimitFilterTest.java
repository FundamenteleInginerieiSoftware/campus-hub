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

    // Same shape as the real one (64 letters and digits, infra/ssm.tf), made up for the test.
    private static final String SECRET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ01";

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
    void behindOurCloudFrontWithTheSecretTheLastForwardedForEntryCounts() {
        limits.setTrustForwardedFor(true);
        limits.setOriginVerifySecret(SECRET);
        MockHttpServletRequest request = fromCloudFront("10.0.0.1, 203.0.113.5");
        request.addHeader("X-Origin-Verify", SECRET);

        assertThat(filter.clientOf(request))
                .as("X-Origin-Verify matches: the request came through our distribution, so its last"
                        + " X-Forwarded-For entry is the real client; see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("203.0.113.5");
    }

    @Test
    void anotherDistributionWithoutTheSecretCantChooseItsIp() {
        limits.setTrustForwardedFor(true);
        limits.setOriginVerifySecret(SECRET);
        MockHttpServletRequest missing = fromCloudFront("203.0.113.5");
        MockHttpServletRequest wrong = fromCloudFront("203.0.113.5");
        wrong.addHeader("X-Origin-Verify", "guess");
        // Same length, last character changed: MessageDigest.isEqual must compare every byte.
        MockHttpServletRequest oneCharOff = fromCloudFront("203.0.113.5");
        oneCharOff.addHeader("X-Origin-Verify", SECRET.substring(0, SECRET.length() - 1) + "X");

        assertThat(filter.clientOf(missing))
                .as("no X-Origin-Verify: any CloudFront distribution can reach port 8080, so its"
                        + " X-Forwarded-For is ignored (getRemoteAddr); see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("130.176.0.1");
        assertThat(filter.clientOf(wrong))
                .as("wrong X-Origin-Verify: X-Forwarded-For ignored; see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("130.176.0.1");
        assertThat(filter.clientOf(oneCharOff))
                .as("X-Origin-Verify one character off: X-Forwarded-For ignored; see"
                        + " AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("130.176.0.1");
    }

    @Test
    void theSecretCountsOnAnyXOriginVerifyLine() {
        limits.setTrustForwardedFor(true);
        limits.setOriginVerifySecret(SECRET);
        MockHttpServletRequest withOurs = fromCloudFront("203.0.113.5");
        withOurs.addHeader("X-Origin-Verify", "browser-sent");
        withOurs.addHeader("X-Origin-Verify", SECRET);
        MockHttpServletRequest onlyFakes = fromCloudFront("203.0.113.5");
        onlyFakes.addHeader("X-Origin-Verify", "fake-1");
        onlyFakes.addHeader("X-Origin-Verify", "fake-2");

        assertThat(filter.clientOf(withOurs))
                .as("an extra line before ours must not hide our secret; see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("203.0.113.5");
        assertThat(filter.clientOf(onlyFakes))
                .as("several wrong lines are still no secret; see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("130.176.0.1");
    }

    @Test
    void anotherDistributionStillGetsLimitedNotRejected() throws Exception {
        limits.setTrustForwardedFor(true);
        limits.setOriginVerifySecret(SECRET);
        send(fromCloudFront("203.0.113.5"));
        MockHttpServletResponse blocked = send(fromCloudFront("203.0.113.77"));

        assertThat(passedThrough.get())
                .as("without the secret the first login still goes through (not a 403), counted by"
                        + " getRemoteAddr; see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo(1);
        assertThat(blocked.getStatus())
                .as("a new forged X-Forwarded-For entry must not give a fresh limit without the secret; see"
                        + " AuthRateLimitFilter.clientOf")
                .isEqualTo(429);
    }

    @Test
    void withoutAConfiguredSecretForwardedForIsTrustedAsBefore() {
        limits.setTrustForwardedFor(true);
        limits.setOriginVerifySecret("");

        assertThat(filter.clientOf(fromCloudFront("10.0.0.1, 203.0.113.5")))
                .as("blank ORIGIN_VERIFY_SECRET (infra not applied yet): keep #388's behaviour, last"
                        + " X-Forwarded-For entry; see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("203.0.113.5");
    }

    @Test
    void aNullSecretCountsAsNotConfigured() {
        limits.setTrustForwardedFor(true);
        limits.setOriginVerifySecret(null);

        assertThat(filter.clientOf(fromCloudFront("203.0.113.5")))
                .as("origin-verify-secret set to null (e.g. an empty YAML value) behaves like blank, no"
                        + " NullPointerException; see AuthRateLimitFilter.fromOurCloudFront")
                .isEqualTo("203.0.113.5");
    }

    @Test
    void theSecretAloneDoesNotTurnOnForwardedFor() {
        limits.setOriginVerifySecret(SECRET);
        MockHttpServletRequest request = fromCloudFront("203.0.113.5");
        request.addHeader("X-Origin-Verify", SECRET);

        assertThat(filter.clientOf(request))
                .as("trust-forwarded-for=false (everywhere but prod) wins even with a matching secret; see"
                        + " AuthRateLimitFilter.clientOf")
                .isEqualTo("130.176.0.1");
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
        assertThat(AuthRateLimitFilter.networkOf(null))
                .as("null remote address maps to 'invalid' instead of throwing NPE; see AuthRateLimitFilter.networkOf")
                .isEqualTo("invalid");
    }

    @Test
    void behindCloudFrontMissingForwardedForFallsBackToRemoteAddrAndNullRemoteAddrIsInvalid() {
        limits.setTrustForwardedFor(true);
        MockHttpServletRequest missingHeader = post("/api/v1/auth/login", "130.176.0.4");
        MockHttpServletRequest blankHeader = post("/api/v1/auth/login", "130.176.0.4");
        blankHeader.addHeader("X-Forwarded-For", "   ");
        MockHttpServletRequest nullRemoteAddr = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        nullRemoteAddr.setRemoteAddr(null);

        assertThat(filter.clientOf(missingHeader))
                .as("missing X-Forwarded-For falls back to remoteAddr; see AuthRateLimitFilter.clientOf")
                .isEqualTo("130.176.0.4");
        assertThat(filter.clientOf(blankHeader))
                .as("blank X-Forwarded-For entry resolves to 'invalid'; see AuthRateLimitFilter.networkOf")
                .isEqualTo("invalid");
        assertThat(filter.clientOf(nullRemoteAddr))
                .as("null remoteAddr resolves to 'invalid'; see AuthRateLimitFilter.networkOf")
                .isEqualTo("invalid");
    }

    // Forgot password (#430): a 204 still counts (unlike a login that worked), because it may have
    // sent an e-mail; a reset counts whatever it answers.
    @Test
    void forgotAndResetPasswordCountEveryAttemptEvenA204() throws Exception {
        // Distinct from forgot/reset (1) so misrouting forgot-password to the login bucket fails this test.
        limits.setMaxLoginAttempts(5);
        limits.setMaxForgotPasswordRequests(1);
        limits.setMaxResetPasswordAttempts(1);
        chainStatus = 204;

        send(post("/api/v1/auth/forgot-password", "198.51.100.40"));
        MockHttpServletResponse secondForgot = send(post("/api/v1/auth/forgot-password", "198.51.100.40"));
        send(post("/api/v1/auth/reset-password", "198.51.100.40"));
        MockHttpServletResponse secondReset = send(post("/api/v1/auth/reset-password", "198.51.100.40"));

        assertThat(secondForgot.getStatus())
                .as(
                        "2nd forgot-password with max 1 must get 429 even though the 1st answered 204; see AuthRateLimitFilter.doFilterInternal (everyAttemptCounts)")
                .isEqualTo(429);
        assertThat(secondForgot.getHeader("Retry-After"))
                .as(
                        "forgot-password uses the 15-minute passwordResetWindow (900 s), not login's 60 s; see AuthRateLimitFilter.endpointOf")
                .isEqualTo("900");
        assertThat(secondReset.getStatus())
                .as(
                        "reset-password has its own count: its 1st passes, its 2nd gets 429; see AuthRateLimiter.tryPasswordReset")
                .isEqualTo(429);
        assertThat(secondReset.getHeader("Retry-After"))
                .as("max 1 per 15 min: wait the whole window; see AuthRateLimitProperties.passwordResetWindow")
                .isEqualTo("900");
        assertThat(passedThrough.get())
                .as("only the first forgot and the first reset reach the controller; see AuthRateLimitFilter")
                .isEqualTo(2);
    }

    @Test
    void getOnTheResetPathsIsNotCounted() throws Exception {
        limits.setMaxForgotPasswordRequests(1);
        for (int i = 0; i < 3; i++) {
            MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/auth/forgot-password");
            request.setRemoteAddr("198.51.100.41");
            send(request);
        }

        assertThat(passedThrough.get())
                .as("only POST is limited, like the other auth endpoints; see AuthRateLimitFilter.endpointOf")
                .isEqualTo(3);
    }

    private MockHttpServletResponse send(MockHttpServletRequest request) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, (req, res) -> {
            passedThrough.incrementAndGet();
            ((HttpServletResponse) res).setStatus(chainStatus);
        });
        return response;
    }

    // A login reaching the server from a CloudFront server (ours or anybody's).
    private static MockHttpServletRequest fromCloudFront(String forwardedFor) {
        MockHttpServletRequest request = post("/api/v1/auth/login", "130.176.0.1");
        request.addHeader("X-Forwarded-For", forwardedFor);
        return request;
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
