package com.campus.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The rate limit through the real filter chain (SecurityConfig adds AuthRateLimitFilter). Each test
 * uses its own IPs, because the limiter's counts live as long as the Spring context.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(
        properties = {
            "app.auth.rate-limit.enabled=true",
            "app.auth.rate-limit.max-login-attempts=3",
            "app.auth.rate-limit.max-register-attempts=2"
        })
@Transactional
class AuthRateLimitIT {

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JsonMapper jsonMapper;

    @Test
    void blocksFourthLoginAttemptWithTooManyRequestsProblemDetail() throws Exception {
        String ip = "198.51.100.10";
        String badLogin = """
                {"email": "nobody@campus.test", "password": "wrong-password"}
                """;

        for (int attempt = 1; attempt <= 3; attempt++) {
            MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/login")
                            .with(remoteAddr(ip))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(badLogin))
                    .andReturn()
                    .getResponse();

            assertThat(response.getStatus())
                    .as(
                            "login attempt %d of 3 must reach AuthController and fail with 401; see AuthRateLimitFilter / AuthService.login; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(401);
            assertThat(jsonMapper
                            .readTree(response.getContentAsString())
                            .get("code")
                            .asString())
                    .as("failed login returns INVALID_CREDENTIALS; see AuthService.login")
                    .isEqualTo("INVALID_CREDENTIALS");
        }

        MockHttpServletResponse blocked = mockMvc.perform(post("/api/v1/auth/login")
                        .with(remoteAddr(ip))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badLogin))
                .andReturn()
                .getResponse();

        assertTooManyRequests(blocked, "/api/v1/auth/login");
    }

    @Test
    void pingRemainsAllowedWhileSameIpIsRateLimitedOnLogin() throws Exception {
        String ip = "198.51.100.20";
        String badLogin = """
                {"email": "nobody@campus.test", "password": "wrong-password"}
                """;

        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                    .with(remoteAddr(ip))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(badLogin));
        }

        MockHttpServletResponse blockedLogin = mockMvc.perform(post("/api/v1/auth/login")
                        .with(remoteAddr(ip))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badLogin))
                .andReturn()
                .getResponse();
        assertThat(blockedLogin.getStatus())
                .as(
                        "4th login from %s must be blocked with 429 before testing ping; see AuthRateLimitFilter; body: %s",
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
    void blocksThirdRegisterAttemptWithTooManyRequests() throws Exception {
        String ip = "198.51.100.30";

        for (int attempt = 1; attempt <= 2; attempt++) {
            String body = """
                    {"email": "ratelimit-%d@campus.test", "password": "strong-password-123", "fullName": "Rate User %d"}
                    """.formatted(attempt, attempt);
            MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/register")
                            .with(remoteAddr(ip))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andReturn()
                    .getResponse();

            assertThat(response.getStatus())
                    .as(
                            "register attempt %d of 2 must succeed with 201; see AuthRateLimitFilter / AuthController.register; body: %s",
                            attempt, response.getContentAsString())
                    .isEqualTo(201);
        }

        MockHttpServletResponse blocked = mockMvc.perform(post("/api/v1/auth/register")
                        .with(remoteAddr(ip))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "ratelimit-3@campus.test", "password": "strong-password-123", "fullName": "Rate User 3"}
                                """))
                .andReturn()
                .getResponse();

        assertTooManyRequests(blocked, "/api/v1/auth/register");
    }

    @Test
    void secondClientIpIsNotBlockedByFirstClientsLimit() throws Exception {
        String firstIp = "198.51.100.40";
        String secondIp = "198.51.100.41";
        String badLogin = """
                {"email": "nobody@campus.test", "password": "wrong-password"}
                """;

        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                    .with(remoteAddr(firstIp))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(badLogin));
        }

        MockHttpServletResponse firstIpBlocked = mockMvc.perform(post("/api/v1/auth/login")
                        .with(remoteAddr(firstIp))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badLogin))
                .andReturn()
                .getResponse();
        assertThat(firstIpBlocked.getStatus())
                .as(
                        "first IP must be blocked with 429 on 4th login; see AuthRateLimitFilter; body: %s",
                        firstIpBlocked.getContentAsString())
                .isEqualTo(429);

        MockHttpServletResponse secondIpResponse = mockMvc.perform(post("/api/v1/auth/login")
                        .with(remoteAddr(secondIp))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badLogin))
                .andReturn()
                .getResponse();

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
                .as("Retry-After header must be at least 1 second; see AuthRateLimiter.retryAfterSeconds")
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
