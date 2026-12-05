package com.campus.user.service;

import com.campus.common.error.ConflictException;
import com.campus.common.error.UnauthorizedException;
import com.campus.user.api.Role;
import com.campus.user.domain.User;
import com.campus.user.repository.UserRepository;
import com.campus.user.web.LoginRequest;
import com.campus.user.web.LoginResponse;
import com.campus.user.web.RegisterRequest;
import com.campus.user.web.UserResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Register and login (docs/api-contract.md section 3). */
@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtEncoder jwtEncoder;
    private final TransactionTemplate transaction;
    private final Clock clock;
    private final Duration tokenLifetime;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtEncoder jwtEncoder,
            TransactionTemplate transaction,
            Clock clock,
            @Value("${app.jwt.expiration}") Duration tokenLifetime) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtEncoder = jwtEncoder;
        this.transaction = transaction;
        this.clock = clock;
        this.tokenLifetime = tokenLifetime;
    }

    /** Creates a STUDENT account. Throws 409 EMAIL_TAKEN if the email is already used, whatever the letter case. */
    // Bug fixed: @Transactional on register() held a Hikari DB connection open across ~100 ms BCrypt
    // hashing (after existsByEmailIgnoreCase borrowed a connection), unlike login/changePassword/resetPassword.
    // Fix: run the pre-check and BCrypt outside any transaction and wrap only saveAndFlush in TransactionTemplate.
    public UserResponse register(RegisterRequest request) {
        if (userRepository.existsByEmailIgnoreCase(request.email())) {
            throw emailTaken();
        }
        // Only the BCrypt hash is stored, never the password itself.
        User user = new User(
                request.email(),
                passwordEncoder.encode(request.password()),
                request.fullName(),
                Role.STUDENT,
                LocalDateTime.now(clock));
        try {
            // saveAndFlush sends the INSERT now, so a duplicate fails inside this try.
            return transaction.execute(status -> UserResponse.from(userRepository.saveAndFlush(user)));
        } catch (DataIntegrityViolationException e) {
            // Two registrations with the same email at the same moment both pass the check above;
            // the UNIQUE column stops the second one, and it gets the same 409 instead of a 500.
            // (The only other rules on the table, NOT NULL and lengths, are checked by validation first.)
            throw emailTaken();
        }
    }

    /**
     * Checks email + password and hands out a signed token. Unknown email, wrong password and a
     * disabled account all get the same 401, so nobody can find out which emails have an account.
     */
    // An unknown email skips the BCrypt check, so it answers a bit faster. That reveals nothing new:
    // register's 409 EMAIL_TAKEN already tells anyone whether an email has an account.
    //
    // Bug fixed: BCrypt only reads the first 72 bytes of a password, so a longer one was cut silently:
    // the real 72-byte password plus any tail logged in.
    // Fix: register never stores a password over 72 bytes, so a longer one can't be right. It gets the same
    // 401 as a wrong password, without calling BCrypt.
    //
    // No @Transactional here on purpose: it kept a database connection open during the slow BCrypt check.
    // login only reads, through one repository call (which runs in its own read-only transaction), and
    // builds the response from plain columns (no lazy fields), so it needs no transaction around it.
    //
    // The hash it checks and the token version it signs come from that same single row read. A login
    // that raced a password change and matched the OLD hash therefore also signs the OLD version, and
    // its token stops working as soon as the change commits.
    public LoginResponse login(LoginRequest request) {
        User user = userRepository
                .findByEmailIgnoreCase(request.email().trim())
                .filter(User::isEnabled)
                .filter(found -> PasswordRules.fitsBcrypt(request.password())
                        && passwordEncoder.matches(request.password(), found.getPasswordHash()))
                .orElseThrow(() -> new UnauthorizedException("INVALID_CREDENTIALS", "Wrong email or password"));
        return loginResponse(user);
    }

    // The login answer for a user whose credentials were already checked. Also used by
    // UserService.changePassword to hand out a fresh token after the old ones were revoked.
    // Public on purpose: AuthService is a Spring proxy (@Transactional on register), and a non-public
    // method called through a proxy may run on the proxy object itself, whose fields are all null.
    public LoginResponse loginResponse(User user) {
        return new LoginResponse(createToken(user), tokenLifetime.toSeconds(), UserResponse.from(user));
    }

    // The claims are part of the contract: Stefania's CurrentUser reads "sub", the decoder rejects
    // the token once "exp" has passed, and SecurityConfig rejects it once "ver" differs from the
    // user's token version (raised by every password change). Since #117 SecurityConfig takes the
    // role from the database on every request, not from "roles"; the claim stays because
    // docs/api-contract.md section 3 lists it.
    private String createToken(User user) {
        Instant now = clock.instant();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .subject(user.getId().toString())
                .claim("email", user.getEmail())
                .claim("roles", List.of(user.getRole().name()))
                .claim("ver", user.getTokenVersion()) // SecurityConfig.tokenVersion reads it back
                .issuedAt(now)
                .expiresAt(now.plus(tokenLifetime))
                .build();
        // HS256: the only algorithm the decoder in SecurityConfig accepts.
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }

    private static ConflictException emailTaken() {
        return new ConflictException("EMAIL_TAKEN", "An account with this email already exists");
    }
}
