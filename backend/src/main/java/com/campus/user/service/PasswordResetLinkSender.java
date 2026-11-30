package com.campus.user.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * E-mails the reset link once {@link PasswordResetService#requestReset} has committed. If that
 * transaction rolls back, Spring never calls this, so nobody gets a link whose token was not saved.
 */
@Slf4j
@Component
class PasswordResetLinkSender {

    private final PasswordResetMailer mailer;
    private final String publicUrl;

    // The link's base comes only from configuration (app.public-url, APP_PUBLIC_URL in prod), never
    // from the request's Host or Origin header: otherwise an attacker could ask for a reset of a
    // victim's account with their own host name and receive the victim's token when the link is
    // clicked. Checked at startup, so a typo fails the deploy instead of sending broken links.
    PasswordResetLinkSender(PasswordResetMailer mailer, @Value("${app.public-url:}") String publicUrl) {
        String url = publicUrl.strip();
        while (url.endsWith("/")) {
            url = url.substring(0, url.length() - 1);
        }
        if (!url.isEmpty() && !url.matches("https?://[^/?#@\\s]+")) {
            throw new IllegalStateException("app.public-url must be like https://host, without a path: " + url);
        }
        this.mailer = mailer;
        this.publicUrl = url;
    }

    // Runs on the request thread right after the commit, before the 204 is sent. Spring itself catches
    // an exception thrown by an AFTER_COMMIT listener (TransactionSynchronizationUtils logs it at ERROR,
    // the 204 stays), so the catch below is not about the answer: it keeps that ERROR log, whose
    // message could quote the link, from ever being written.
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void send(PasswordResetLinkRequested request) {
        if (publicUrl.isEmpty()) {
            // Prod before APP_PUBLIC_URL reaches the server (infra/ssm.tf): no link beats a wrong one.
            log.warn("Password reset e-mail not sent: app.public-url (APP_PUBLIC_URL) is not set");
            return;
        }
        try {
            // The token is base64url, safe in a URL as it is.
            mailer.sendResetLink(request.email(), publicUrl + "/reset-password?token=" + request.token());
        } catch (RuntimeException e) {
            log.warn("Password reset e-mail not sent: {}", e.getClass().getSimpleName());
        }
    }
}
