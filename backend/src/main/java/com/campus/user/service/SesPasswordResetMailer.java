package com.campus.user.service;

import com.campus.config.AsyncConfig;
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
 * The forgot-password e-mail through Amazon SES, in prod. Same SES client (AwsConfig) and sender
 * address ({@code MAIL_FROM}) as {@code SesNotificationService}. While SES is in the sandbox it only
 * delivers to verified addresses.
 */
@Slf4j
@Service
@Profile("prod")
public class SesPasswordResetMailer implements PasswordResetMailer {

    private final SesV2Client ses;
    private final String from;

    public SesPasswordResetMailer(SesV2Client ses, @Value("${app.mail.from}") String from) {
        this.ses = ses;
        this.from = from;
    }

    // On the campus-ses- pool, like SesNotificationService: the request thread does not wait for SES
    // (up to 20 s), so the 204 of forgot-password comes just as fast whether a mail goes out or not.
    // The link is never logged here: in prod it is a working key to the account for 30 minutes.
    @Async(AsyncConfig.MAIL_EXECUTOR)
    @Override
    public void sendResetLink(String email, String link) {
        String body = "Someone asked to reset the password of your Campus Hub account.\n\n"
                + "Open this link within 30 minutes to choose a new password (it works once):\n"
                + link
                + "\n\nIf it wasn't you, ignore this e-mail: your password stays the same.";
        Message message = Message.builder()
                .subject(text("Reset your Campus Hub password"))
                .body(Body.builder().text(text(body)).build())
                .build();
        try {
            ses.sendEmail(SendEmailRequest.builder()
                    .fromEmailAddress(from)
                    .destination(Destination.builder().toAddresses(email).build())
                    .content(EmailContent.builder().simple(message).build())
                    .build());
            log.info("Password reset e-mail sent");
        } catch (RuntimeException e) {
            // The user can simply ask again (after the one-minute gap). The class name only: SES
            // messages never contain the body, but there is no reason to take the chance.
            log.warn("Password reset e-mail not sent: {}", e.getClass().getSimpleName());
        }
    }

    private static Content text(String data) {
        return Content.builder().data(data).charset("UTF-8").build();
    }
}
