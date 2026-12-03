package com.campus.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.campus.common.audit.AuditService;
import com.campus.common.error.NotFoundException;
import com.campus.common.security.CurrentUser;
import com.campus.notification.api.NotificationService;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import com.campus.user.api.UserSummary;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@ExtendWith(MockitoExtension.class)
class AdminNotificationServiceTest {

    @Mock
    private UserApi userApi;

    @Mock
    private NotificationService notificationService;

    @Mock
    private AuditService auditService;

    @Mock
    private CurrentUser currentUser;

    private AdminNotificationService service;

    @BeforeEach
    void setUp() {
        service = new AdminNotificationService(userApi, notificationService, auditService, currentUser);
    }

    @Test
    void sendsTrimmedMessageAndRecordsAuditRow() {
        UserSummary student = new UserSummary(42L, "student@campus.test", "Ana Pop", Role.STUDENT);
        when(userApi.getById(42L)).thenReturn(student);
        when(currentUser.id()).thenReturn(1L);

        service.sendMessageToUser(42L, "  Late return  ", "  Please bring back the oscilloscope.  ");

        verify(auditService).record(1L, AdminNotificationService.AUDIT_ACTION, "USER", 42L, "Subject: Late return");
        verify(notificationService).notifyUser(42L, "Late return", "Please bring back the oscilloscope.");
    }

    @Test
    void rejectsUnknownRecipientWithoutAuditingOrNotifying() {
        when(userApi.getById(999L)).thenThrow(new NotFoundException("USER_NOT_FOUND", "User not found: 999"));

        assertThatThrownBy(() -> service.sendMessageToUser(999L, "Hello", "Body"))
                .as("unknown userId must fail with 404 USER_NOT_FOUND; see AdminNotificationService.sendMessageToUser")
                .isInstanceOf(NotFoundException.class)
                .hasFieldOrPropertyWithValue("code", "USER_NOT_FOUND");

        verifyNoInteractions(auditService, notificationService);
    }

    @Test
    void defersNotificationUntilAfterTransactionCommits() {
        UserSummary student = new UserSummary(42L, "student@campus.test", "Ana Pop", Role.STUDENT);
        when(userApi.getById(42L)).thenReturn(student);
        when(currentUser.id()).thenReturn(1L);

        TransactionSynchronizationManager.initSynchronization();
        try {
            service.sendMessageToUser(42L, "Equipment check", "Please stop by lab A101.");

            verify(auditService)
                    .record(1L, AdminNotificationService.AUDIT_ACTION, "USER", 42L, "Subject: Equipment check");
            verifyNoInteractions(notificationService);

            List<TransactionSynchronization> syncs = TransactionSynchronizationManager.getSynchronizations();
            assertThat(syncs)
                    .as(
                            "active transaction must register an afterCommit hook; see AdminNotificationService.notifyAfterCommit")
                    .hasSize(1);
            syncs.forEach(TransactionSynchronization::afterCommit);

            verify(notificationService).notifyUser(42L, "Equipment check", "Please stop by lab A101.");
        } finally {
            TransactionSynchronizationManager.clear();
        }
    }

    @Test
    void swallowsNotificationRuntimeFailureAfterAudit() {
        UserSummary student = new UserSummary(42L, "student@campus.test", "Ana Pop", Role.STUDENT);
        when(userApi.getById(42L)).thenReturn(student);
        when(currentUser.id()).thenReturn(1L);
        doThrow(new RuntimeException("SES unavailable"))
                .when(notificationService)
                .notifyUser(42L, "Subject", "Body");

        assertThatCode(() -> service.sendMessageToUser(42L, "Subject", "Body"))
                .as(
                        "delivery errors after audit must be logged and swallowed; see AdminNotificationService.notifyAfterCommit")
                .doesNotThrowAnyException();

        verify(auditService).record(1L, AdminNotificationService.AUDIT_ACTION, "USER", 42L, "Subject: Subject");
    }
}
