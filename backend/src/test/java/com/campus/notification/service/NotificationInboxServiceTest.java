package com.campus.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.campus.common.error.NotFoundException;
import com.campus.common.paging.PageResponse;
import com.campus.common.security.CurrentUser;
import com.campus.notification.domain.Notification;
import com.campus.notification.repository.NotificationRepository;
import com.campus.notification.web.NotificationResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

@ExtendWith(MockitoExtension.class)
class NotificationInboxServiceTest {

    private static final ZoneId CAMPUS_ZONE = ZoneId.of("Europe/Bucharest");
    private static final Instant FIXED_INSTANT = Instant.parse("2026-12-03T12:00:00.999Z");
    private static final LocalDateTime EXPECTED_NOW = LocalDateTime.of(2026, 12, 3, 14, 0, 0);

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private CurrentUser currentUser;

    private NotificationInboxService service;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(FIXED_INSTANT, CAMPUS_ZONE);
        service = new NotificationInboxService(notificationRepository, currentUser, clock);
    }

    @Test
    void savesNotificationWithTruncatedSecondsAndSubjectCap() {
        String longSubject = "S".repeat(300);

        service.save(15L, longSubject, "Body text");

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationRepository).save(captor.capture());

        Notification saved = captor.getValue();
        assertThat(saved.getUserId())
                .as("saved notification must belong to the addressed user; see NotificationInboxService.save")
                .isEqualTo(15L);
        assertThat(saved.getSubject())
                .as("subject longer than 255 chars must be capped safely; see Notification constructor")
                .hasSize(Notification.MAX_SUBJECT_LENGTH);
        assertThat(saved.getCreatedAt())
                .as("createdAt must use shared Clock truncated to seconds; see NotificationInboxService.save")
                .isEqualTo(EXPECTED_NOW);
        assertThat(saved.getReadAt())
                .as("new notification must start unread; see Notification constructor")
                .isNull();
    }

    @Test
    void listsCurrentUsersNotificationsNewestFirst() {
        when(currentUser.id()).thenReturn(7L);
        Notification n = new Notification(7L, "Moved", "Unit changed", EXPECTED_NOW);
        when(notificationRepository.findByUserId(eq(7L), any(Pageable.class))).thenReturn(new PageImpl<>(List.of(n)));

        PageResponse<NotificationResponse> page = service.listMyNotifications(0, 20);

        assertThat(page.content())
                .as(
                        "listMyNotifications must map entities to NotificationResponse; see NotificationInboxService.listMyNotifications")
                .hasSize(1);
        assertThat(page.content().getFirst().subject())
                .as("mapped subject must match entity; see NotificationResponse.from")
                .isEqualTo("Moved");
    }

    @Test
    void countsUnreadForCurrentUser() {
        when(currentUser.id()).thenReturn(7L);
        when(notificationRepository.countByUserIdAndReadAtIsNull(7L)).thenReturn(3L);

        assertThat(service.countMyUnread())
                .as(
                        "countMyUnread must delegate to repository for currentUser; see NotificationInboxService.countMyUnread")
                .isEqualTo(3L);
    }

    @Test
    void marksAllCurrentUsersNotificationsRead() {
        when(currentUser.id()).thenReturn(7L);

        service.markAllMyNotificationsRead();

        verify(notificationRepository).markAllReadForUser(7L, EXPECTED_NOW);
    }

    @Test
    void marksSingleOwnedNotificationReadAndIsIdempotent() {
        when(currentUser.id()).thenReturn(7L);
        Notification n = new Notification(7L, "Reminder", "Return soon", EXPECTED_NOW.minusHours(1));
        when(notificationRepository.findByIdAndUserId(100L, 7L)).thenReturn(Optional.of(n));

        service.markMyNotificationRead(100L);

        assertThat(n.getReadAt())
                .as("marking unread notification must set readAt to now; see Notification.markRead")
                .isEqualTo(EXPECTED_NOW);

        Clock laterClock = Clock.fixed(FIXED_INSTANT.plusSeconds(3600), CAMPUS_ZONE);
        NotificationInboxService laterService =
                new NotificationInboxService(notificationRepository, currentUser, laterClock);
        laterService.markMyNotificationRead(100L);

        assertThat(n.getReadAt())
                .as("re-marking an already-read notification must keep the original readAt; see Notification.markRead")
                .isEqualTo(EXPECTED_NOW);
    }

    @Test
    void rejectsMissingOrOtherUsersNotificationWith404() {
        when(currentUser.id()).thenReturn(7L);
        when(notificationRepository.findByIdAndUserId(999L, 7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.markMyNotificationRead(999L))
                .as(
                        "missing or another user's notification must return 404 NOTIFICATION_NOT_FOUND; see NotificationInboxService.markMyNotificationRead")
                .isInstanceOf(NotFoundException.class)
                .hasFieldOrPropertyWithValue("code", "NOTIFICATION_NOT_FOUND");
    }
}
