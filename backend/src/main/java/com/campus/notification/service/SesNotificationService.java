package com.campus.notification.service;

import com.campus.config.AsyncConfig;
import com.campus.notification.api.NotificationService;
import com.campus.notification.web.LiveEvent;
import com.campus.user.api.UserApi;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.Body;
import software.amazon.awssdk.services.sesv2.model.Content;
import software.amazon.awssdk.services.sesv2.model.Destination;
import software.amazon.awssdk.services.sesv2.model.EmailContent;
import software.amazon.awssdk.services.sesv2.model.Message;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;

/**
 * Real e-mails through Amazon SES, in prod. Liviu's {@code LoggingNotificationService} only writes
 * them to the log (dev/test). Called by Calin's reassignment engine and reservation jobs. Every
 * notification is also pushed live to the user's open browser tabs through Liviu's {@link
 * LiveStreams} (#290).
 */
@Slf4j
@Service
@Profile("prod")
public class SesNotificationService implements NotificationService {

    private final SesV2Client ses;
    private final UserApi userApi;
    private final LiveStreams liveStreams;
    private final NotificationInboxService notificationInboxService;
    private final Clock clock;
    private final String from;

    public SesNotificationService(
            SesV2Client ses,
            UserApi userApi,
            LiveStreams liveStreams,
            NotificationInboxService notificationInboxService,
            Clock clock,
            @Value("${app.mail.from}") String from) {
        this.ses = ses;
        this.userApi = userApi;
        this.liveStreams = liveStreams;
        this.notificationInboxService = notificationInboxService;
        this.clock = clock;
        this.from = from;
    }

    // Bug fixed (#171): SES used to be called on the caller's thread. With SES slow, each e-mail could
    // wait up to the 20 s timeout in AwsConfig, so an asset with 10 bookings held Calin's reassignment
    // for minutes.
    // Bug fixed: SES also used to share the 2-thread campus-async- pool with LiveStreams.send and
    // Calin's reassignment listeners, so two slow SES calls blocked queued live toasts and moves.
    // Fix: run SES on its own mailTaskExecutor (campus-ses- in AsyncConfig), leaving campus-async-
    // free for live SSE pushes and reassignments.
    @Async(AsyncConfig.MAIL_EXECUTOR)
    @Override
    public void notifyUser(Long userId, String subject, String body) {
        // #411: Liviu's bell inbox row is saved first, in its own try, so prod keeps it even when the
        // live push or SES fails below, and also for users who turned e-mails off. Saved before the
        // push because an open bell popover reloads its list when the live toast arrives (NotificationBell).
        // save() runs in its own REQUIRES_NEW transaction, so it works on this background thread.
        try {
            notificationInboxService.save(userId, subject, body);
        } catch (RuntimeException e) {
            log.warn("Inbox row not saved: userId={}, subject={}: {}", userId, subject, e.getMessage());
        }
        try {
            // The live push goes first, so an open tab shows the change at once: a slow SES (up to the
            // 20 s timeout) or a failed lookup below can no longer delay or drop it. LiveStreams.send is
            // @Async on campus-async- and does nothing when the user has no open tab. Whole seconds match
            // LoggingNotificationService and the API contract timestamp format.
            LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
            liveStreams.send(userId, LiveEvent.notification(subject, body, now));
            // #408: a user who switched e-mails off still got the live push above, but no mail. A deleted
            // user also answers false: nobody to write to. Only prod honours this; Liviu's dev logger always logs.
            if (!userApi.wantsEmailNotifications(userId)) {
                log.debug("E-mail skipped, user opted out or is gone: userId={}, subject={}", userId, subject);
                return;
            }
            // Bug fixed (#148): this lookup used to be outside the try, so an unknown user (e.g. deleted
            // meanwhile) threw out of notifyUser. Now it is one more failed e-mail, logged below.
            // UserApi.getById opens its own read-only transaction, so it also works on the background thread.
            String to = userApi.getById(userId).email();
            // A "simple" e-mail: SES builds the message from a subject and a plain-text body.
            Message message = Message.builder()
                    .subject(text(subject))
                    .body(Body.builder().text(text(body)).build())
                    .build();
            SendEmailRequest request = SendEmailRequest.builder()
                    .fromEmailAddress(from)
                    .destination(Destination.builder().toAddresses(to).build())
                    .content(EmailContent.builder().simple(message).build())
                    .build();
            ses.sendEmail(request);
            log.info("E-mail sent: userId={}, subject={}", userId, subject);
        } catch (RuntimeException e) {
            // A lost e-mail must not undo or stop the work it reports on (a moved or cancelled booking).
            // The reservation itself shows the change, so the user still sees it in "My reservations".
            log.warn("E-mail not sent: userId={}, subject={}: {}", userId, subject, e.getMessage());
        }
    }

    // UTF-8 so Romanian letters (ă, ș, ț) arrive intact.
    private static Content text(String data) {
        return Content.builder().data(data).charset("UTF-8").build();
    }
}
