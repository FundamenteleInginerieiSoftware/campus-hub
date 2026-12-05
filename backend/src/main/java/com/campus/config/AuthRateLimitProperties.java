package com.campus.config;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.validator.constraints.time.DurationMin;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

/**
 * The limits of {@link AuthRateLimiter}, read from {@code app.auth.rate-limit.*} in application.yml.
 * application-test.yml turns the limiter off, so ITs that log in many times (DemoFlowIT,
 * SecurityPassIT) never get a 429; AuthRateLimitIT turns it back on.
 */
@Component
@ConfigurationProperties(prefix = "app.auth.rate-limit")
@Validated // a 0 or a 0 s window below would make the limit useless, so startup fails instead
@Getter
@Setter
public class AuthRateLimitProperties {

    private boolean enabled = true;

    @Min(1)
    private int maxLoginAttempts = 10; // failed logins only, see AuthRateLimitFilter

    // Every login, also the ones that work, in the same window; never given back. Caps the BCrypt
    // work one client can cause at about one check a second.
    @Min(1)
    private int maxLoginRequests = 60;

    @NotNull
    @DurationMin(seconds = 1)
    private Duration loginWindow = Duration.ofMinutes(1);

    @Min(1)
    private int maxRegisterAttempts = 5;

    @NotNull
    @DurationMin(seconds = 1)
    private Duration registerWindow = Duration.ofMinutes(5);

    // Forgot password (#430), per client IP. 20, not 5 like register: a whole class behind one campus NAT
    // shares this count. Inboxes are protected per account anyway (PasswordResetService: 1 mail a minute,
    // 5 an hour); the reset limit leaves room for typos in the new password.
    @Min(1)
    private int maxForgotPasswordRequests = 20;

    @Min(1)
    private int maxResetPasswordAttempts = 10;

    @NotNull
    @DurationMin(seconds = 1)
    private Duration passwordResetWindow = Duration.ofMinutes(15);

    // Memory cap in entries: 10 000 take a few MB. One client uses up to seven (see AuthRateLimiter.attempts). When
    // full, the entry quiet the longest is forgotten (AuthRateLimiter.attempts).
    // Bug fixed: @Min(1) allowed max-tracked-clients=1, where tryPasswordCheck's two keys ("<ep> <ip>"
    // and "<ep>-all <ip>") evicted each other on every request and silently disabled rate limiting.
    // Fix: require at least 7 so one client's keys can never evict each other.
    @Min(7)
    private int maxTrackedClients = 10_000;

    // true only in prod, behind CloudFront: take the client IP from X-Forwarded-For (see
    // AuthRateLimitFilter.clientOf and fromOurCloudFront for what proves a request came through ours).
    // Locally nobody sits in front of Spring, so the header would come straight from the caller
    // and could be anything.
    private boolean trustForwardedFor = false;

    // What our own CloudFront distribution sends in X-Origin-Verify (infra/cdn.tf, SSM parameter
    // /campus/ORIGIN_VERIFY_SECRET, env ORIGIN_VERIFY_SECRET in application-prod.yml). When set,
    // X-Forwarded-For is trusted only on requests that carry it. Blank (locally, or on AWS before
    // the infra change is applied): X-Forwarded-For is trusted as in #388.
    private String originVerifySecret = "";
}
