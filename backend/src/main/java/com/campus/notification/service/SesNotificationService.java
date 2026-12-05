package com.campus.notification.service;

import com.campus.notification.api.NotificationService;
import com.campus.notification.web.LiveEvent;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

/**
 * Real e-mails through Amazon SES, in prod. Liviu's {@code LoggingNotificationService} only writes
 * them to the log (dev/test). Called by Calin's reassignment engine and reservation jobs. Every
 * notification is saved to the bell inbox and pushed live to the user's open browser tabs through
 * Liviu's {@link LiveStreams} (#290, #411) immediately, while the SES call itself runs on the
 * dedicated {@code campus-ses-} pool via {@link SesEmailSender}.
 */
@Slf4j
@Service
@Profile("prod")
@RequiredArgsConstructor
public class SesNotificationService implements NotificationService {

    private final SesEmailSender emailSender;
    private final LiveStreams liveStreams;
    private final NotificationInboxService notificationInboxService;
    private final Clock clock;

    // Bug fixed (#171): SES ran on the caller's thread, so a slow SES held Calin's reassignment for minutes.
    // Bug fixed: SES then shared the campus-async- pool, so slow e-mails blocked live toasts and moves.
    // Bug fixed: @Async(MAIL_EXECUTOR) on notifyUser still queued the inbox save and live push behind
    // 8 slow/hanging SES calls (up to 20 s each), delaying toasts and inbox rows even for users who
    // opted out of e-mail. Fix: save the inbox row and trigger the @Async live push directly (matching
    // LoggingNotificationService), and hand only the e-mail check + SES call to SesEmailSender.
    @Override
    public void notifyUser(Long userId, String subject, String body) {
        // #411: Liviu's bell inbox row is saved first, in its own try, so prod keeps it even when the
        // live push or SES fails below, and also for users who turned e-mails off. Saved before the
        // push because an open bell popover reloads its list when the live toast arrives (NotificationBell).
        // save() runs in its own REQUIRES_NEW transaction.
        try {
            notificationInboxService.save(userId, subject, body);
        } catch (RuntimeException e) {
            log.warn("Inbox row not saved: userId={}, subject={}: {}", userId, subject, e.getMessage());
        }
        try {
            // LiveStreams.send is @Async on campus-async- and does nothing when the user has no open tab.
            // Whole seconds match LoggingNotificationService and the API contract timestamp format.
            LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
            liveStreams.send(userId, LiveEvent.notification(subject, body, now));
        } catch (RuntimeException e) {
            log.warn("Live push not sent: userId={}, subject={}: {}", userId, subject, e.getMessage());
        }
        emailSender.sendIfOptedIn(userId, subject, body);
    }
}
