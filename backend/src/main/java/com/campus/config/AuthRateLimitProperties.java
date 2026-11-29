package com.campus.config;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import lombok.Getter;
import lombok.Setter;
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
@Validated // a 0 below would block every attempt, so startup fails instead
@Getter
@Setter
public class AuthRateLimitProperties {

    private boolean enabled = true;

    @Min(1)
    private int maxLoginAttempts = 10;

    @NotNull
    private Duration loginWindow = Duration.ofMinutes(1);

    @Min(1)
    private int maxRegisterAttempts = 5;

    @NotNull
    private Duration registerWindow = Duration.ofMinutes(5);

    // Memory cap: 10 000 clients take a few MB. Login and register count as separate entries.
    @Min(1)
    private int maxTrackedClients = 10_000;

    // true only in prod, behind CloudFront: take the client IP from X-Forwarded-For (see
    // AuthRateLimitFilter.clientOf). Locally nobody sits in front of Spring, so the header would
    // come straight from the caller and could be anything.
    private boolean trustForwardedFor = false;
}
