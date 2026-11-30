package com.campus.user.service;

/**
 * Published by {@link PasswordResetService#requestReset} inside its transaction; {@link
 * PasswordResetLinkSender} e-mails the link once the transaction has committed.
 */
record PasswordResetLinkRequested(String email, String token) {

    // A record prints every field, and Spring or a debug log line could print the event: the token
    // must never reach a log.
    @Override
    public String toString() {
        return "PasswordResetLinkRequested[email=" + email + ", token=<hidden>]";
    }
}
