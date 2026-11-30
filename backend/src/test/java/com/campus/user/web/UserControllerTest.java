package com.campus.user.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.campus.common.error.BadRequestException;
import com.campus.common.error.BusinessRuleException;
import com.campus.config.SecurityConfig;
import com.campus.user.api.Role;
import com.campus.user.service.UserService;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

// Same setup as AuthControllerTest: only the web layer, with our real security rules.
// jwt() puts a valid token's user into the request directly, so no UserApi bean is needed
// (SecurityConfig fetches it through an ObjectProvider only for real tokens).
@WebMvcTest(UserController.class)
@Import(SecurityConfig.class)
class UserControllerTest {

    private static final LocalDateTime CREATED = LocalDateTime.of(2026, 11, 2, 9, 0);

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JsonMapper jsonMapper;

    // Which user "me" is (CurrentUser + the database) is tested in UserServiceTest.
    @MockitoBean
    UserService userService;

    @Test
    void meReturnsTheAccountOfTheTokensUser() throws Exception {
        UserResponse account = new UserResponse(1L, "student1@campus.test", "Student One", Role.STUDENT, CREATED);
        when(userService.me()).thenReturn(account);

        MockHttpServletResponse response =
                mockMvc.perform(get("/api/v1/users/me").with(jwt())).andReturn().getResponse();

        assertThat(response.getStatus())
                .as("GET /users/me with a token answers 200; see UserController.me")
                .isEqualTo(200);
        assertThat(jsonMapper.readValue(response.getContentAsString(), UserResponse.class))
                .as("GET /users/me returns what UserService.me() found; see UserController.me")
                .isEqualTo(account);
    }

    @Test
    void meWithoutATokenIs401() throws Exception {
        MockHttpServletResponse response =
                mockMvc.perform(get("/api/v1/users/me")).andReturn().getResponse();

        assertThat(response.getStatus())
                .as("GET /users/me without a token answers 401; see SecurityConfig.apiChain (/api/v1/**)")
                .isEqualTo(401);
        assertThat(jsonMapper
                        .readTree(response.getContentAsString())
                        .path("code")
                        .asString())
                .as("the 401 is our ProblemDetail JSON with a code; see SecurityErrorHandler")
                .isEqualTo("UNAUTHORIZED");
        verifyNoInteractions(userService);
    }

    @Test
    void meShowsMemberSinceAsCreatedAt() throws Exception {
        when(userService.me())
                .thenReturn(new UserResponse(1L, "student1@campus.test", "Student One", Role.STUDENT, CREATED));

        MockHttpServletResponse response =
                mockMvc.perform(get("/api/v1/users/me").with(jwt())).andReturn().getResponse();

        assertThat(jsonMapper
                        .readTree(response.getContentAsString())
                        .path("createdAt")
                        .asString())
                .as("GET /users/me shows member since as ISO local time without offset; see UserResponse")
                .isEqualTo("2026-11-02T09:00:00");
    }

    @Test
    void patchingTheProfileReturns200WithTheUpdatedAccountAndTrimsTheName() throws Exception {
        UserResponse renamed = new UserResponse(1L, "student1@campus.test", "Ana Popescu", Role.STUDENT, CREATED);
        when(userService.updateMyProfile(new UpdateProfileRequest("Ana Popescu")))
                .thenReturn(renamed);

        MockHttpServletResponse response = mockMvc.perform(patch("/api/v1/users/me")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\": \"  Ana Popescu \"}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "PATCH /users/me answers 200 (body: %s); see UserController.updateProfile",
                        response.getContentAsString())
                .isEqualTo(200);
        assertThat(jsonMapper.readValue(response.getContentAsString(), UserResponse.class))
                .as("PATCH answers with the updated account, name trimmed before the service; see UpdateProfileRequest")
                .isEqualTo(renamed);
    }

    @Test
    void patchingTheProfileWithABlankMissingOrTooLongNameIs400ValidationFailed() throws Exception {
        for (String body : new String[] {
            "{\"fullName\": \"   \"}", "{\"fullName\": null}", "{}", "{\"fullName\": \"" + "a".repeat(101) + "\"}"
        }) {
            MockHttpServletResponse response = mockMvc.perform(patch("/api/v1/users/me")
                            .with(jwt())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andReturn()
                    .getResponse();

            assertThat(response.getStatus())
                    .as(
                            "name rule: body %s must be 400 (response: %s); see UpdateProfileRequest",
                            body.length() > 60 ? "(101 letters)" : body, response.getContentAsString())
                    .isEqualTo(400);
            assertThat(codeOf(response))
                    .as("the 400 carries VALIDATION_FAILED; see GlobalExceptionHandler.handleValidation")
                    .isEqualTo("VALIDATION_FAILED");
        }
        verifyNoInteractions(userService);
    }

    @Test
    void aNameOf100CharactersIsAccepted() throws Exception {
        String name = "a".repeat(100);
        when(userService.updateMyProfile(new UpdateProfileRequest(name)))
                .thenReturn(new UserResponse(1L, "student1@campus.test", name, Role.STUDENT, CREATED));

        MockHttpServletResponse response = mockMvc.perform(patch("/api/v1/users/me")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\": \"" + name + "\"}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as("100 characters is the users.full_name limit and must pass; see UpdateProfileRequest")
                .isEqualTo(200);
    }

    @Test
    void patchingTheProfileWithoutATokenIs401() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(patch("/api/v1/users/me")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\": \"Ana\"}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as("PATCH /users/me without a token answers 401; see SecurityConfig.apiChain")
                .isEqualTo(401);
        verifyNoInteractions(userService);
    }

    @Test
    void settingsReturnsTheStoredFlag() throws Exception {
        when(userService.mySettings()).thenReturn(new UserSettingsResponse(true));

        MockHttpServletResponse response = mockMvc.perform(
                        get("/api/v1/users/me/settings").with(jwt()))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "GET /users/me/settings with a token answers 200 (body: %s); see UserController.settings",
                        response.getContentAsString())
                .isEqualTo(200);
        assertThat(response.getContentAsString())
                .as("body is {\"emailNotifications\":true}; see UserSettingsResponse")
                .isEqualTo("{\"emailNotifications\":true}");
    }

    @Test
    void settingsWithoutATokenIs401() throws Exception {
        MockHttpServletResponse response =
                mockMvc.perform(get("/api/v1/users/me/settings")).andReturn().getResponse();
        MockHttpServletResponse patched = mockMvc.perform(patch("/api/v1/users/me/settings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailNotifications\": false}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as("GET /users/me/settings without a token answers 401; see SecurityConfig.apiChain")
                .isEqualTo(401);
        assertThat(patched.getStatus())
                .as("PATCH /users/me/settings without a token answers 401; see SecurityConfig.apiChain")
                .isEqualTo(401);
        verifyNoInteractions(userService);
    }

    @Test
    void patchingSettingsReturns200WithTheNewValue() throws Exception {
        when(userService.updateMySettings(new UpdateUserSettingsRequest(false)))
                .thenReturn(new UserSettingsResponse(false));

        MockHttpServletResponse response = mockMvc.perform(patch("/api/v1/users/me/settings")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailNotifications\": false}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "PATCH /users/me/settings answers 200 (body: %s); see UserController.updateSettings",
                        response.getContentAsString())
                .isEqualTo(200);
        assertThat(response.getContentAsString())
                .as("PATCH answers with the new settings; see UserController.updateSettings")
                .isEqualTo("{\"emailNotifications\":false}");
    }

    @Test
    void patchingSettingsWithoutTheFieldIs400ValidationFailed() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(patch("/api/v1/users/me/settings")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailNotifications\": null}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "null emailNotifications must be 400 (body: %s); see UpdateUserSettingsRequest",
                        response.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(response))
                .as("the 400 carries VALIDATION_FAILED; see GlobalExceptionHandler.handleValidation")
                .isEqualTo("VALIDATION_FAILED");
        verifyNoInteractions(userService);
    }

    @Test
    void changePasswordReturns200WithAFreshTokenForValidPayloadWithToken() throws Exception {
        LoginResponse fresh = new LoginResponse(
                "fresh-token",
                28800,
                new UserResponse(1L, "student1@campus.test", "Student One", Role.STUDENT, CREATED));
        when(userService.changePassword(new ChangePasswordRequest("oldpass123", "newpass123")))
                .thenReturn(fresh);

        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": "oldpass123", "newPassword": "newpass123"}"""))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "PUT /users/me/password with valid payload and token returns 200 (body: %s); see UserController.changePassword",
                        response.getContentAsString())
                .isEqualTo(200);
        assertThat(jsonMapper.readValue(response.getContentAsString(), LoginResponse.class))
                .as(
                        "the answer is the login body with the fresh token, because older tokens stop working; see UserService.changePassword")
                .isEqualTo(fresh);
    }

    @Test
    void changePasswordPreservesSpacesInPasswords() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": " oldpass123 ", "newPassword": " newpass123 "}"""))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "passwords with spaces are valid and must not be trimmed (body: %s); see ChangePasswordRequest",
                        response.getContentAsString())
                .isEqualTo(200);
        verify(userService).changePassword(new ChangePasswordRequest(" oldpass123 ", " newpass123 "));
    }

    @Test
    void changePasswordWithoutTokenReturns401Unauthorized() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": "oldpass123", "newPassword": "newpass123"}"""))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "PUT /users/me/password without a token answers 401 (body: %s); see SecurityConfig.apiChain (/api/v1/**)",
                        response.getContentAsString())
                .isEqualTo(401);
        assertThat(codeOf(response))
                .as("unauthenticated request must return UNAUTHORIZED ProblemDetail; see SecurityErrorHandler")
                .isEqualTo("UNAUTHORIZED");
        verifyNoInteractions(userService);
    }

    @Test
    void changePasswordRejectsBlankFieldsWith400ValidationFailed() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": "   ", "newPassword": ""}"""))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "blank currentPassword or newPassword must fail validation with 400 (body: %s); see ChangePasswordRequest",
                        response.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(response))
                .as("validation failure must return VALIDATION_FAILED; see GlobalExceptionHandler.handleValidation")
                .isEqualTo("VALIDATION_FAILED");
        verifyNoInteractions(userService);
    }

    @Test
    void changePasswordRejectsShortNewPasswordWith400ValidationFailed() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": "oldpass123", "newPassword": "short12"}"""))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "newPassword shorter than 8 characters must fail validation with 400 (body: %s); see ChangePasswordRequest",
                        response.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(response))
                .as("too-short newPassword must return VALIDATION_FAILED; see ChangePasswordRequest")
                .isEqualTo("VALIDATION_FAILED");
        verifyNoInteractions(userService);
    }

    @Test
    void changePasswordRejectsNewPasswordOver72Utf8BytesWith400ValidationFailed() throws Exception {
        // 37 x "ș" = 37 characters (passes @Size) but 74 UTF-8 bytes (exceeds BCrypt's 72-byte limit).
        String payload = jsonMapper.writeValueAsString(new ChangePasswordRequest("oldpass123", "ș".repeat(37)));

        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "newPassword over 72 UTF-8 bytes must fail validation with 400 (body: %s); see ChangePasswordRequest.isNewPasswordWithinBcryptLimit",
                        response.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(response))
                .as("over-72-byte newPassword must return VALIDATION_FAILED; see ChangePasswordRequest")
                .isEqualTo("VALIDATION_FAILED");
        verifyNoInteractions(userService);
    }

    @Test
    void changePasswordAcceptsNewPasswordOfExactly72Utf8Bytes() throws Exception {
        String exactly72Bytes = "ș".repeat(36);
        String payload = jsonMapper.writeValueAsString(new ChangePasswordRequest("oldpass123", exactly72Bytes));

        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "newPassword of exactly 72 UTF-8 bytes must be accepted (body: %s); see ChangePasswordRequest.isNewPasswordWithinBcryptLimit",
                        response.getContentAsString())
                .isEqualTo(200);
        verify(userService).changePassword(new ChangePasswordRequest("oldpass123", exactly72Bytes));
    }

    @Test
    void changePasswordPropagates400InvalidCurrentPasswordFromService() throws Exception {
        doThrow(new BadRequestException("INVALID_CURRENT_PASSWORD", "Current password is incorrect"))
                .when(userService)
                .changePassword(any());

        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": "wrongpass", "newPassword": "newpass123"}"""))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "BadRequestException from UserService must map to 400 (body: %s); see GlobalExceptionHandler.handleAppException",
                        response.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(response))
                .as("wrong current password must propagate INVALID_CURRENT_PASSWORD; see UserService.changePassword")
                .isEqualTo("INVALID_CURRENT_PASSWORD");
    }

    @Test
    void changePasswordPropagates409PasswordUnchangedFromService() throws Exception {
        doThrow(new BusinessRuleException(
                        "PASSWORD_UNCHANGED", "New password must be different from the current password"))
                .when(userService)
                .changePassword(any());

        MockHttpServletResponse response = mockMvc.perform(put("/api/v1/users/me/password")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": "samepass123", "newPassword": "samepass123"}"""))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "BusinessRuleException from UserService must map to 409 (body: %s); see GlobalExceptionHandler.handleAppException",
                        response.getContentAsString())
                .isEqualTo(409);
        assertThat(codeOf(response))
                .as("reused password must propagate PASSWORD_UNCHANGED; see UserService.changePassword")
                .isEqualTo("PASSWORD_UNCHANGED");
    }

    private String codeOf(MockHttpServletResponse response) throws Exception {
        return jsonMapper.readTree(response.getContentAsString()).path("code").asString();
    }
}
