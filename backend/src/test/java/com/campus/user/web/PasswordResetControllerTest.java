package com.campus.user.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.campus.common.error.BadRequestException;
import com.campus.config.SecurityConfig;
import com.campus.user.service.PasswordResetService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

// Web slice with our real SecurityConfig: verifies public access, stale Bearer handling,
// Bean Validation rules and ProblemDetail mapping without starting the database.
@WebMvcTest(PasswordResetController.class)
@Import(SecurityConfig.class)
class PasswordResetControllerTest {

    private static final String VALID_TOKEN = "q3Zt0b6m3x1rM2kH4cJ9pW8vY7uT5sR0aB1cD2eF3gH";

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JsonMapper jsonMapper;

    @MockitoBean
    PasswordResetService passwordResetService;

    @Test
    void forgotPasswordIsPublicReturns204AndDelegatesTrimmedEmail() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \" student1@campus.test \"}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "POST /api/v1/auth/forgot-password must answer 204 anonymously (body: %s); see PasswordResetController.forgotPassword",
                        response.getContentAsString())
                .isEqualTo(204);
        assertThat(response.getContentAsString())
                .as("204 forgot-password response must have an empty body; see PasswordResetController.forgotPassword")
                .isEmpty();
        verify(passwordResetService).requestReset(new ForgotPasswordRequest("student1@campus.test"));
    }

    @Test
    void forgotPasswordIgnoresAStaleBearerToken() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/forgot-password")
                        .header("Authorization", "Bearer expired-or-broken")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \"student1@campus.test\"}"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "stale Bearer header on /api/v1/auth/forgot-password must be ignored (body: %s); see SecurityConfig.ignoreTokenOnAuthPaths",
                        response.getContentAsString())
                .isEqualTo(204);
        verify(passwordResetService).requestReset(new ForgotPasswordRequest("student1@campus.test"));
    }

    @Test
    void forgotPasswordRejectsBlankAndMalformedEmailsWith400ValidationFailed() throws Exception {
        for (String body : new String[] {"{\"email\": \"   \"}", "{\"email\": \"not-an-email\"}", "{}"}) {
            MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/forgot-password")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andReturn()
                    .getResponse();

            assertThat(response.getStatus())
                    .as(
                            "invalid forgot-password body %s must return 400 (response: %s); see ForgotPasswordRequest",
                            body, response.getContentAsString())
                    .isEqualTo(400);
            assertThat(codeOf(response))
                    .as("invalid forgot-password body must return VALIDATION_FAILED; see GlobalExceptionHandler")
                    .isEqualTo("VALIDATION_FAILED");
        }
        verifyNoInteractions(passwordResetService);
    }

    @Test
    void resetPasswordIsPublicReturns204AndDelegatesToService() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new ResetPasswordRequest(VALID_TOKEN, "newpass123"))))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "POST /api/v1/auth/reset-password must answer 204 anonymously (body: %s); see PasswordResetController.resetPassword",
                        response.getContentAsString())
                .isEqualTo(204);
        assertThat(response.getContentAsString())
                .as("204 reset-password response must have an empty body; see PasswordResetController.resetPassword")
                .isEmpty();
        verify(passwordResetService).resetPassword(new ResetPasswordRequest(VALID_TOKEN, "newpass123"));
    }

    @Test
    void resetPasswordIgnoresAStaleBearerToken() throws Exception {
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/reset-password")
                        .header("Authorization", "Bearer expired-or-broken")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new ResetPasswordRequest(VALID_TOKEN, "newpass123"))))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "stale Bearer header on /api/v1/auth/reset-password must be ignored (body: %s); see SecurityConfig.ignoreTokenOnAuthPaths",
                        response.getContentAsString())
                .isEqualTo(204);
        verify(passwordResetService).resetPassword(new ResetPasswordRequest(VALID_TOKEN, "newpass123"));
    }

    @Test
    void resetPasswordRejectsInvalidTokenAndPasswordRulesWith400ValidationFailed() throws Exception {
        String[] invalidBodies = new String[] {
            jsonMapper.writeValueAsString(new ResetPasswordRequest("   ", "newpass123")),
            jsonMapper.writeValueAsString(new ResetPasswordRequest("a".repeat(129), "newpass123")),
            jsonMapper.writeValueAsString(new ResetPasswordRequest(VALID_TOKEN, "short12")),
            jsonMapper.writeValueAsString(new ResetPasswordRequest(VALID_TOKEN, "ș".repeat(37)))
        };

        for (String body : invalidBodies) {
            MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/reset-password")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andReturn()
                    .getResponse();

            assertThat(response.getStatus())
                    .as(
                            "invalid reset-password payload must return 400 (response: %s); see ResetPasswordRequest",
                            response.getContentAsString())
                    .isEqualTo(400);
            assertThat(codeOf(response))
                    .as("invalid reset-password payload must return VALIDATION_FAILED; see ResetPasswordRequest")
                    .isEqualTo("VALIDATION_FAILED");
        }
        verifyNoInteractions(passwordResetService);
    }

    @Test
    void resetPasswordAcceptsPasswordOfExactly72Utf8Bytes() throws Exception {
        String exactly72Bytes = "ș".repeat(36);
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new ResetPasswordRequest(VALID_TOKEN, exactly72Bytes))))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "72-byte UTF-8 password is at BCrypt limit and must return 204 (body: %s); see ResetPasswordRequest.isNewPasswordWithinBcryptLimit",
                        response.getContentAsString())
                .isEqualTo(204);
        verify(passwordResetService).resetPassword(new ResetPasswordRequest(VALID_TOKEN, exactly72Bytes));
    }

    @Test
    void resetPasswordPropagates400InvalidResetTokenFromService() throws Exception {
        doThrow(new BadRequestException("INVALID_RESET_TOKEN", "This reset link is invalid or has expired"))
                .when(passwordResetService)
                .resetPassword(any());

        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new ResetPasswordRequest(VALID_TOKEN, "newpass123"))))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus())
                .as(
                        "BadRequestException from PasswordResetService must map to 400 (body: %s); see GlobalExceptionHandler",
                        response.getContentAsString())
                .isEqualTo(400);
        assertThat(codeOf(response))
                .as("invalid/expired token must return INVALID_RESET_TOKEN; see PasswordResetService.invalidToken")
                .isEqualTo("INVALID_RESET_TOKEN");
    }

    private String codeOf(MockHttpServletResponse response) throws Exception {
        return jsonMapper.readTree(response.getContentAsString()).path("code").asString();
    }
}
