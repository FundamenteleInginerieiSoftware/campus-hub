package com.campus.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.util.HexFormat;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpMethod;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Answers 429 to a client that calls {@code POST /api/v1/auth/login} or {@code /register} too
 * often, so passwords can't be guessed at full speed and accounts can't be created in bulk. Every
 * other request passes through untouched. SecurityConfig adds it to its filter chain.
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
        boolean login = LOGIN.matches(request);
        if (!properties.isEnabled() || !(login || REGISTER.matches(request))) {
            chain.doFilter(request, response);
            return;
        }
        String client = clientOf(request);
        long waitSeconds = login ? limiter.tryLogin(client) : limiter.tryRegister(client);
        if (waitSeconds > 0) {
            log.warn("Auth rate limit hit on {}, retry after {} s", request.getRequestURI(), waitSeconds);
            errors.writeTooManyRequests(request, response, waitSeconds);
            return;
        }
        chain.doFilter(request, response);
    }

    // Who is calling. On AWS every request reaches Spring from CloudFront (infra/security_groups.tf
    // lets only CloudFront in on port 8080), so getRemoteAddr() is a CloudFront server shared by
    // many students. CloudFront adds the real client IP as the LAST entry of X-Forwarded-For; the
    // entries before it are whatever the client sent and can be faked, so only the last one counts.
    // Not server.forward-headers-strategy: Tomcat trusts that header only from private IPs, and
    // CloudFront's are public, so it would change nothing.
    String clientOf(HttpServletRequest request) {
        String ip = request.getRemoteAddr();
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (properties.isTrustForwardedFor() && forwardedFor != null) {
            ip = forwardedFor.substring(forwardedFor.lastIndexOf(',') + 1).trim();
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
