package com.campus.user.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.campus.config.AsyncConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.scheduling.annotation.Async;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.Content;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;
import software.amazon.awssdk.services.sesv2.model.SesV2Exception;

// Plain Mockito test without AWS: checks the SES request shape, @Async pool isolation and safe error handling.
@ExtendWith({MockitoExtension.class, OutputCaptureExtension.class})
class SesPasswordResetMailerTest {

    private static final String FROM = "noreply@campus.test";
    private static final String TO = "student1@campus.test";
    private static final String TOKEN = "q3Zt0b6m3x1rM2kH4cJ9pW8vY7uT5sR0aB1cD2eF3gH";
    private static final String RESET_LINK = "https://d123.cloudfront.net/reset-password?token=" + TOKEN;

    @Mock
    private SesV2Client ses;

    private SesPasswordResetMailer mailer;

    @BeforeEach
    void setUp() {
        mailer = new SesPasswordResetMailer(ses, FROM);
    }

    @Test
    void implementsPasswordResetMailerAndRunsOnDedicatedMailExecutor() throws Exception {
        assertThat(mailer)
                .as("prod forgot-password mailer must implement PasswordResetMailer; see SesPasswordResetMailer")
                .isInstanceOf(PasswordResetMailer.class);

        Async async = SesPasswordResetMailer.class
                .getMethod("sendResetLink", String.class, String.class)
                .getAnnotation(Async.class);
        assertThat(async)
                .as("sendResetLink must be @Async so forgot-password never waits on SES; see SesPasswordResetMailer")
                .isNotNull();
        assertThat(async.value())
                .as("SES reset mails must run on the dedicated mailTaskExecutor pool; see AsyncConfig")
                .isEqualTo(AsyncConfig.MAIL_EXECUTOR);
    }

    @Test
    void sendsResetEmailWithUtf8SubjectAndBodyContainingLinkAndExpiry(CapturedOutput output) {
        mailer.sendResetLink(TO, RESET_LINK);

        ArgumentCaptor<SendEmailRequest> captor = ArgumentCaptor.forClass(SendEmailRequest.class);
        verify(ses).sendEmail(captor.capture());
        SendEmailRequest request = captor.getValue();

        assertThat(request.fromEmailAddress())
                .as("sender must be the configured app.mail.from address; see SesPasswordResetMailer.sendResetLink")
                .isEqualTo(FROM);
        assertThat(request.destination().toAddresses())
                .as("recipient must be the account's e-mail; see SesPasswordResetMailer.sendResetLink")
                .containsExactly(TO);

        Content subject = request.content().simple().subject();
        assertThat(subject.data())
                .as("subject must identify Campus Hub password reset; see SesPasswordResetMailer.sendResetLink")
                .contains("Campus Hub")
                .containsIgnoringCase("reset");
        assertThat(subject.charset())
                .as("subject charset must be UTF-8; see SesPasswordResetMailer.text")
                .isEqualTo("UTF-8");

        Content body = request.content().simple().body().text();
        assertThat(body.data())
                .as("body must include the reset URL and 30-minute expiry; see SesPasswordResetMailer.sendResetLink")
                .contains(RESET_LINK)
                .contains("30 minutes");
        assertThat(body.charset())
                .as("body charset must be UTF-8; see SesPasswordResetMailer.text")
                .isEqualTo("UTF-8");

        assertThat(output.getOut())
                .as("reset link and raw token must never be logged in prod; see SesPasswordResetMailer.sendResetLink")
                .doesNotContain(RESET_LINK)
                .doesNotContain(TOKEN);
    }

    @Test
    void swallowsSesFailuresWithoutThrowingOrLoggingTheResetLink(CapturedOutput output) {
        when(ses.sendEmail(any(SendEmailRequest.class)))
                .thenThrow(SesV2Exception.builder()
                        .message("Email address is not verified")
                        .build());

        assertThatCode(() -> mailer.sendResetLink(TO, RESET_LINK))
                .as("SES failure must never throw out of sendResetLink; see SesPasswordResetMailer.sendResetLink")
                .doesNotThrowAnyException();

        assertThat(output.getOut())
                .as(
                        "failure log must include exception type without leaking the reset link or token; see SesPasswordResetMailer.sendResetLink")
                .contains("SesV2Exception")
                .doesNotContain(RESET_LINK)
                .doesNotContain(TOKEN);
    }
}
