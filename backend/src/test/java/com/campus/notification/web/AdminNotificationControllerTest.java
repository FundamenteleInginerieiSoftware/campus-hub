package com.campus.notification.web;

import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.common.error.NotFoundException;
import com.campus.config.SecurityConfig;
import com.campus.notification.service.AdminNotificationService;
import com.campus.user.api.UserApi;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AdminNotificationController.class)
@Import(SecurityConfig.class)
class AdminNotificationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AdminNotificationService adminNotificationService;

    @MockitoBean
    private UserApi userApi;

    @Test
    void requiresLogin() throws Exception {
        mockMvc.perform(post("/api/v1/admin/notifications/users/42")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"subject":"Late return","body":"Please return unit 1."}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verifyNoInteractions(adminNotificationService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void forbidsStudentRole() throws Exception {
        mockMvc.perform(post("/api/v1/admin/notifications/users/42")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"subject":"Late return","body":"Please return unit 1."}
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verifyNoInteractions(adminNotificationService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void sendsMessageAsAdmin() throws Exception {
        mockMvc.perform(post("/api/v1/admin/notifications/users/42")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"subject":"Late return","body":"Please return unit 1."}
                                """))
                .andExpect(status().isNoContent());

        verify(adminNotificationService).sendMessageToUser(42L, "Late return", "Please return unit 1.");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void rejectsBlankSubjectAndBody() throws Exception {
        mockMvc.perform(post("/api/v1/admin/notifications/users/42")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"subject":"   ","body":""}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        verifyNoInteractions(adminNotificationService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void rejectsOverLengthSubjectAndBody() throws Exception {
        String longSubject = "s".repeat(AdminMessageRequest.MAX_SUBJECT_LENGTH + 1);
        String longBody = "b".repeat(AdminMessageRequest.MAX_BODY_LENGTH + 1);

        mockMvc.perform(post("/api/v1/admin/notifications/users/42")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"subject\":\"" + longSubject + "\",\"body\":\"" + longBody + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        verifyNoInteractions(adminNotificationService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void returnsNotFoundWhenRecipientDoesNotExist() throws Exception {
        doThrow(new NotFoundException("USER_NOT_FOUND", "User not found: 999"))
                .when(adminNotificationService)
                .sendMessageToUser(999L, "Late return", "Please return unit 1.");

        mockMvc.perform(post("/api/v1/admin/notifications/users/999")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"subject":"Late return","body":"Please return unit 1."}
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("USER_NOT_FOUND"));
    }
}
