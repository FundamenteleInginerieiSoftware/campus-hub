package com.campus.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The rate limit through the real filter chain (SecurityConfig adds AuthRateLimitFilter), with the
 * real limits of application.yml: 10 failed logins and 60 logins in all per minute (the same for
 * password changes, counted apart), 5 registrations per 5 minutes, 20 forgot-password requests and
 * 10 reset-password attempts per 15 minutes.
 *
 * <p>Bug fixed: a {@code @TestPropertySource} here made Spring build a second application context
 * with its own database pool, and CI's PostgreSQL ran out of connections (ReservationConcurrencyIT
 * failed). Fix: share the cached context and switch the limiter on through its properties bean,
 * which the filter reads on every request. Each test uses its own IPs, because the limiter's
 * counts live as long as that shared context.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AuthRateLimitIT {

    private static final String BAD_LOGIN = """
            {"email": "nobody@campus.test", "password": "wrong-password"}
            """;

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JsonMapper jsonMapper;

    @Autowired
    AuthRateLimitProperties limits;

    // application-test.yml switches the limiter off for every other test; tests run one at a time,
    // so switching it on here and off again afterwards affects nobody else.
    @BeforeEach
    void enableLimiter() {
        limits.setEnabled(true);
    }

    @AfterEach
    void restoreTestDefault() {
        limits.setEnabled(false);
        limits.setTrustForwardedFor(false);
        limits.setOriginVerifySecret("");
    }

    @Test
    void blocksEleventhFailedLoginWithTooManyRequestsProblemDetail() throws Exception {
        String ip = "198.51.100.10";

        for (int attempt = 1; attempt <= 10; attempt++) {
            MockHttpServletResponse response = login(ip, BAD_LOGIN);

            assertThat(response.getStatus())
                    .as(
                            "failed login %d of 10 must reach AuthController and get 401; see AuthRateLimitFilter / AuthService.login; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(401);
            assertThat(jsonMapper
                            .readTree(response.getContentAsString())
                            .get("code")
                            .asString())
                    .as("failed login returns INVALID_CREDENTIALS; see AuthService.login")
                    .isEqualTo("INVALID_CREDENTIALS");
        }

        assertTooManyRequests(login(ip, BAD_LOGIN), "/api/v1/auth/login");
    }

    @Test
    void successfulLoginsSkipTheFailedLimitButStopAtSixtyAMinute() throws Exception {
        String ip = "198.51.100.50";
        register("198.51.100.51", "ratelimit-ok@campus.test");
        String goodLogin = """
                {"email": "ratelimit-ok@campus.test", "password": "strong-password-123"}
                """;

        for (int attempt = 1; attempt <= 60; attempt++) {
            MockHttpServletResponse response = login(ip, goodLogin);
            assertThat(response.getStatus())
                    .as(
                            "successful login %d of 60 (past the failed-login limit of 10) must still get 200: only wrong passwords count towards the 10; see AuthRateLimitFilter.doFilterInternal; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(200);
        }

        // 61st within the minute: max-login-requests counts every login, so a correct password in a
        // loop can't keep BCrypt busy.
        assertTooManyRequests(login(ip, goodLogin), "/api/v1/auth/login");
    }

    // A stolen token must not give unlimited guesses at the current password (doc 78): same 10 failed
    // attempts per minute and IP as login, with its own count.
    @Test
    void blocksEleventhWrongCurrentPasswordWithTooManyRequests() throws Exception {
        register("198.51.100.60", "ratelimit-change@campus.test");
        String token = JsonPath.read(login("198.51.100.60", """
                                {"email": "ratelimit-change@campus.test", "password": "strong-password-123"}
                                """).getContentAsString(), "$.accessToken");
        String ip = "198.51.100.61";
        String wrongGuess = """
                {"currentPassword": "wrong-guess-123", "newPassword": "brand-new-pass-456"}
                """;

        for (int attempt = 1; attempt <= 10; attempt++) {
            MockHttpServletResponse response = changePassword(ip, token, wrongGuess);
            assertThat(response.getStatus())
                    .as(
                            "wrong current password %d of 10 must reach UserService and get 400; see AuthRateLimitFilter / UserService.changePassword; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(400);
        }

        assertTooManyRequests(changePassword(ip, token, wrongGuess), "/api/v1/users/me/password");
    }

    @Test
    void pingRemainsAllowedWhileSameIpIsRateLimitedOnLogin() throws Exception {
        String ip = "198.51.100.20";
        for (int i = 0; i < 10; i++) {
            login(ip, BAD_LOGIN);
        }

        MockHttpServletResponse blockedLogin = login(ip, BAD_LOGIN);
        assertThat(blockedLogin.getStatus())
                .as(
                        "11th failed login from %s must be blocked with 429 before testing ping; see AuthRateLimitFilter; body: %s",
                        ip, blockedLogin.getContentAsString())
                .isEqualTo(429);

        MockHttpServletResponse pingResponse = mockMvc.perform(
                        get("/api/v1/auth/ping").with(remoteAddr(ip)))
                .andReturn()
                .getResponse();

        assertThat(pingResponse.getStatus())
                .as(
                        "GET /api/v1/auth/ping must stay open even while login is rate-limited; see AuthRateLimitFilter; body: %s",
                        pingResponse.getContentAsString())
                .isEqualTo(200);
        assertThat(jsonMapper
                        .readTree(pingResponse.getContentAsString())
                        .get("message")
                        .asString())
                .as("ping still returns pong; see AuthController.ping")
                .isEqualTo("pong");
    }

    @Test
    void blocksSixthRegisterAttemptWithTooManyRequests() throws Exception {
        String ip = "198.51.100.30";

        for (int attempt = 1; attempt <= 5; attempt++) {
            MockHttpServletResponse response = register(ip, "ratelimit-" + attempt + "@campus.test");

            assertThat(response.getStatus())
                    .as(
                            "register attempt %d of 5 must succeed with 201; see AuthRateLimitFilter / AuthController.register; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(201);
        }

        assertTooManyRequests(register(ip, "ratelimit-6@campus.test"), "/api/v1/auth/register");
    }

    @Test
    void secondClientIpIsNotBlockedByFirstClientsLimit() throws Exception {
        String firstIp = "198.51.100.40";
        String secondIp = "198.51.100.41";
        for (int i = 0; i < 10; i++) {
            login(firstIp, BAD_LOGIN);
        }

        MockHttpServletResponse firstIpBlocked = login(firstIp, BAD_LOGIN);
        assertThat(firstIpBlocked.getStatus())
                .as(
                        "first IP must be blocked with 429 on its 11th failed login; see AuthRateLimitFilter; body: %s",
                        firstIpBlocked.getContentAsString())
                .isEqualTo(429);

        MockHttpServletResponse secondIpResponse = login(secondIp, BAD_LOGIN);
        assertThat(secondIpResponse.getStatus())
                .as(
                        "a second client IP must not be affected by the first IP's login limit (gets 401, not 429); see AuthRateLimitFilter / AuthRateLimiter; body: %s",
                        secondIpResponse.getContentAsString())
                .isEqualTo(401);
        assertThat(jsonMapper
                        .readTree(secondIpResponse.getContentAsString())
                        .get("code")
                        .asString())
                .as("second client IP reaches AuthService and gets INVALID_CREDENTIALS; see AuthService.login")
                .isEqualTo("INVALID_CREDENTIALS");
    }

    // Forgot password (#430): the real limit is 20 per 15 minutes per IP. An unknown e-mail still
    // answers 204 (no enumeration), so the 21st is the first refusal.
    @Test
    void blocksTwentyFirstForgotPasswordRequest() throws Exception {
        String ip = "198.51.100.60";
        String body = """
                {"email": "nobody-rate@campus.test"}
                """;
        for (int attempt = 1; attempt <= 20; attempt++) {
            MockHttpServletResponse response = postJson("/api/v1/auth/forgot-password", ip, body);
            assertThat(response.getStatus())
                    .as(
                            "forgot-password %d of 20 must reach PasswordResetController and get 204; see AuthRateLimitFilter; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(204);
        }

        assertTooManyRequests(postJson("/api/v1/auth/forgot-password", ip, body), "/api/v1/auth/forgot-password");
    }

    // Reset password: 10 per 15 minutes per IP, every attempt counted.
    @Test
    void blocksEleventhResetPasswordAttempt() throws Exception {
        String ip = "198.51.100.61";
        String body = """
                {"token": "not-a-real-token", "newPassword": "newpass123"}
                """;
        for (int attempt = 1; attempt <= 10; attempt++) {
            MockHttpServletResponse response = postJson("/api/v1/auth/reset-password", ip, body);
            assertThat(response.getStatus())
                    .as(
                            "reset-password %d of 10 with a junk token must reach PasswordResetService and get 400; see AuthRateLimitFilter; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(400);
        }

        assertTooManyRequests(postJson("/api/v1/auth/reset-password", ip, body), "/api/v1/auth/reset-password");
    }

    // X-Origin-Verify through the real filter chain (reusing the cached Spring context by toggling
    // AuthRateLimitProperties, no extra Hikari pool): without the secret, X-Forwarded-For is ignored.
    @Test
    void originVerifySecretGatesTrustedForwardedForInTheRealFilterChain() throws Exception {
        String secret = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ01";
        String proxyIp = "130.176.0.90";
        limits.setTrustForwardedFor(true);
        limits.setOriginVerifySecret(secret);

        // 10 failed logins without X-Origin-Verify, each forging a different X-Forwarded-For IP:
        // all 10 must count against proxyIp, so the 11th without the secret gets 429.
        for (int attempt = 1; attempt <= 10; attempt++) {
            MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/login")
                            .with(remoteAddr(proxyIp))
                            .header("X-Forwarded-For", "203.0.113." + attempt)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(BAD_LOGIN))
                    .andReturn()
                    .getResponse();
            assertThat(response.getStatus())
                    .as(
                            "attempt %d of 10 without X-Origin-Verify reaches AuthController (body: %s); see AuthRateLimitFilter.fromOurCloudFront",
                            attempt, response.getContentAsString())
                    .isEqualTo(401);
        }

        MockHttpServletResponse spoofedEleventh = mockMvc.perform(post("/api/v1/auth/login")
                        .with(remoteAddr(proxyIp))
                        .header("X-Forwarded-For", "203.0.113.11")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(BAD_LOGIN))
                .andReturn()
                .getResponse();
        assertTooManyRequests(spoofedEleventh, "/api/v1/auth/login");

        // Same proxy IP, now carrying our real X-Origin-Verify secret and a fresh client IP:
        // counted by 203.0.113.99 (not blocked by proxyIp), so it reaches AuthController (401).
        MockHttpServletResponse verifiedClient = mockMvc.perform(post("/api/v1/auth/login")
                        .with(remoteAddr(proxyIp))
                        .header("X-Origin-Verify", secret)
                        .header("X-Forwarded-For", "10.0.0.1, 203.0.113.99")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(BAD_LOGIN))
                .andReturn()
                .getResponse();
        assertThat(verifiedClient.getStatus())
                .as(
                        "valid X-Origin-Verify trusts the last X-Forwarded-For IP instead of the blocked proxy IP (body: %s); see AuthRateLimitFilter.fromOurCloudFront",
                        verifiedClient.getContentAsString())
                .isEqualTo(401);
    }

    private MockHttpServletResponse postJson(String path, String ip, String body) throws Exception {
        return mockMvc.perform(post(path)
                        .with(remoteAddr(ip))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn()
                .getResponse();
    }

    private MockHttpServletResponse login(String ip, String body) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                        .with(remoteAddr(ip))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn()
                .getResponse();
    }

    private MockHttpServletResponse changePassword(String ip, String token, String body) throws Exception {
        return mockMvc.perform(put("/api/v1/users/me/password")
                        .with(remoteAddr(ip))
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn()
                .getResponse();
    }

    private MockHttpServletResponse register(String ip, String email) throws Exception {
        String body = """
                {"email": "%s", "password": "strong-password-123", "fullName": "Rate User"}
                """.formatted(email);
        return mockMvc.perform(post("/api/v1/auth/register")
                        .with(remoteAddr(ip))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn()
                .getResponse();
    }

    private void assertTooManyRequests(MockHttpServletResponse response, String expectedPath) throws Exception {
        String rawBody = response.getContentAsString();
        assertThat(response.getStatus())
                .as(
                        "exceeding auth rate limit on %s must return 429; see AuthRateLimitFilter; body: %s",
                        expectedPath, rawBody)
                .isEqualTo(429);
        assertThat(response.getContentType())
                .as("429 response must use RFC 9457 application/problem+json; see SecurityErrorHandler")
                .startsWith(MediaType.APPLICATION_PROBLEM_JSON_VALUE);

        String retryAfterHeader = response.getHeader(HttpHeaders.RETRY_AFTER);
        assertThat(retryAfterHeader)
                .as("429 response must include Retry-After header; see SecurityErrorHandler.writeTooManyRequests")
                .isNotNull();
        assertThat(Long.parseLong(retryAfterHeader))
                .as("Retry-After header must be at least 1 second; see AuthRateLimiter.secondsUntil")
                .isGreaterThanOrEqualTo(1L);

        JsonNode body = jsonMapper.readTree(rawBody);
        assertThat(body.get("status").asInt())
                .as("ProblemDetail status must be 429; see SecurityErrorHandler.writeTooManyRequests")
                .isEqualTo(429);
        assertThat(body.get("code").asString())
                .as("ProblemDetail code must be RATE_LIMIT_EXCEEDED; see SecurityErrorHandler.writeTooManyRequests")
                .isEqualTo("RATE_LIMIT_EXCEEDED");
        assertThat(body.get("instance").asString())
                .as("ProblemDetail instance must match request URI; see SecurityErrorHandler.write")
                .isEqualTo(expectedPath);
        assertThat(body.get("detail").asString())
                .as(
                        "ProblemDetail detail must be generic and never leak internals; see SecurityErrorHandler.writeTooManyRequests")
                .startsWith("Too many attempts. Try again in ");
    }

    private static RequestPostProcessor remoteAddr(String ip) {
        return request -> {
            request.setRemoteAddr(ip);
            return request;
        };
    }
}
