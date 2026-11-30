package com.campus.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpMethod;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Answers 429 to a client that fails {@code POST /api/v1/auth/login} or {@code PUT
 * /api/v1/users/me/password}, calls either of them, {@code /register}, {@code /forgot-password} or
 * {@code /reset-password} too often, so passwords can't be guessed at full speed, BCrypt can't be kept
 * busy, accounts can't be created in bulk and reset e-mails can't be sent in bulk.
 * Every other request passes through untouched. SecurityConfig adds it to its filter chain.
 *
 * <p>Not a {@code @Component} on purpose: Spring Boot would also register a Filter bean as a
 * second, global servlet filter, and teammates' {@code @WebMvcTest} slices would try to build it
 * without the Clock bean it needs.
 */
@Slf4j
class AuthRateLimitFilter extends OncePerRequestFilter {

    private static final RequestMatcher LOGIN =
            PathPatternRequestMatcher.pathPattern(HttpMethod.POST, "/api/v1/auth/login");
    private static final RequestMatcher REGISTER =
            PathPatternRequestMatcher.pathPattern(HttpMethod.POST, "/api/v1/auth/register");
    // Counted per client IP like login, not per user: a thief holding the victim's token could
    // otherwise use up the victim's budget with wrong guesses and stop the victim from changing
    // the password, the one thing that throws the thief out.
    private static final RequestMatcher CHANGE_PASSWORD =
            PathPatternRequestMatcher.pathPattern(HttpMethod.PUT, "/api/v1/users/me/password");
    // Forgot password (#430): every request counts, like register. Each one can send an e-mail, and a
    // reset runs BCrypt on the new password.
    private static final RequestMatcher FORGOT_PASSWORD =
            PathPatternRequestMatcher.pathPattern(HttpMethod.POST, "/api/v1/auth/forgot-password");
    private static final RequestMatcher RESET_PASSWORD =
            PathPatternRequestMatcher.pathPattern(HttpMethod.POST, "/api/v1/auth/reset-password");

    private final AuthRateLimiter limiter;
    private final AuthRateLimitProperties properties;
    private final SecurityErrorHandler errors;

    AuthRateLimitFilter(AuthRateLimiter limiter, AuthRateLimitProperties properties, SecurityErrorHandler errors) {
        this.limiter = limiter;
        this.properties = properties;
        this.errors = errors;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String endpoint = endpointOf(request);
        if (!properties.isEnabled() || endpoint == null) {
            chain.doFilter(request, response);
            return;
        }
        String client = clientOf(request);
        // Login and password change give a slot back when the password was right (below); the others
        // count every attempt.
        boolean everyAttemptCounts = !endpoint.equals("login") && !endpoint.equals("password-change");
        AuthRateLimiter.Attempt attempt = switch (endpoint) {
            case "register" -> limiter.tryRegister(client);
            case "forgot-password", "reset-password" -> limiter.tryPasswordReset(endpoint, client);
            default -> limiter.tryPasswordCheck(endpoint, client);
        };
        long waitSeconds = attempt.waitSeconds();
        if (waitSeconds > 0) {
            // DEBUG, not WARN: an attacker hammering us would otherwise fill the log with one line
            // per blocked request.
            log.debug("Auth rate limit hit on {}, retry after {} s", request.getRequestURI(), waitSeconds);
            errors.writeTooManyRequests(request, response, waitSeconds);
            return;
        }
        chain.doFilter(request, response);
        // Bug fixed: every login counted, so a class behind one campus NAT logging in at the start
        // of a lab hit the limit together. Fix: only a wrong password keeps its failed-attempt
        // count (the looser all-attempts count always stays). By the time doFilter returns,
        // the controller (or GlobalExceptionHandler) has set the status. A wrong password is 401 on
        // login and 400 INVALID_CURRENT_PASSWORD on a password change (any 400 counts there: a
        // rejected new password costs no BCrypt, so counting it too is harmless).
        int wrongPassword =
                endpoint.equals("login") ? HttpServletResponse.SC_UNAUTHORIZED : HttpServletResponse.SC_BAD_REQUEST;
        if (!everyAttemptCounts && response.getStatus() != wrongPassword) {
            limiter.passwordCheckSucceeded(endpoint, client, attempt.time());
        }
    }

    // The counted endpoints, by name (AuthRateLimiter's keys); null = not limited.
    private static String endpointOf(HttpServletRequest request) {
        if (LOGIN.matches(request)) {
            return "login";
        }
        if (CHANGE_PASSWORD.matches(request)) {
            return "password-change";
        }
        if (FORGOT_PASSWORD.matches(request)) {
            return "forgot-password";
        }
        if (RESET_PASSWORD.matches(request)) {
            return "reset-password";
        }
        return REGISTER.matches(request) ? "register" : null;
    }

    // Who is calling. On AWS every request reaches Spring through CloudFront, so getRemoteAddr() is
    // a CloudFront server shared by many students. CloudFront adds the real client IP as the LAST
    // entry of X-Forwarded-For; the entries before it are whatever the client sent and can be
    // faked, so only the last one counts.
    // Not server.forward-headers-strategy: Tomcat trusts that header only from private IPs, and
    // CloudFront's are public, so it would change nothing.
    String clientOf(HttpServletRequest request) {
        String ip = request.getRemoteAddr();
        // Bug fixed: getHeader() returns only the FIRST X-Forwarded-For line, so a client that sent
        // its own extra line could pick any IP and dodge the limit. Fix: take the last line, the one
        // closest to us, and in it the last comma entry.
        List<String> forwardedFor = Collections.list(request.getHeaders("X-Forwarded-For"));
        if (properties.isTrustForwardedFor() && fromOurCloudFront(request) && !forwardedFor.isEmpty()) {
            String lastLine = forwardedFor.getLast();
            ip = lastLine.substring(lastLine.lastIndexOf(',') + 1).trim();
        }
        return networkOf(ip);
    }

    // Bug fixed (#388 follow-up): infra/security_groups.tf opens port 8080 to CloudFront's global
    // origin-facing prefix list, i.e. to EVERY CloudFront distribution, not only ours. Someone could
    // put their own distribution in front of our server, write any "last" X-Forwarded-For entry
    // they like and so get a fresh limit on every try, or use up a real student's. Fix: our
    // distribution adds a secret X-Origin-Verify header (infra/cdn.tf) that no other one knows;
    // CloudFront overwrites a header of that name sent by the browser, so it can't be smuggled in.
    // Without it, the client is getRemoteAddr(), the CloudFront server, like any direct caller.
    // Not a 403: a missing env var, a secret rotation or CloudFront still rolling out would then
    // lock everyone out of login; counting by the CloudFront server IP is enough.
    // MessageDigest.isEqual takes the same time however many characters match (for values of the
    // same length; ours is always 64), so the secret can't be guessed one character at a time by
    // timing the answers. The value is never logged.
    private boolean fromOurCloudFront(HttpServletRequest request) {
        String secret = properties.getOriginVerifySecret();
        if (secret == null || secret.isBlank()) {
            return true; // locally, or on AWS before the infra change is applied: as in #388
        }
        byte[] expected = secret.getBytes(StandardCharsets.UTF_8);
        // Every line, not only the first: even if a browser's own line ever got through next to
        // ours, it couldn't hide the real one.
        for (String sent : Collections.list(request.getHeaders("X-Origin-Verify"))) {
            if (MessageDigest.isEqual(expected, sent.getBytes(StandardCharsets.UTF_8))) {
                return true;
            }
        }
        return false;
    }

    // IPv6 (CloudFront has it on): one home or phone network gets a whole /64 block, billions of
    // addresses, so a client could use a new one for every attempt. The /64 (first 8 bytes) counts
    // as one client. ofLiteral only parses, it never does a DNS lookup on a header value.
    static String networkOf(String ip) {
        if (ip == null) {
            return "invalid";
        }
        try {
            InetAddress address = InetAddress.ofLiteral(ip);
            if (address instanceof Inet6Address) {
                return HexFormat.of().formatHex(address.getAddress(), 0, 8) + "/64";
            }
            return address.getHostAddress();
        } catch (IllegalArgumentException e) {
            // Not an IP at all: all such callers share one entry, so junk can't fill the memory cap.
            return "invalid";
        }
    }
}
