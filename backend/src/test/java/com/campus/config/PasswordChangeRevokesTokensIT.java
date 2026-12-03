package com.campus.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.campus.user.web.ChangePasswordRequest;
import com.campus.user.web.LoginRequest;
import com.campus.user.web.RegisterRequest;
import com.jayway.jsonpath.JsonPath;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

/**
 * A password change ends every token issued before it: it raises {@code users.token_version}, and
 * SecurityConfig.activeUserFromToken accepts a token only while its "ver" claim equals the column
 * (UserService.findActiveRoleForTokenVersion). Whole app, real BCrypt, real signed tokens, campus_test.
 *
 * <p>Not @Transactional: every request really commits, so the races below are real races. To make
 * them deterministic, a separate JDBC connection locks the user's row (FOR UPDATE) and the test waits
 * until PostgreSQL shows the competing requests blocked behind it before letting go. Each test creates
 * its own users (random e-mails) and {@link #cleanUp} deletes them and their audit rows.
 */
@SpringBootTest
@AutoConfigureMockMvc
class PasswordChangeRevokesTokensIT {

    private static final String ME = "/api/v1/users/me";

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JwtEncoder jwtEncoder;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Autowired
    DataSource dataSource;

    @Autowired
    JsonMapper jsonMapper;

    @Autowired
    PasswordEncoder passwordEncoder;

    // The app's shared Clock, so token times are relative to it, not a calendar day.
    @Autowired
    Clock clock;

    private final List<Long> createdUserIds = new ArrayList<>();

    @AfterEach
    void cleanUp() {
        for (Long id : createdUserIds) {
            jdbcTemplate.update(
                    "DELETE FROM audit_logs WHERE actor_id = ? OR (entity_type = 'USER' AND entity_id = ?)", id, id);
        }
        for (Long id : createdUserIds) {
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", id);
        }
    }

    // P1 of the security review: with the old timestamp design a token minted in the same second as the
    // change survived. A version counter has no time window at all.
    @Test
    void loginTokenThatSentTheChangeDiesAtOnce() throws Exception {
        TestUser user = register("oldPass123");
        String oldToken = login(user, "oldPass123");

        String fresh = changePassword(oldToken, "oldPass123", "newPass456");

        MockHttpServletResponse afterChange = me(oldToken);
        assertThat(afterChange.getStatus())
                .as(
                        "the token used to change the password (ver 0) must get 401 right after the change (body: %s); see UserService.findActiveRoleForTokenVersion",
                        afterChange.getContentAsString())
                .isEqualTo(401);
        assertThat(codeOf(afterChange))
                .as("same ProblemDetail code as any other bad token; see SecurityErrorHandler.commence")
                .isEqualTo("UNAUTHORIZED");
        MockHttpServletResponse withFresh = me(fresh);
        assertThat(withFresh.getStatus())
                .as(
                        "the token returned by PUT /users/me/password must work at once (body: %s); see AuthService.loginResponse",
                        withFresh.getContentAsString())
                .isEqualTo(200);
        assertThat(((Number) JsonPath.read(withFresh.getContentAsString(), "$.id")).longValue())
                .as("the fresh token belongs to the same user; see AuthService.loginResponse")
                .isEqualTo(user.id());
    }

    // Time plays no part: an old-version token with an "iat" AFTER the change is still refused.
    @Test
    void oldVersionIsRefusedWhateverItsIssueTime() throws Exception {
        TestUser user = register("oldPass123");
        changePassword(login(user, "oldPass123"), "oldPass123", "newPass456");

        String oldVersionLater = signedToken(user.id(), 0, Duration.ofMinutes(1));

        assertThat(me(oldVersionLater).getStatus())
                .as(
                        "a token with ver 0 must get 401 after the first change even if issued a minute later; see SecurityConfig.activeUserFromToken")
                .isEqualTo(401);
        assertThat(versionOf(user))
                .as("one change raises users.token_version from 0 to 1; see User.changePassword")
                .isEqualTo(1);
    }

    // Tokens issued before this feature have no "ver". They count as version 0, so the deploy logs
    // nobody out, and they die at the user's first password change like any other old token.
    @Test
    void tokenWithoutVersionWorksUntilTheFirstChange() throws Exception {
        TestUser user = register("oldPass123");
        String legacy = signedToken(user.id(), null, Duration.ZERO);
        assertThat(me(legacy).getStatus())
                .as(
                        "a token without \"ver\" counts as 0 and must work before any change; see SecurityConfig.tokenVersion")
                .isEqualTo(200);

        changePassword(login(user, "oldPass123"), "oldPass123", "newPass456");

        assertThat(me(legacy).getStatus())
                .as(
                        "after the first change (version 1) a token without \"ver\" must get 401; see SecurityConfig.tokenVersion")
                .isEqualTo(401);
    }

    // L1 of the second review: (int) 2^32 is 0, so a cut-down long would have matched version 0.
    @Test
    void versionThatIsNotAnIntIsRefused() throws Exception {
        TestUser user = register("oldPass123");

        assertThat(me(signedToken(user.id(), 4_294_967_296L, Duration.ZERO)).getStatus())
                .as("\"ver\": 2^32 must not be read as 0, it must get 401; see SecurityConfig.tokenVersion")
                .isEqualTo(401);
        assertThat(me(signedToken(user.id(), "0", Duration.ZERO)).getStatus())
                .as("\"ver\" as a string must get 401, not 500; see SecurityConfig.tokenVersion")
                .isEqualTo(401);
        assertThat(me(signedToken(user.id(), 0L, Duration.ZERO)).getStatus())
                .as("setup: the same token with \"ver\": 0 works; see SecurityConfig.tokenVersion")
                .isEqualTo(200);
    }

    @Test
    void loginWithTheNewPasswordGivesAWorkingToken() throws Exception {
        TestUser user = register("oldPass123");
        changePassword(login(user, "oldPass123"), "oldPass123", "newPass456");

        String token = login(user, "newPass456");

        assertThat(me(token).getStatus())
                .as("a login after the change signs the new version and must work; see AuthService.login")
                .isEqualTo(200);
    }

    @Test
    void otherUsersTokensAreNotAffected() throws Exception {
        TestUser victim = register("oldPass123");
        TestUser classmate = register("classPass123");
        String classmateToken = login(classmate, "classPass123");

        changePassword(login(victim, "oldPass123"), "oldPass123", "newPass456");

        assertThat(me(classmateToken).getStatus())
                .as(
                        "one user's password change must not end another user's tokens; see UserRepository.findActiveAccountById")
                .isEqualTo(200);
    }

    // P2: a login with the OLD password reads the row while the change is still running. Its token
    // carries the old version (read in the same row read as the hash), so it dies when the change commits.
    @Test
    void loginRacingTheChangeGetsATokenThatDiesWithTheCommit() throws Exception {
        TestUser user = register("oldPass123");
        String victimToken = login(user, "oldPass123");
        CompletableFuture<MockHttpServletResponse> change;
        String racingToken;
        try (RowLock lock = lockRow(user)) {
            change = async(() -> changePasswordResponse(victimToken, "oldPass123", "newPass456"));
            lock.awaitBlocked(1);
            // The change waits for the row lock; a plain read (login) is not blocked and sees the old row.
            racingToken = login(user, "oldPass123");
        }

        assertThat(change.get(20, TimeUnit.SECONDS).getStatus())
                .as("setup: the change must succeed once the row lock is released; see UserService.changePassword")
                .isEqualTo(200);
        assertThat(loginResponse(user, "oldPass123").getStatus())
                .as("the old password must no longer log in; see AuthService.login")
                .isEqualTo(401);
        assertThat(me(racingToken).getStatus())
                .as(
                        "a token from a login that matched the OLD password before the change committed must get 401; see AuthService.login (hash and version from one row read)")
                .isEqualTo(401);
    }

    // P3: two sessions that both know the current password change it at the same moment. Only one may
    // win; the other waits for the row lock, then finds the hash it checked replaced, and gets 400.
    @Test
    void twoConcurrentChangesExactlyOneWins() throws Exception {
        TestUser user = register("oldPass123");
        String first = login(user, "oldPass123");
        String second = login(user, "oldPass123");
        CompletableFuture<MockHttpServletResponse> a;
        CompletableFuture<MockHttpServletResponse> b;
        try (RowLock lock = lockRow(user)) {
            a = async(() -> changePasswordResponse(first, "oldPass123", "firstNew1"));
            b = async(() -> changePasswordResponse(second, "oldPass123", "secondNew2"));
            lock.awaitBlocked(2);
        }
        MockHttpServletResponse ra = a.get(20, TimeUnit.SECONDS);
        MockHttpServletResponse rb = b.get(20, TimeUnit.SECONDS);

        assertThat(List.of(ra.getStatus(), rb.getStatus()))
                .as(
                        "exactly one of two concurrent changes may answer 200, the other 400 (bodies: %s / %s); see UserService.changePassword (findByIdForUpdate)",
                        ra.getContentAsString(), rb.getContentAsString())
                .containsExactlyInAnyOrder(200, 400);
        MockHttpServletResponse loser = ra.getStatus() == 400 ? ra : rb;
        assertThat(codeOf(loser))
                .as("the losing change must fail the current-password check; see UserService.changePassword")
                .isEqualTo("INVALID_CURRENT_PASSWORD");
        String winnerPassword = ra.getStatus() == 200 ? "firstNew1" : "secondNew2";
        String loserPassword = ra.getStatus() == 200 ? "secondNew2" : "firstNew1";
        assertThat(loginResponse(user, winnerPassword).getStatus())
                .as("the winner's new password must log in; see UserService.changePassword")
                .isEqualTo(200);
        assertThat(loginResponse(user, loserPassword).getStatus())
                .as("the loser's password must not have been stored; see UserService.changePassword")
                .isEqualTo(401);
        assertThat(versionOf(user))
                .as("only one change happened, so the version is 1; see User.changePassword")
                .isEqualTo(1);
    }

    // P5: an admin disables a (stolen) account while the thief's password change is running. Both queue
    // behind the row lock. Whichever goes first, the disable must stick and no usable token may come out.
    // Before the fix, changePassword wrote back the stale enabled = true it had read before the disable.
    @Test
    void adminDisableDuringAChangeSticks() throws Exception {
        TestUser user = register("oldPass123");
        String thief = login(user, "oldPass123");
        String admin = login(admin(), "adminPass1");
        CompletableFuture<MockHttpServletResponse> change;
        CompletableFuture<MockHttpServletResponse> disable;
        try (RowLock lock = lockRow(user)) {
            change = async(() -> changePasswordResponse(thief, "oldPass123", "thiefNew1"));
            lock.awaitBlocked(1);
            disable = async(() -> mockMvc.perform(post("/api/v1/admin/users/" + user.id() + "/disable")
                            .header("Authorization", "Bearer " + admin))
                    .andReturn()
                    .getResponse());
            lock.awaitBlocked(2);
        }
        MockHttpServletResponse changed = change.get(20, TimeUnit.SECONDS);
        MockHttpServletResponse disabled = disable.get(20, TimeUnit.SECONDS);

        assertThat(disabled.getStatus())
                .as("setup: the admin disable must succeed (body: %s)", disabled.getContentAsString())
                .isEqualTo(200);
        assertThat(jdbcTemplate.queryForObject("SELECT enabled FROM users WHERE id = ?", Boolean.class, user.id()))
                .as(
                        "the disable must stick even though a password change (status %d) ran at the same time; see UserService.changePassword (findByIdForUpdate)",
                        changed.getStatus())
                .isFalse();
        if (changed.getStatus() == 200) {
            String fresh = JsonPath.read(changed.getContentAsString(), "$.accessToken");
            assertThat(me(fresh).getStatus())
                    .as(
                            "the token from a change that finished before the disable must die with the disable; see SecurityConfig.activeUserFromToken")
                    .isEqualTo(401);
        } else {
            assertThat(changed.getStatus())
                    .as(
                            "a change that waited for the disable must be refused with 401 (body: %s); see UserService.changePassword",
                            changed.getContentAsString())
                    .isEqualTo(401);
        }
    }

    // P5, the other order made deterministic: the disable commits while the change waits for the row.
    // The re-check after the lock must refuse, and nothing may be written.
    @Test
    void changeThatWaitedForADisableIsRefused() throws Exception {
        TestUser user = register("oldPass123");
        String token = login(user, "oldPass123");
        CompletableFuture<MockHttpServletResponse> change;
        try (RowLock lock = lockRow(user)) {
            change = async(() -> changePasswordResponse(token, "oldPass123", "newPass456"));
            lock.awaitBlocked(1);
            // Same row change as Stefania's AdminUserService.disable, inside the lock holder's transaction.
            lock.disable(user.id());
        }
        MockHttpServletResponse changed = change.get(20, TimeUnit.SECONDS);

        assertThat(changed.getStatus())
                .as(
                        "a change that finds the account disabled after the lock must answer 401 (body: %s); see UserService.changePassword",
                        changed.getContentAsString())
                .isEqualTo(401);
        assertThat(jdbcTemplate.queryForObject("SELECT enabled FROM users WHERE id = ?", Boolean.class, user.id()))
                .as("the refused change must not re-enable the account; see UserService.changePassword")
                .isFalse();
        assertThat(versionOf(user))
                .as("the refused change must not raise the token version; see UserService.changePassword")
                .isZero();
    }

    // #416 x #422: the e-mail settings PATCH used a plain findById, and Hibernate's UPDATE writes every
    // column, so a password change that committed while the PATCH ran was written back over: old hash,
    // old token version, so the stolen token worked again. Made deterministic: the PATCH waits on the
    // row while the lock holder changes the password the way UserService.changePassword does.
    // Without the lock the PATCH does not wait at its read but at its UPDATE, and this test fails.
    @Test
    void passwordChangeDuringASettingsSaveIsNotReverted() throws Exception {
        TestUser user = register("oldPass123");
        String oldToken = login(user, "oldPass123");
        CompletableFuture<MockHttpServletResponse> settings;
        try (RowLock lock = lockRow(user)) {
            settings = async(() -> mockMvc.perform(patch(ME + "/settings")
                            .header("Authorization", "Bearer " + oldToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"emailNotifications\": false}"))
                    .andReturn()
                    .getResponse());
            lock.awaitBlocked(1);
            lock.changePassword(user.id(), passwordEncoder.encode("newPass456"));
        }
        MockHttpServletResponse saved = settings.get(20, TimeUnit.SECONDS);

        assertThat(saved.getStatus())
                .as("setup: the settings PATCH must succeed (body: %s)", saved.getContentAsString())
                .isEqualTo(200);
        assertThat(versionOf(user))
                .as(
                        "a settings save must not write back the token version from before a password change; see UserService.updateMySettings (findByIdForUpdate)")
                .isEqualTo(1);
        assertThat(me(oldToken).getStatus())
                .as(
                        "the token from before the change must stay dead after the settings save; see UserService.updateMySettings")
                .isEqualTo(401);
        assertThat(loginResponse(user, "oldPass123").getStatus())
                .as("the old password must not come back with the settings save; see UserService.updateMySettings")
                .isEqualTo(401);
        assertThat(loginResponse(user, "newPass456").getStatus())
                .as("the new password must still log in; see UserService.updateMySettings")
                .isEqualTo(200);
        assertThat(jdbcTemplate.queryForObject(
                        "SELECT email_notifications FROM users WHERE id = ?", Boolean.class, user.id()))
                .as("the settings change itself must be saved; see UserService.updateMySettings")
                .isFalse();
    }

    // PATCH /users/me racing PUT /users/me/password: both take findByIdForUpdate, so whichever runs
    // second reads the first one's commit and preserves both the new name and the new hash/token_version.
    @Test
    void profileRenameRacingPasswordChangePreservesBothChanges() throws Exception {
        TestUser user = register("oldPass123");
        String oldToken = login(user, "oldPass123");
        CompletableFuture<MockHttpServletResponse> rename;
        CompletableFuture<MockHttpServletResponse> change;
        try (RowLock lock = lockRow(user)) {
            rename = async(() -> mockMvc.perform(patch(ME)
                            .header("Authorization", "Bearer " + oldToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"fullName\": \"Renamed Student\"}"))
                    .andReturn()
                    .getResponse());
            change = async(() -> changePasswordResponse(oldToken, "oldPass123", "newPass456"));
            lock.awaitBlocked(2);
        }
        MockHttpServletResponse renamed = rename.get(20, TimeUnit.SECONDS);
        MockHttpServletResponse changed = change.get(20, TimeUnit.SECONDS);

        assertThat(renamed.getStatus())
                .as(
                        "PATCH /users/me must succeed (body: %s); see UserService.updateMyProfile",
                        renamed.getContentAsString())
                .isEqualTo(200);
        assertThat(changed.getStatus())
                .as(
                        "PUT /users/me/password must succeed (body: %s); see UserService.changePassword",
                        changed.getContentAsString())
                .isEqualTo(200);
        assertThat(jdbcTemplate.queryForObject("SELECT full_name FROM users WHERE id = ?", String.class, user.id()))
                .as(
                        "the profile rename must survive a concurrent password change; see UserService.updateMyProfile (findByIdForUpdate)")
                .isEqualTo("Renamed Student");
        assertThat(versionOf(user))
                .as(
                        "the raised token_version must survive a concurrent profile rename; see UserService.updateMyProfile (findByIdForUpdate)")
                .isEqualTo(1);
        assertThat(me(oldToken).getStatus())
                .as("the old token must stay revoked after both commit; see SecurityConfig.activeUserFromToken")
                .isEqualTo(401);
        assertThat(loginResponse(user, "oldPass123").getStatus())
                .as("the old password must no longer work; see UserService.changePassword")
                .isEqualTo(401);
        assertThat(loginResponse(user, "newPass456").getStatus())
                .as("the new password must work after both commit; see UserService.changePassword")
                .isEqualTo(200);
    }

    // ---- helpers --------------------------------------------------------------------------------

    private record TestUser(long id, String email) {}

    private TestUser register(String password) throws Exception {
        String email = "revoke-" + UUID.randomUUID() + "@campus.test";
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new RegisterRequest(email, password, "Revoke Test"))))
                .andReturn()
                .getResponse();
        assertThat(response.getStatus())
                .as("setup register failed (body: %s)", response.getContentAsString())
                .isEqualTo(201);
        long id = ((Number) JsonPath.read(response.getContentAsString(), "$.id")).longValue();
        createdUserIds.add(id);
        return new TestUser(id, email);
    }

    // An enabled admin of this test only (register always makes students).
    private TestUser admin() {
        String email = "revoke-admin-" + UUID.randomUUID() + "@campus.test";
        jdbcTemplate.update(
                "INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)"
                        + " VALUES (?, ?, 'Revoke Admin', 'ADMIN', true, now())",
                email,
                passwordEncoder.encode("adminPass1"));
        long id = jdbcTemplate.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
        createdUserIds.add(id);
        return new TestUser(id, email);
    }

    private MockHttpServletResponse loginResponse(TestUser user, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new LoginRequest(user.email(), password))))
                .andReturn()
                .getResponse();
    }

    private String login(TestUser user, String password) throws Exception {
        MockHttpServletResponse response = loginResponse(user, password);
        assertThat(response.getStatus())
                .as("setup login failed (body: %s)", response.getContentAsString())
                .isEqualTo(200);
        return JsonPath.read(response.getContentAsString(), "$.accessToken");
    }

    private MockHttpServletResponse changePasswordResponse(String token, String currentPassword, String newPassword)
            throws Exception {
        return mockMvc.perform(put("/api/v1/users/me/password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                jsonMapper.writeValueAsString(new ChangePasswordRequest(currentPassword, newPassword))))
                .andReturn()
                .getResponse();
    }

    // Changes the password and returns the fresh token from the answer.
    private String changePassword(String token, String currentPassword, String newPassword) throws Exception {
        MockHttpServletResponse response = changePasswordResponse(token, currentPassword, newPassword);
        assertThat(response.getStatus())
                .as(
                        "PUT /users/me/password must answer 200 with a fresh token (body: %s); see UserController.changePassword",
                        response.getContentAsString())
                .isEqualTo(200);
        return JsonPath.read(response.getContentAsString(), "$.accessToken");
    }

    // A correctly signed token for this user with the given "ver" (null = no claim at all), issued
    // "issuedIn" from now.
    private String signedToken(long userId, Object version, Duration issuedIn) {
        JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
                .subject(String.valueOf(userId))
                .claim("roles", List.of("STUDENT"))
                .issuedAt(clock.instant().plus(issuedIn))
                .expiresAt(clock.instant().plus(Duration.ofHours(1)));
        if (version != null) {
            claims.claim("ver", version);
        }
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return jwtEncoder
                .encode(JwtEncoderParameters.from(header, claims.build()))
                .getTokenValue();
    }

    private MockHttpServletResponse me(String token) throws Exception {
        return mockMvc.perform(get(ME).header("Authorization", "Bearer " + token))
                .andReturn()
                .getResponse();
    }

    private int versionOf(TestUser user) {
        return jdbcTemplate.queryForObject("SELECT token_version FROM users WHERE id = ?", Integer.class, user.id());
    }

    private String codeOf(MockHttpServletResponse response) throws Exception {
        return jsonMapper.readTree(response.getContentAsString()).path("code").asString();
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

    private RowLock lockRow(TestUser user) throws Exception {
        return new RowLock(dataSource.getConnection(), user.id());
    }

    /** Holds the user's row with SELECT ... FOR UPDATE on its own connection until close(), which commits. */
    private static final class RowLock implements AutoCloseable {

        private final Connection connection;

        RowLock(Connection connection, long userId) throws Exception {
            this.connection = connection;
            connection.setAutoCommit(false);
            try (PreparedStatement lock = connection.prepareStatement("SELECT id FROM users WHERE id = ? FOR UPDATE")) {
                lock.setLong(1, userId);
                lock.executeQuery().close();
            }
        }

        void disable(long userId) throws Exception {
            try (PreparedStatement update =
                    connection.prepareStatement("UPDATE users SET enabled = false WHERE id = ?")) {
                update.setLong(1, userId);
                update.executeUpdate();
            }
        }

        // The two columns User.changePassword writes, inside the lock holder's transaction.
        void changePassword(long userId, String passwordHash) throws Exception {
            try (PreparedStatement update = connection.prepareStatement(
                    "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?")) {
                update.setString(1, passwordHash);
                update.setLong(2, userId);
                update.executeUpdate();
            }
        }

        // Waits until PostgreSQL shows this many sessions of the test database blocked on a lock
        // (pg_blocking_pids), so the competing requests really are queued before the lock is released.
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

        @Override
        public void close() throws Exception {
            connection.commit();
            connection.close();
        }
    }
}
