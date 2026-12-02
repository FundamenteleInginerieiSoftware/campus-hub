package com.campus.user.service;

/**
 * Sends the forgot-password e-mail. {@code SesPasswordResetMailer} in prod, {@code
 * LoggingPasswordResetMailer} everywhere else.
 *
 * <p>Not Liviu's {@code NotificationService} on purpose: it skips e-mails for users who turned them
 * off (#416), who could then never reset, and it also pushes every message to the user's open live
 * streams, so anyone holding a stolen token would see the link there.
 */
public interface PasswordResetMailer {

    void sendResetLink(String email, String link);
}
