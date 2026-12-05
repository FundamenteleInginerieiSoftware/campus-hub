package com.campus.user.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.campus.user.service.LoggingPasswordResetMailer;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

/**
 * Forgot password end to end (#430): real app, real BCrypt, real commits on campus_test. The "e-mail"
 * is the dev mailer's log line (LoggingPasswordResetMailer), captured with a Logback ListAppender, so the
 * tests read the link exactly as a teammate copies it from the console.
 *
 * <p>Not @Transactional: the mail goes out after the commit, so the commit must really happen. Each test
 * makes its own users (random e-mails); {@link #cleanUp} deletes them, their audit rows and (by the
 * ON DELETE CASCADE) their links. Races are made deterministic as in PasswordChangeRevokesTokensIT: a
 * separate JDBC connection holds a lock, and the test waits until PostgreSQL shows the requests queued.
 */
@SpringBootTest
@AutoConfigureMockMvc
class PasswordResetIT {

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Autowired
    DataSource dataSource;

    @Autowired
    JsonMapper jsonMapper;

    // The app's shared Clock: times written by hand are relative to it, never a calendar day.
    @Autowired
    Clock clock;

    private final List<Long> createdUserIds = new ArrayList<>();
    private final ListAppender<ILoggingEvent> mails = new ListAppender<>();
    private final Logger mailerLog = (Logger) LoggerFactory.getLogger(LoggingPasswordResetMailer.class);

    @BeforeEach
    void captureMails() {
        mails.start();
        mailerLog.addAppender(mails);
    }

    @AfterEach
    void cleanUp() {
        mailerLog.detachAppender(mails);
        for (Long id : createdUserIds) {
            jdbcTemplate.update(
                    "DELETE FROM audit_logs WHERE actor_id = ? OR (entity_type = 'USER' AND entity_id = ?)", id, id);
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", id);
        }
    }

    // No enumeration: an unknown e-mail, a disabled account and a real one all get the same empty 204.
    @Test
    void sameEmpty204ForUnknownDisabledAndKnownEmails() throws Exception {
        TestUser known = register("oldPass123");
        TestUser disabled = register("oldPass123");
        jdbcTemplate.update("UPDATE users SET enabled = false WHERE id = ?", disabled.id());

        MockHttpServletResponse forKnown = forgot(known.email());
        MockHttpServletResponse forDisabled = forgot(disabled.email());
        MockHttpServletResponse forUnknown = forgot("nobody-" + UUID.randomUUID() + "@campus.test");

        for (MockHttpServletResponse response : List.of(forKnown, forDisabled, forUnknown)) {
            assertThat(response.getStatus())
                    .as(
                            "forgot-password must answer 204 whoever asks (body: %s); see PasswordResetService.requestReset",
                            response.getContentAsString())
                    .isEqualTo(204);
            assertThat(response.getContentAsString())
                    .as("no body at all, so the answers can't differ; see PasswordResetController.forgotPassword")
                    .isEmpty();
        }
        assertThat(linksSentTo(known.email()))
                .as("the known account gets one link")
                .hasSize(1);
        assertThat(linksSentTo(disabled.email()))
                .as("a disabled account gets no link; see PasswordResetService.requestReset")
                .isEmpty();
        assertThat(linkRows(disabled)).as("and no row").isZero();
    }

    @Test
    void linkFromTheMailResetsThePasswordOnce() throws Exception {
        TestUser user = register("oldPass123");
        String token = requestLink(user);

        MockHttpServletResponse reset = reset(token, "newPass456");

        assertThat(reset.getStatus())
                .as(
                        "a fresh link must reset the password with 204 (body: %s); see PasswordResetService.resetPassword",
                        reset.getContentAsString())
                .isEqualTo(204);
        assertThat(loginStatus(user, "newPass456"))
                .as("the new password logs in")
                .isEqualTo(200);
        assertThat(loginStatus(user, "oldPass123"))
                .as("the old password no longer does")
                .isEqualTo(401);
        MockHttpServletResponse again = reset(token, "thirdPass789");
        assertThat(again.getStatus())
                .as(
                        "the same link a second time must be refused (body: %s); see PasswordResetToken.isUsableAt",
                        again.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(again))
                .as("a used link gets the one generic code; see PasswordResetService.invalidToken")
                .isEqualTo("INVALID_RESET_TOKEN");
        assertThat(loginStatus(user, "newPass456"))
                .as("the refused second use changed nothing")
                .isEqualTo(200);
    }

    // The table holds only the SHA-256 of the token, and the audit row holds neither token nor password.
    @Test
    void onlyTheHashIsStoredAndTheAuditHasNoSecrets() throws Exception {
        TestUser user = register("oldPass123");
        String token = requestLink(user);
        reset(token, "newPass456");

        String stored = jdbcTemplate.queryForObject(
                "SELECT token_hash FROM password_reset_tokens WHERE user_id = ?", String.class, user.id());
        assertThat(stored)
                .as("token_hash is the hex SHA-256 of the raw token; see PasswordResetService.sha256Hex")
                .isEqualTo(sha256Hex(token))
                .isNotEqualTo(token);
        List<String> details = jdbcTemplate.queryForList(
                "SELECT action || ' ' || coalesce(details, '') FROM audit_logs WHERE entity_type = 'USER' AND entity_id = ?"
                        + " AND action LIKE 'USER_PASSWORD_RESET%' ORDER BY id",
                String.class, user.id());
        assertThat(details)
                .as("one audit row for the request, one for the reset; see PasswordResetService")
                .containsExactly(
                        "USER_PASSWORD_RESET_REQUESTED Reset link created",
                        "USER_PASSWORD_RESET Password reset with an e-mail link");
    }

    @Test
    void expiredLinkIsRefused() throws Exception {
        TestUser user = register("oldPass123");
        String token = requestLink(user);
        jdbcTemplate.update(
                "UPDATE password_reset_tokens SET expires_at = ? WHERE user_id = ?",
                LocalDateTime.now(clock).minusSeconds(1),
                user.id());

        MockHttpServletResponse reset = reset(token, "newPass456");

        assertThat(reset.getStatus())
                .as(
                        "an expired link must get 400 (body: %s); see PasswordResetToken.isUsableAt",
                        reset.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(reset))
                .as("the same code as an unknown link, not a 410; see PasswordResetService.invalidToken")
                .isEqualTo("INVALID_RESET_TOKEN");
        assertThat(loginStatus(user, "oldPass123"))
                .as("the password stays the same")
                .isEqualTo(200);
    }

    @Test
    void unknownLinkGetsTheSameCode() throws Exception {
        MockHttpServletResponse reset = reset("made-up-token", "newPass456");

        assertThat(reset.getStatus())
                .as("an unknown link is 400, not 404; see PasswordResetService.resetPassword")
                .isEqualTo(400);
        assertThat(codeOf(reset))
                .as("one code for every bad link; see PasswordResetService.invalidToken")
                .isEqualTo("INVALID_RESET_TOKEN");
    }

    // #422: a reset raises token_version, so a token a thief copied before stops working at once.
    @Test
    void oldLoginTokensGet401AfterAReset() throws Exception {
        TestUser user = register("oldPass123");
        String oldJwt = login(user, "oldPass123");
        assertThat(meStatus(oldJwt)).as("setup: the token works before").isEqualTo(200);

        reset(requestLink(user), "newPass456");

        assertThat(meStatus(oldJwt))
                .as(
                        "a token from before the reset must get 401; see User.changePassword + SecurityConfig.activeUserFromToken")
                .isEqualTo(401);
        assertThat(versionOf(user)).as("token_version raised from 0 to 1").isEqualTo(1);
    }

    // Only the newest link works: asking again (after the one-minute gap) makes the older e-mail useless.
    @Test
    void newerLinkMakesTheOlderOneUseless() throws Exception {
        TestUser user = register("oldPass123");
        String first = requestLink(user);
        // Move the first link two minutes back, past the one-mail-a-minute gap.
        jdbcTemplate.update(
                "UPDATE password_reset_tokens SET created_at = created_at - interval '2 minutes' WHERE user_id = ?",
                user.id());
        forgot(user.email());
        List<String> links = linksSentTo(user.email());
        assertThat(links).as("setup: two mails").hasSize(2);
        String second = tokenOf(links.get(1));

        MockHttpServletResponse withFirst = reset(first, "newPass456");
        assertThat(withFirst.getStatus())
                .as(
                        "the older link must be refused once a newer one was sent; see PasswordResetTokenRepository.markUnusedAsUsed")
                .isEqualTo(400);
        assertThat(reset(second, "newPass456").getStatus())
                .as("the newest link works")
                .isEqualTo(204);
    }

    // Bug fixed (#430 review): a link e-mailed before a password change stayed usable afterwards, so
    // whoever could read that e-mail could still take the account over. UserService.changePassword now
    // ends every unused link of the user.
    @Test
    void passwordChangeEndsAnOpenResetLink() throws Exception {
        TestUser user = register("oldPass123");
        String token = requestLink(user);
        String jwt = login(user, "oldPass123");
        MockHttpServletResponse change = mockMvc.perform(put("/api/v1/users/me/password")
                        .header("Authorization", "Bearer " + jwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new ChangePasswordRequest("oldPass123", "changed123"))))
                .andReturn()
                .getResponse();
        assertThat(change.getStatus())
                .as("setup: the password change (body: %s)", change.getContentAsString())
                .isEqualTo(200);

        MockHttpServletResponse reset = reset(token, "attacker123");

        assertThat(reset.getStatus())
                .as(
                        "a link from before a password change must be refused (body: %s); see UserService.changePassword (markUnusedAsUsed)",
                        reset.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(reset))
                .as("the same generic code as any dead link; see PasswordResetService.invalidToken")
                .isEqualTo("INVALID_RESET_TOKEN");
        assertThat(loginStatus(user, "changed123"))
                .as("the password chosen in the change stays; see UserService.changePassword")
                .isEqualTo(200);
    }

    @Test
    void secondRequestWithinAMinuteSendsNoMail() throws Exception {
        TestUser user = register("oldPass123");

        assertThat(forgot(user.email()).getStatus())
                .as("setup: the first request")
                .isEqualTo(204);
        MockHttpServletResponse second = forgot(user.email());

        assertThat(second.getStatus())
                .as("still the same 204, nothing to tell apart")
                .isEqualTo(204);
        assertThat(linksSentTo(user.email()))
                .as("only one mail per minute per account; see PasswordResetService.tooManyLinks")
                .hasSize(1);
        assertThat(linkRows(user)).as("and only one row").isEqualTo(1);
    }

    @Test
    void accountDisabledAfterTheMailCantReset() throws Exception {
        TestUser user = register("oldPass123");
        String token = requestLink(user);
        jdbcTemplate.update("UPDATE users SET enabled = false WHERE id = ?", user.id());

        MockHttpServletResponse reset = reset(token, "newPass456");

        assertThat(reset.getStatus())
                .as("a disabled account can't reset (same 400); see PasswordResetService.resetPassword")
                .isEqualTo(400);
        assertThat(codeOf(reset))
                .as("disabled gets the same code as a bad link; see PasswordResetService.invalidToken")
                .isEqualTo("INVALID_RESET_TOKEN");
    }

    @Test
    void newPasswordFollowsTheRegisterRules() throws Exception {
        TestUser user = register("oldPass123");
        String token = requestLink(user);

        MockHttpServletResponse tooShort = reset(token, "short");
        MockHttpServletResponse tooManyBytes = reset(token, "ș".repeat(37));

        assertThat(List.of(tooShort.getStatus(), tooManyBytes.getStatus()))
                .as("under 8 characters or over 72 UTF-8 bytes must be 400; see ResetPasswordRequest")
                .containsExactly(400, 400);
        assertThat(codeOf(tooManyBytes))
                .as(
                        "37 x 'ș' = 74 UTF-8 bytes breaks the BCrypt limit; see ResetPasswordRequest.isNewPasswordWithinBcryptLimit")
                .isEqualTo("VALIDATION_FAILED");
        assertThat(reset(token, "newPass456").getStatus())
                .as("a rejected password does not use the link up")
                .isEqualTo(204);
    }

    // Two tabs (or an attacker racing the owner) send the same link at once: both get through BCrypt,
    // then queue on the user's row lock. Exactly one may win.
    @Test
    void twoConcurrentResetsWithTheSameLinkExactlyOneWins() throws Exception {
        TestUser user = register("oldPass123");
        String token = requestLink(user);
        CompletableFuture<MockHttpServletResponse> a;
        CompletableFuture<MockHttpServletResponse> b;
        try (HeldLock lock = HeldLock.on(dataSource, "SELECT id FROM users WHERE id = " + user.id() + " FOR UPDATE")) {
            a = async(() -> reset(token, "firstNew1"));
            b = async(() -> reset(token, "secondNew2"));
            lock.awaitBlocked(2);
        }
        MockHttpServletResponse ra = a.get(20, TimeUnit.SECONDS);
        MockHttpServletResponse rb = b.get(20, TimeUnit.SECONDS);

        assertThat(List.of(ra.getStatus(), rb.getStatus()))
                .as(
                        "exactly one 204 and one 400 (bodies: %s / %s); see PasswordResetService.resetPassword (row locks)",
                        ra.getContentAsString(), rb.getContentAsString())
                .containsExactlyInAnyOrder(204, 400);
        String winner = ra.getStatus() == 204 ? "firstNew1" : "secondNew2";
        String loser = ra.getStatus() == 204 ? "secondNew2" : "firstNew1";
        assertThat(loginStatus(user, winner))
                .as("the winner's password logs in")
                .isEqualTo(200);
        assertThat(loginStatus(user, loser))
                .as("the loser's password was never stored")
                .isEqualTo(401);
        assertThat(versionOf(user)).as("one reset, so version 1").isEqualTo(1);
    }

    // The mail goes out only after the commit. The audit insert is the last statement of requestReset,
    // after the event is published; a lock on audit_logs holds the transaction open right there.
    @Test
    void mailIsSentOnlyAfterTheCommit() throws Exception {
        TestUser user = register("oldPass123");
        CompletableFuture<MockHttpServletResponse> request;
        try (HeldLock lock = HeldLock.on(dataSource, "LOCK TABLE audit_logs IN SHARE MODE")) {
            request = async(() -> forgot(user.email()));
            lock.awaitBlocked(1);
            assertThat(linksSentTo(user.email()))
                    .as("event published but not committed yet: no mail; see PasswordResetLinkSender (AFTER_COMMIT)")
                    .isEmpty();
        }
        assertThat(request.get(20, TimeUnit.SECONDS).getStatus())
                .as("the request finishes once the lock is gone; see PasswordResetController.forgotPassword")
                .isEqualTo(204);
        assertThat(linksSentTo(user.email()))
                .as("after the commit the mail is sent")
                .hasSize(1);
    }

    // And if the transaction rolls back after the event was published, no mail at all: a link whose
    // token was never saved would be a dead link.
    @Test
    void rolledBackRequestSendsNoMail() throws Exception {
        TestUser user = register("oldPass123");
        CompletableFuture<MockHttpServletResponse> request;
        try (HeldLock lock = HeldLock.on(dataSource, "LOCK TABLE audit_logs IN SHARE MODE")) {
            request = async(() -> forgot(user.email()));
            lock.awaitBlocked(1);
            lock.cancelBlocked(); // the audit INSERT fails, so the whole transaction rolls back
        }
        MockHttpServletResponse response = request.get(20, TimeUnit.SECONDS);

        assertThat(response.getStatus())
                .as("setup: the request failed (body: %s)", response.getContentAsString())
                .isEqualTo(500);
        assertThat(linksSentTo(user.email()))
                .as("a rolled-back request must not send a mail; see PasswordResetLinkSender (AFTER_COMMIT)")
                .isEmpty();
        assertThat(linkRows(user))
                .as("and its link row is gone with the rollback")
                .isZero();
    }

    // Two concurrent forgot-password requests for the same email queue on findByEmailForUpdate:
    // the second sees the row created by the first inside the 60-second cooldown and sends no mail.
    @Test
    void twoConcurrentForgotRequestsForSameEmailSendOnlyOneMail() throws Exception {
        TestUser user = register("oldPass123");
        CompletableFuture<MockHttpServletResponse> a;
        CompletableFuture<MockHttpServletResponse> b;
        try (HeldLock lock = HeldLock.on(dataSource, "SELECT id FROM users WHERE id = " + user.id() + " FOR UPDATE")) {
            a = async(() -> forgot(user.email()));
            b = async(() -> forgot(user.email()));
            lock.awaitBlocked(2);
        }
        MockHttpServletResponse ra = a.get(20, TimeUnit.SECONDS);
        MockHttpServletResponse rb = b.get(20, TimeUnit.SECONDS);

        assertThat(List.of(ra.getStatus(), rb.getStatus()))
                .as("both concurrent forgot-password calls must return 204; see PasswordResetController.forgotPassword")
                .containsExactly(204, 204);
        assertThat(linksSentTo(user.email()))
                .as(
                        "row lock + 60 s cooldown must prevent 2 concurrent mails for the same email; see PasswordResetService.requestReset")
                .hasSize(1);
        assertThat(linkRows(user))
                .as(
                        "only one token row may be inserted for two simultaneous requests; see PasswordResetService.tooManyLinks")
                .isEqualTo(1);
    }

    // Per-account hourly DB cap: 5th link within an hour is allowed (past the 60 s cooldown), 6th is silent.
    @Test
    void sixthForgotRequestWithinAnHourSendsNoMail() throws Exception {
        TestUser user = register("oldPass123");
        LocalDateTime now = LocalDateTime.now(clock);
        for (int i = 0; i < 4; i++) {
            LocalDateTime createdAt = now.minusMinutes(50 - i * 10L);
            jdbcTemplate.update(
                    "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used_at, created_at)"
                            + " VALUES (?, ?, ?, ?, ?)",
                    user.id(),
                    sha256Hex("hourly-seed-" + user.id() + "-" + i),
                    createdAt.plusMinutes(30),
                    createdAt.plusMinutes(1),
                    createdAt);
        }

        // 5th within the hour (none in the last 60 s): must succeed and send 1 mail.
        assertThat(forgot(user.email()).getStatus())
                .as("5th forgot-password within the hour must answer 204; see PasswordResetService.tooManyLinks")
                .isEqualTo(204);
        assertThat(linksSentTo(user.email()))
                .as("5th link within the hour must still be e-mailed; see PasswordResetService.MAX_PER_HOUR")
                .hasSize(1);
        assertThat(linkRows(user)).as("5th link row saved").isEqualTo(5);

        // Move the 5th link past the 60 s cooldown while keeping all 5 inside the last hour.
        jdbcTemplate.update(
                "UPDATE password_reset_tokens SET created_at = ? WHERE user_id = ? AND used_at IS NULL",
                now.minusMinutes(5),
                user.id());

        // 6th within the hour: same 204, no mail, no new row.
        assertThat(forgot(user.email()).getStatus())
                .as("6th forgot-password within the hour must still answer 204; see PasswordResetService.requestReset")
                .isEqualTo(204);
        assertThat(linksSentTo(user.email()))
                .as("6th link within the hour must send no mail; see PasswordResetService.tooManyLinks")
                .hasSize(1);
        assertThat(linkRows(user))
                .as("6th link within the hour must insert no token row; see PasswordResetService.tooManyLinks")
                .isEqualTo(5);
    }

    @Test
    void disablingAndReEnablingKeepsPreDisableJwtAndResetLinkInvalid() throws Exception {
        TestUser admin = register("adminPass123");
        jdbcTemplate.update("UPDATE users SET role = 'ADMIN' WHERE id = ?", admin.id());
        String adminJwt = login(admin, "adminPass123");

        TestUser user = register("oldPass123");
        String preDisableJwt = login(user, "oldPass123");
        String preDisableToken = requestLink(user);
        int versionBeforeDisable = versionOf(user);

        MockHttpServletResponse disabled = mockMvc.perform(post("/api/v1/admin/users/{id}/disable", user.id())
                        .header("Authorization", "Bearer " + adminJwt))
                .andReturn()
                .getResponse();
        assertThat(disabled.getStatus())
                .as("setup: admin disable must return 200 (body: %s)", disabled.getContentAsString())
                .isEqualTo(200);
        assertThat(versionOf(user))
                .as("disabling must bump token_version so pre-disable JWTs never revive; see User.disable")
                .isEqualTo(versionBeforeDisable + 1);

        MockHttpServletResponse enabled = mockMvc.perform(post("/api/v1/admin/users/{id}/enable", user.id())
                        .header("Authorization", "Bearer " + adminJwt))
                .andReturn()
                .getResponse();
        assertThat(enabled.getStatus())
                .as("setup: admin enable must return 200 (body: %s)", enabled.getContentAsString())
                .isEqualTo(200);

        assertThat(meStatus(preDisableJwt))
                .as("pre-disable JWT must stay 401 even after the account is re-enabled; see User.disable")
                .isEqualTo(401);

        MockHttpServletResponse replayReset = reset(preDisableToken, "hijackedPass123");
        assertThat(replayReset.getStatus())
                .as(
                        "pre-disable reset link must stay 400 after re-enable (body: %s); see UserDisabledResetTokenListener",
                        replayReset.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(replayReset))
                .as("revoked reset link must return INVALID_RESET_TOKEN; see UserDisabledResetTokenListener")
                .isEqualTo("INVALID_RESET_TOKEN");

        assertThat(loginStatus(user, "oldPass123"))
                .as("re-enabled user can still log in fresh with their real password")
                .isEqualTo(200);
    }

    // ---- helpers --------------------------------------------------------------------------------

    private record TestUser(long id, String email) {}

    private TestUser register(String password) throws Exception {
        String email = "reset-" + UUID.randomUUID() + "@campus.test";
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new RegisterRequest(email, password, "Reset Test"))))
                .andReturn()
                .getResponse();
        assertThat(response.getStatus())
                .as("setup register failed (body: %s)", response.getContentAsString())
                .isEqualTo(201);
        long id = ((Number) JsonPath.read(response.getContentAsString(), "$.id")).longValue();
        createdUserIds.add(id);
        return new TestUser(id, email);
    }

    private MockHttpServletResponse forgot(String email) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new ForgotPasswordRequest(email))))
                .andReturn()
                .getResponse();
    }

    // Asks for a link and returns the token from the "mail".
    private String requestLink(TestUser user) throws Exception {
        assertThat(forgot(user.email()).getStatus()).as("setup forgot-password").isEqualTo(204);
        List<String> links = linksSentTo(user.email());
        assertThat(links).as("setup: one mail for %s", user.email()).hasSize(1);
        return tokenOf(links.getFirst());
    }

    private MockHttpServletResponse reset(String token, String newPassword) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new ResetPasswordRequest(token, newPassword))))
                .andReturn()
                .getResponse();
    }

    private int loginStatus(TestUser user, String password) throws Exception {
        return loginResponse(user, password).getStatus();
    }

    private MockHttpServletResponse loginResponse(TestUser user, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new LoginRequest(user.email(), password))))
                .andReturn()
                .getResponse();
    }

    private String login(TestUser user, String password) throws Exception {
        return JsonPath.read(loginResponse(user, password).getContentAsString(), "$.accessToken");
    }

    private int meStatus(String jwt) throws Exception {
        return mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + jwt))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    // The links the dev mailer "sent" to this address, oldest first. AppenderBase.doAppend is
    // synchronized on the appender, so reading under the same lock sees a complete list.
    private List<String> linksSentTo(String email) {
        synchronized (mails) {
            return mails.list.stream()
                    .filter(event -> email.equals(event.getArgumentArray()[0]))
                    .map(event -> (String) event.getArgumentArray()[1])
                    .toList();
        }
    }

    private static String tokenOf(String link) {
        assertThat(link)
                .as("the link is <app.public-url>/reset-password?token=...; see PasswordResetLinkSender.send")
                .startsWith("http://localhost:5173/reset-password?token=");
        return link.substring(link.indexOf("token=") + "token=".length());
    }

    private int linkRows(TestUser user) {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM password_reset_tokens WHERE user_id = ?", Integer.class, user.id());
    }

    private int versionOf(TestUser user) {
        return jdbcTemplate.queryForObject("SELECT token_version FROM users WHERE id = ?", Integer.class, user.id());
    }

    private String codeOf(MockHttpServletResponse response) throws Exception {
        return jsonMapper.readTree(response.getContentAsString()).path("code").asString();
    }

    private static String sha256Hex(String value) throws Exception {
        return HexFormat.of()
                .formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    }

    private interface Call {
        MockHttpServletResponse run() throws Exception;
    }

    private static CompletableFuture<MockHttpServletResponse> async(Call call) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return call.run();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
    }

    /** Runs one locking statement on its own connection and holds the lock until close(), which commits. */
    private static final class HeldLock implements AutoCloseable {

        private final Connection connection;

        private HeldLock(Connection connection) {
            this.connection = connection;
        }

        static HeldLock on(DataSource dataSource, String lockStatement) throws Exception {
            Connection connection = dataSource.getConnection();
            connection.setAutoCommit(false);
            try (PreparedStatement lock = connection.prepareStatement(lockStatement)) {
                lock.execute();
            }
            return new HeldLock(connection);
        }

        // Waits until PostgreSQL shows this many sessions blocked behind a lock (pg_blocking_pids).
        void awaitBlocked(int sessions) throws Exception {
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            int blocked = 0;
            while (System.nanoTime() < deadline) {
                try (PreparedStatement count = connection.prepareStatement(
                                "SELECT COUNT(*) FROM pg_stat_activity WHERE datname = current_database()"
                                        + " AND cardinality(pg_blocking_pids(pid)) > 0");
                        ResultSet rows = count.executeQuery()) {
                    rows.next();
                    blocked = rows.getInt(1);
                }
                if (blocked >= sessions) {
                    return;
                }
                TimeUnit.MILLISECONDS.sleep(10);
            }
            throw new AssertionError("setup: expected " + sessions + " blocked session(s), saw " + blocked);
        }

        // Cancels the statement of every session waiting on this lock (same database user, so allowed).
        void cancelBlocked() throws Exception {
            try (PreparedStatement cancel = connection.prepareStatement(
                            "SELECT pg_cancel_backend(pid) FROM pg_stat_activity WHERE datname = current_database()"
                                    + " AND pg_backend_pid() = ANY(pg_blocking_pids(pid))");
                    ResultSet rows = cancel.executeQuery()) {
                while (rows.next()) {
                    // one row per cancelled session
                }
            }
        }

        @Override
        public void close() throws Exception {
            connection.commit();
            connection.close();
        }
    }
}
