package com.campus.notification.service;

import com.campus.common.error.NotFoundException;
import com.campus.common.paging.PageRequests;
import com.campus.common.paging.PageResponse;
import com.campus.common.security.CurrentUser;
import com.campus.notification.domain.Notification;
import com.campus.notification.repository.NotificationRepository;
import com.campus.notification.web.NotificationResponse;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Persistence and read/mark-read operations for the user notification inbox (#411).
 *
 * <p>Called by {@code LoggingNotificationService} (dev/test) and Matei's {@code
 * SesNotificationService} (prod) whenever a notification is dispatched, and by {@code
 * NotificationController} for the bell inbox UI.
 */
@Service
@RequiredArgsConstructor
public class NotificationInboxService {

    private static final Sort NEWEST_FIRST = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));

    private final NotificationRepository notificationRepository;
    private final CurrentUser currentUser;
    private final Clock clock;

    /**
     * Persists a notification in its own {@code REQUIRES_NEW} transaction so calls originating from
     * {@code afterCommit} callbacks or {@code @Async} mail threads commit cleanly without joining an
     * already-completed caller transaction.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void save(Long userId, String subject, String body) {
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        notificationRepository.save(new Notification(userId, subject, body, now));
    }

    /** Returns a page of the logged-in user's saved notifications, newest first. */
    @Transactional(readOnly = true)
    public PageResponse<NotificationResponse> listMyNotifications(int page, int size) {
        Pageable pageable = PageRequests.of(page, size, NEWEST_FIRST);
        return PageResponse.from(
                notificationRepository.findByUserId(currentUser.id(), pageable), NotificationResponse::from);
    }

    /** Returns how many unread notifications the logged-in user currently has. */
    @Transactional(readOnly = true)
    public long countMyUnread() {
        return notificationRepository.countByUserIdAndReadAtIsNull(currentUser.id());
    }

    /** Marks every unread notification of the logged-in user as read. */
    @Transactional
    public void markAllMyNotificationsRead() {
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        notificationRepository.markAllReadForUser(currentUser.id(), now);
    }

    /**
     * Marks a single notification owned by the logged-in user as read. Returns 404 (not 403) when
     * the notification does not exist or belongs to another user.
     */
    @Transactional
    public void markMyNotificationRead(Long id) {
        Notification notification = notificationRepository
                .findByIdAndUserId(id, currentUser.id())
                .orElseThrow(() -> new NotFoundException("NOTIFICATION_NOT_FOUND", "Notification not found: " + id));
        notification.markRead(LocalDateTime.now(clock));
    }
}
