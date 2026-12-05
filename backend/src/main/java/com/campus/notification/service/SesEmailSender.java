package com.campus.notification.service;

import com.campus.config.AsyncConfig;
import com.campus.user.api.UserApi;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.Body;
import software.amazon.awssdk.services.sesv2.model.Content;
import software.amazon.awssdk.services.sesv2.model.Destination;
import software.amazon.awssdk.services.sesv2.model.EmailContent;
import software.amazon.awssdk.services.sesv2.model.Message;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;

/**
 * Prod-only async Amazon SES sender, split out of {@link SesNotificationService} so only the
 * e-mail lookup and network call run on the 8-thread {@code campus-ses-} pool.
 */
@Slf4j
@Component
@Profile("prod")
class SesEmailSender {

    private final SesV2Client ses;
    private final UserApi userApi;
    private final String from;

    SesEmailSender(SesV2Client ses, UserApi userApi, @Value("${app.mail.from}") String from) {
        this.ses = ses;
        this.userApi = userApi;
        this.from = from;
    }

    @Async(AsyncConfig.MAIL_EXECUTOR)
    void sendIfOptedIn(Long userId, String subject, String body) {
        try {
            // #408: a user who switched e-mails off still got the inbox row and live push, but no mail.
            // A deleted user also answers false: nobody to write to.
            if (!userApi.wantsEmailNotifications(userId)) {
                log.debug("E-mail skipped, user opted out or is gone: userId={}, subject={}", userId, subject);
                return;
            }
            // Bug fixed (#148): a user deleted meanwhile threw out of notifyUser. Fix: the lookup is inside
            // the try, so it is one more failed e-mail, logged below.
            // UserApi.getById opens its own read-only transaction, so it works on this background thread.
            String to = userApi.getById(userId).email();
            ses.sendEmail(buildRequest(to, subject, body));
            log.info("E-mail sent: userId={}, subject={}", userId, subject);
        } catch (RuntimeException e) {
            // A lost e-mail must not undo or stop the work it reports on (a moved or cancelled booking).
            // The reservation itself shows the change, so the user still sees it in "My reservations".
            log.warn("E-mail not sent: userId={}, subject={}: {}", userId, subject, e.getMessage());
        }
    }

    // A "simple" e-mail: SES builds the message from a subject and a plain-text body.
    private SendEmailRequest buildRequest(String to, String subject, String body) {
        Message message = Message.builder()
                .subject(text(subject))
                .body(Body.builder().text(text(body)).build())
                .build();
        return SendEmailRequest.builder()
                .fromEmailAddress(from)
                .destination(Destination.builder().toAddresses(to).build())
                .content(EmailContent.builder().simple(message).build())
                .build();
    }

    // UTF-8 so Romanian letters (ă, ș, ț) arrive intact.
    private static Content text(String data) {
        return Content.builder().data(data).charset("UTF-8").build();
    }
}
