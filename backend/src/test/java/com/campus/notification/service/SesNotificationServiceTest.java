package com.campus.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.campus.common.error.NotFoundException;
import com.campus.config.AsyncConfig;
import com.campus.notification.web.LiveEvent;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import com.campus.user.api.UserSummary;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.scheduling.annotation.Async;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;
import software.amazon.awssdk.services.sesv2.model.SesV2Exception;

// LENIENT: the stub for user 1 in setUp() is not used by the unknown-user test.
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class SesNotificationServiceTest {

    @Mock
    private SesV2Client ses;

    @Mock
    private UserApi userApi;

    @Mock
    private LiveStreams liveStreams;

    @Mock
    private NotificationInboxService inbox;

    // Fixed campus clock: the live event's time must come from the shared Clock, not the machine's.
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneId.of("Europe/Bucharest"));
    private final LocalDateTime now = LocalDateTime.now(clock);

    private SesNotificationService notifications;

    @BeforeEach
    void setUp() {
        SesEmailSender emailSender = new SesEmailSender(ses, userApi, "noreply@campus.test");
        notifications = new SesNotificationService(emailSender, liveStreams, inbox, clock);
        when(userApi.wantsEmailNotifications(1L)).thenReturn(true);
        when(userApi.getById(1L)).thenReturn(new UserSummary(1L, "student1@campus.test", "Student One", Role.STUDENT));
    }

    @Test
    void sendsTheMailToTheUsersAddress() {
        notifications.notifyUser(1L, "Reservation moved", "Your booking moved to Camera B.");

        ArgumentCaptor<SendEmailRequest> sent = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(ses).sendEmail(sent.capture());
        SendEmailRequest mail = sent.getValue();
        assertThat(mail.fromEmailAddress()).isEqualTo("noreply@campus.test");
        assertThat(mail.destination().toAddresses()).containsExactly("student1@campus.test");
        assertThat(mail.content().simple().subject().data()).isEqualTo("Reservation moved");
        assertThat(mail.content().simple().body().text().data()).isEqualTo("Your booking moved to Camera B.");
    }

    // The caller's booking change must survive a failed e-mail (see the comment in the service).
    @Test
    void aFailedMailDoesNotThrow() {
        when(ses.sendEmail(any(SendEmailRequest.class)))
                .thenThrow(SesV2Exception.builder()
                        .message("Email address is not verified")
                        .build());

        assertThatCode(() -> notifications.notifyUser(1L, "Subject", "Body")).doesNotThrowAnyException();
    }

    // #148: an unknown user (e.g. deleted meanwhile) is one more failed e-mail, not an error for the caller.
    @Test
    void anUnknownUserDoesNotThrowAndSendsNothing() {
        when(userApi.getById(99L)).thenThrow(new NotFoundException("USER_NOT_FOUND", "User not found"));

        assertThatCode(() -> notifications.notifyUser(99L, "Subject", "Body")).doesNotThrowAnyException();
        verifyNoInteractions(ses);
    }

    // Pool isolation: inbox save and live SSE push run directly in notifyUser (never queued behind
    // slow SES calls), while only SesEmailSender.sendIfOptedIn runs @Async on mailTaskExecutor.
    @Test
    void onlyEmailSendRunsOnDedicatedMailExecutor() throws Exception {
        Async onNotify = SesNotificationService.class
                .getMethod("notifyUser", Long.class, String.class, String.class)
                .getAnnotation(Async.class);
        assertThat(onNotify)
                .as("notifyUser must not be @Async(mailTaskExecutor), or 8 slow SES calls queue inbox saves "
                        + "and live pushes behind them; see SesNotificationService.notifyUser")
                .isNull();

        Async onEmail = SesEmailSender.class
                .getDeclaredMethod("sendIfOptedIn", Long.class, String.class, String.class)
                .getAnnotation(Async.class);
        assertThat(onEmail)
                .as("SesEmailSender.sendIfOptedIn must run @Async; see SesEmailSender")
                .isNotNull();
        assertThat(onEmail.value())
                .as(
                        "SES must use the dedicated mailTaskExecutor pool so slow mail cannot starve campus-async-; see AsyncConfig")
                .isEqualTo(AsyncConfig.MAIL_EXECUTOR);
    }

    // Whole-second contract: LiveEvent.at must match LoggingNotificationService and the API contract.
    @Test
    void livePushTimestampIsTruncatedToWholeSeconds() {
        Clock nanoClock = Clock.fixed(Instant.parse("2026-11-20T10:00:05.987654321Z"), ZoneId.of("Europe/Bucharest"));
        SesNotificationService nanoService = new SesNotificationService(
                new SesEmailSender(ses, userApi, "noreply@campus.test"), liveStreams, inbox, nanoClock);

        nanoService.notifyUser(1L, "Subject", "Body");

        ArgumentCaptor<LiveEvent> sent = ArgumentCaptor.forClass(LiveEvent.class);
        verify(liveStreams).send(eq(1L), sent.capture());
        assertThat(sent.getValue().at())
                .as(
                        "prod live event timestamp must be truncated to whole seconds; see SesNotificationService.notifyUser")
                .isEqualTo(LocalDateTime.of(2026, 11, 20, 12, 0, 5));
    }

    // #290: an open tab gets the notification at once, before the (possibly slow) SES call.
    @Test
    void pushesTheNotificationLiveBeforeTheMail() {
        notifications.notifyUser(1L, "Reservation moved", "Your booking moved to Camera B.");

        InOrder order = inOrder(liveStreams, ses);
        order.verify(liveStreams)
                .send(1L, LiveEvent.notification("Reservation moved", "Your booking moved to Camera B.", now));
        order.verify(ses).sendEmail(any(SendEmailRequest.class));
    }

    // #290: a failed e-mail must not cost the user the live update.
    @Test
    void aFailedMailStillPushesLive() {
        when(ses.sendEmail(any(SendEmailRequest.class)))
                .thenThrow(SesV2Exception.builder().message("throttled").build());

        notifications.notifyUser(1L, "Subject", "Body");

        verify(liveStreams).send(eq(1L), eq(LiveEvent.notification("Subject", "Body", now)));
    }

    // #290: the push needs only the user id, so it still goes out when the e-mail lookup fails.
    @Test
    void anUnknownUserStillGetsTheLivePush() {
        when(userApi.getById(99L)).thenThrow(new NotFoundException("USER_NOT_FOUND", "User not found"));

        notifications.notifyUser(99L, "Subject", "Body");

        verify(liveStreams).send(eq(99L), eq(LiveEvent.notification("Subject", "Body", now)));
        verifyNoInteractions(ses);
    }

    // #408: opting out stops the e-mail only; the open tab still gets the toast.
    @Test
    void anOptedOutUserGetsNoMailButStillTheLivePush() {
        when(userApi.wantsEmailNotifications(1L)).thenReturn(false);

        notifications.notifyUser(1L, "Subject", "Body");

        verify(liveStreams).send(eq(1L), eq(LiveEvent.notification("Subject", "Body", now)));
        verifyNoInteractions(ses);
        verify(userApi, never()).getById(any());
    }

    // #408: a deleted user answers "no e-mail" from UserApi, so SES is never called for them.
    @Test
    void aMissingUserGetsNoMail() {
        notifications.notifyUser(99L, "Subject", "Body");

        verifyNoInteractions(ses);
    }

    // #411: the bell inbox row is saved before the live push, so an open bell popover that reloads
    // on the toast already lists it.
    @Test
    void savesTheInboxRowBeforeTheLivePushAndTheMail() {
        notifications.notifyUser(1L, "Reservation moved", "Your booking moved to Camera B.");

        InOrder order = inOrder(inbox, liveStreams, ses);
        order.verify(inbox).save(1L, "Reservation moved", "Your booking moved to Camera B.");
        order.verify(liveStreams).send(eq(1L), any(LiveEvent.class));
        order.verify(ses).sendEmail(any(SendEmailRequest.class));
    }

    // #411 + #408: e-mails off stops the mail only; the inbox row is still saved.
    @Test
    void anOptedOutUserStillGetsTheInboxRow() {
        when(userApi.wantsEmailNotifications(1L)).thenReturn(false);

        notifications.notifyUser(1L, "Subject", "Body");

        verify(inbox).save(1L, "Subject", "Body");
        verifyNoInteractions(ses);
    }

    // #411: a failed e-mail must not cost the user the inbox row.
    @Test
    void aFailedMailStillSavesTheInboxRow() {
        when(ses.sendEmail(any(SendEmailRequest.class)))
                .thenThrow(SesV2Exception.builder().message("throttled").build());

        notifications.notifyUser(1L, "Subject", "Body");

        verify(inbox).save(1L, "Subject", "Body");
    }

    // #411: a failed inbox save (DB down, deleted user) must not stop the live push or the mail.
    @Test
    void aFailedInboxSaveStillPushesLiveAndSendsTheMail() {
        doThrow(new IllegalStateException("db down")).when(inbox).save(1L, "Subject", "Body");

        assertThatCode(() -> notifications.notifyUser(1L, "Subject", "Body"))
                .as("inbox save failure must stay inside SesNotificationService.notifyUser")
                .doesNotThrowAnyException();
        verify(liveStreams).send(eq(1L), eq(LiveEvent.notification("Subject", "Body", now)));
        verify(ses).sendEmail(any(SendEmailRequest.class));
    }
}
