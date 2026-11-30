package com.campus.user.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

/**
 * Dev and tests: no e-mail, the link goes to the log, so the team can try the reset locally (copy it
 * from the backend console). Never in prod: there the link is a secret that must only reach the inbox.
 */
@Slf4j
@Service
@Profile("!prod")
public class LoggingPasswordResetMailer implements PasswordResetMailer {

    @Override
    public void sendResetLink(String email, String link) {
        log.info("Password reset link for {} (dev only, not e-mailed): {}", email, link);
    }
}
