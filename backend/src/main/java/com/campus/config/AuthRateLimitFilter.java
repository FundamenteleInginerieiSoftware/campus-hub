package com.campus.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.Inet6Address;
import java.net.InetAddress;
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
 * /api/v1/users/me/password}, calls either of them or {@code /register} too often, so passwords
 * can't be guessed at full speed, BCrypt can't be kept busy and accounts can't be created in bulk.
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
        boolean register = endpoint.equals("register");
        AuthRateLimiter.Attempt attempt =
                register ? limiter.tryRegister(client) : limiter.tryPasswordCheck(endpoint, client);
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
        if (!register && response.getStatus() != wrongPassword) {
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
        return REGISTER.matches(request) ? "register" : null;
    }

    // Who is calling. On AWS every request reaches Spring through CloudFront: infra/security_groups.tf
    // opens port 8080 only to CloudFront's global origin-facing prefix list, i.e. to any CloudFront
    // distribution, not only ours (a secret origin header that proves "our" distribution is a
    // planned follow-up in infra). So getRemoteAddr() is a CloudFront server shared by many
    // students. CloudFront adds the real client IP as the LAST entry of X-Forwarded-For; the entries
    // before it are whatever the client sent and can be faked, so only the last one counts.
    // Not server.forward-headers-strategy: Tomcat trusts that header only from private IPs, and
    // CloudFront's are public, so it would change nothing.
    String clientOf(HttpServletRequest request) {
        String ip = request.getRemoteAddr();
        // Bug fixed: getHeader() returns only the FIRST X-Forwarded-For line, so a client that sent
        // its own extra line could pick any IP and dodge the limit. Fix: take the last line, the one
        // closest to us, and in it the last comma entry.
        List<String> forwardedFor = Collections.list(request.getHeaders("X-Forwarded-For"));
        if (properties.isTrustForwardedFor() && !forwardedFor.isEmpty()) {
            String lastLine = forwardedFor.getLast();
            ip = lastLine.substring(lastLine.lastIndexOf(',') + 1).trim();
        }
        return networkOf(ip);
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
