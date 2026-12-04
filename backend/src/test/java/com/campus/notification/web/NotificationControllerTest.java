package com.campus.notification.web;

import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.common.error.NotFoundException;
import com.campus.common.paging.PageResponse;
import com.campus.config.SecurityConfig;
import com.campus.notification.service.NotificationInboxService;
import com.campus.user.api.UserApi;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(NotificationController.class)
@Import(SecurityConfig.class)
class NotificationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private NotificationInboxService notificationInboxService;

    @MockitoBean
    private UserApi userApi;

    @Test
    void requiresLogin() throws Exception {
        mockMvc.perform(get("/api/v1/notifications/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verifyNoInteractions(notificationInboxService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void listsMyNotifications() throws Exception {
        NotificationResponse item = new NotificationResponse(
                10L, "Reservation Reassigned", "Moved to unit 2", LocalDateTime.of(2026, 12, 3, 14, 0, 0), null);
        when(notificationInboxService.listMyNotifications(0, 20))
                .thenReturn(new PageResponse<>(List.of(item), 0, 20, 1, 1));

        mockMvc.perform(get("/api/v1/notifications/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(10))
                .andExpect(jsonPath("$.content[0].subject").value("Reservation Reassigned"))
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void returnsUnreadCount() throws Exception {
        when(notificationInboxService.countMyUnread()).thenReturn(4L);

        mockMvc.perform(get("/api/v1/notifications/me/unread-count"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(4));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void marksAllRead() throws Exception {
        mockMvc.perform(post("/api/v1/notifications/me/read-all")).andExpect(status().isNoContent());

        verify(notificationInboxService).markAllMyNotificationsRead();
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void marksSingleNotificationRead() throws Exception {
        mockMvc.perform(post("/api/v1/notifications/me/10/read")).andExpect(status().isNoContent());

        verify(notificationInboxService).markMyNotificationRead(10L);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void returnsNotFoundWhenNotificationMissingOrNotOwned() throws Exception {
        doThrow(new NotFoundException("NOTIFICATION_NOT_FOUND", "Notification not found: 99"))
                .when(notificationInboxService)
                .markMyNotificationRead(99L);

        mockMvc.perform(post("/api/v1/notifications/me/99/read"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOTIFICATION_NOT_FOUND"));
    }
}
