package com.campus.user.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import org.junit.jupiter.api.Test;

class PasswordResetLinkSenderTest {

    private final PasswordResetMailer mailer = mock(PasswordResetMailer.class);
    private final PasswordResetLinkRequested request = new PasswordResetLinkRequested("a@campus.test", "tok_en-1");

    @Test
    void linkIsThePublicUrlPlusTheResetPage() {
        new PasswordResetLinkSender(mailer, "https://d123.cloudfront.net/").send(request);

        // Trailing slash dropped, so no "//reset-password".
        verify(mailer).sendResetLink("a@campus.test", "https://d123.cloudfront.net/reset-password?token=tok_en-1");
    }

    @Test
    void noPublicUrlMeansNoMailRatherThanAWrongLink() {
        new PasswordResetLinkSender(mailer, "").send(request);

        verifyNoInteractions(mailer);
    }

    @Test
    void aPublicUrlWithAPathOrAnotherSchemeStopsTheStartup() {
        for (String bad :
                new String[] {"d123.cloudfront.net", "javascript:alert(1)", "https://host/app", "https://u@host"}) {
            assertThatThrownBy(() -> new PasswordResetLinkSender(mailer, bad))
                    .as("app.public-url %s must fail at startup; see PasswordResetLinkSender constructor", bad)
                    .isInstanceOf(IllegalStateException.class);
        }
    }

    @Test
    void aFailingMailerNeverTurnsThe204IntoA500() {
        doThrow(new IllegalStateException("SES down")).when(mailer).sendResetLink(anyString(), anyString());

        assertThatCode(() -> new PasswordResetLinkSender(mailer, "http://localhost:5173").send(request))
                .as(
                        "an exception after the commit would give a 500 only for e-mails with an account; see PasswordResetLinkSender.send")
                .doesNotThrowAnyException();
    }
}
