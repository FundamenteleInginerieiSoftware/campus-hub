package com.campus.user.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/**
 * The whole app on the campus_test database: register, log in, then use the token. Proves that the
 * token login signs is the one SecurityConfig accepts, and that the role checked on each request
 * (read from the database since #117) lets the user in.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional // MockMvc runs on the test thread, so the new user is rolled back after each test
class AuthFlowIT {

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Test
    void registeredStudentCanLogInAndUseTheToken() throws Exception {
        register("flow@campus.test");
        String token = login("FLOW@campus.test");

        // Unknown path: 404 means the token got past security (without one it's 401).
        mockMvc.perform(get("/api/v1/does-not-exist").header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
        // A self-registered user is always a STUDENT, so admin paths stay closed.
        mockMvc.perform(get("/api/v1/admin/anything").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    @Test
    void meReturnsTheAccountOfTheToken() throws Exception {
        register("me@campus.test");
        String token = login("me@campus.test");

        mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("me@campus.test"))
                .andExpect(jsonPath("$.role").value("STUDENT"))
                .andExpect(jsonPath("$.createdAt").isNotEmpty())
                .andExpect(jsonPath("$.passwordHash").doesNotExist());
        mockMvc.perform(get("/api/v1/users/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    // PATCH /users/me with a real token and database: the new name is stored and the next GET shows it.
    @Test
    void patchingTheProfileRenamesTheTokensUserAndKeepsMemberSince() throws Exception {
        register("rename@campus.test");
        String token = login("rename@campus.test");
        String before = mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + token))
                .andReturn()
                .getResponse()
                .getContentAsString();

        mockMvc.perform(patch("/api/v1/users/me")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\": \"  Ana Popescu \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Ana Popescu"))
                .andExpect(jsonPath("$.createdAt").value(JsonPath.<String>read(before, "$.createdAt")));
        mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + token))
                .andExpect(jsonPath("$.fullName").value("Ana Popescu"));
        long userId = ((Number) JsonPath.read(before, "$.id")).longValue();
        List<String> profileAudits = jdbcTemplate.queryForList(
                "SELECT details FROM audit_logs WHERE actor_id = ? AND action = 'USER_PROFILE_UPDATED'"
                        + " AND entity_type = 'USER' AND entity_id = ?",
                String.class,
                userId,
                userId);
        assertThat(profileAudits)
                .as(
                        "renaming the profile must persist a USER_PROFILE_UPDATED audit row; see UserService.updateMyProfile")
                .containsExactly("fullName: Flow Test -> Ana Popescu");
        mockMvc.perform(patch("/api/v1/users/me")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\": \"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void settingsCanBeReadToggledAndIdempotentRepeatWritesNoSecondAuditRow() throws Exception {
        register("settings@campus.test");
        String token = login("settings@campus.test");
        String meJson = mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        long userId = ((Number) JsonPath.read(meJson, "$.id")).longValue();

        mockMvc.perform(get("/api/v1/users/me/settings").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailNotifications").value(true));

        mockMvc.perform(patch("/api/v1/users/me/settings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailNotifications\": false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailNotifications").value(false));

        mockMvc.perform(get("/api/v1/users/me/settings").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailNotifications").value(false));

        // Repeating the same value must stay 200 and must NOT write a second audit row.
        mockMvc.perform(patch("/api/v1/users/me/settings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailNotifications\": false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailNotifications").value(false));

        List<String> settingsAudits = jdbcTemplate.queryForList(
                "SELECT details FROM audit_logs WHERE actor_id = ? AND action = 'USER_SETTINGS_CHANGED'"
                        + " AND entity_type = 'USER' AND entity_id = ?",
                String.class,
                userId,
                userId);
        assertThat(settingsAudits)
                .as(
                        "toggling settings writes one USER_SETTINGS_CHANGED audit row and repeating the same value writes none; see UserService.updateMySettings")
                .containsExactly("emailNotifications=false");
    }

    // #116: the browser still sends the old token from localStorage when the user logs in again.
    @Test
    void loginWorksWhileAnExpiredTokenIsStillSent() throws Exception {
        register("stale@campus.test");

        mockMvc.perform(post("/api/v1/auth/login")
                        .header("Authorization", "Bearer an-old-expired-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \"stale@campus.test\", \"password\": \"secret123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    // #165: a phone keyboard or a copy-paste often adds a space around the email.
    @Test
    void registerTrimsSpacesAroundTheEmail() throws Exception {
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody(" Spaced@Campus.test ")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email").value("spaced@campus.test"));

        login("spaced@campus.test");
    }

    @Test
    void sameEmailTwiceIs409() throws Exception {
        register("twice@campus.test");

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody("Twice@Campus.test")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
    }

    private void register(String email) throws Exception {
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody(email)))
                .andExpect(status().isCreated());
    }

    // Rule: a password over 72 bytes is a plain wrong password: 401 INVALID_CREDENTIALS, never 500 or 400.
    @Test
    void loginWithPasswordOver72BytesIsA401() throws Exception {
        register("long@campus.test");

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \"long@campus.test\", \"password\": \"" + "a".repeat(73) + "\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    }

    private String login(String email) throws Exception {
        String json = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \"" + email + "\", \"password\": \"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(json, "$.accessToken");
    }

    private static String registerBody(String email) {
        return "{\"email\": \"" + email + "\", \"password\": \"secret123\", \"fullName\": \"Flow Test\"}";
    }
}
