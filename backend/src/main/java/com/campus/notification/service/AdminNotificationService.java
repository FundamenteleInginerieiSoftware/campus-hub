package com.campus.notification.service;

import com.campus.common.audit.AuditService;
import com.campus.common.security.CurrentUser;
import com.campus.notification.api.NotificationService;
import com.campus.user.api.UserApi;
import com.campus.user.api.UserSummary;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Sends a direct admin message to a user via {@link NotificationService} (live toast + e-mail in
 * prod) and records an {@code ADMIN_MESSAGE_SENT} row in {@code audit_logs} (#432).
 *
 * <p>Scoped to a user ID rather than a booking or incident so {@code notification} never depends on
 * {@code reservation} or {@code incident} (which would create a module cycle).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AdminNotificationService {

    public static final String AUDIT_ACTION = "ADMIN_MESSAGE_SENT";
    private static final String AUDIT_ENTITY_TYPE = "USER";

    private final UserApi userApi;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final CurrentUser currentUser;

    /**
     * Validates that the recipient exists (404 {@code USER_NOT_FOUND} otherwise), records the
     * administrative audit entry, and dispatches the notification once the transaction commits.
     */
    @Transactional
    public void sendMessageToUser(Long userId, String subject, String body) {
        String trimmedSubject = subject.trim();
        String trimmedBody = body.trim();

        // Throws NotFoundException("USER_NOT_FOUND", ...) if no user exists with this id.
        UserSummary recipient = userApi.getById(userId);

        // Log only the subject (not the full body) so audit_logs stays concise.
        auditService.record(
                currentUser.id(), AUDIT_ACTION, AUDIT_ENTITY_TYPE, recipient.id(), "Subject: " + trimmedSubject);

        notifyAfterCommit(recipient.id(), trimmedSubject, trimmedBody);
    }

    // Dispatch after commit so a rolled-back audit transaction never fires a phantom toast/e-mail.
    // Falls back to immediate dispatch in plain Mockito unit tests where no Spring transaction is active.
    private void notifyAfterCommit(Long recipientId, String subject, String body) {
        Runnable send = () -> {
            try {
                notificationService.notifyUser(recipientId, subject, body);
            } catch (RuntimeException ex) {
                log.warn("Could not deliver admin message to user {}: {}", recipientId, ex.getMessage());
            }
        };
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            send.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                send.run();
            }
        });
    }
}
