package com.campus.user.web;

import com.campus.user.service.PasswordResetService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Forgot password (#430). Public like the rest of /api/v1/auth/**: SecurityConfig permits it and
 * ignores any token sent along; AuthRateLimitFilter limits both endpoints per client IP.
 */
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
@Tag(name = "Auth", description = "Register, log in and get a token")
public class PasswordResetController {

    private final PasswordResetService passwordResetService;

    @PostMapping("/forgot-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "E-mail a link to set a new password (valid 30 minutes, works once)")
    @ApiResponse(
            responseCode = "204",
            description = "Always, whether the e-mail has an account or not, so nobody can find out which do")
    @ApiResponse(responseCode = "400", description = "The e-mail is empty or malformed (VALIDATION_FAILED)")
    @ApiResponse(
            responseCode = "429",
            description = "Too many requests from this IP (RATE_LIMIT_EXCEEDED)",
            headers = @Header(name = "Retry-After", description = "Seconds to wait before trying again"))
    public void forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        passwordResetService.requestReset(request);
    }

    @PostMapping("/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Set a new password with the token from the e-mailed link; then log in")
    @ApiResponse(responseCode = "204", description = "Password changed; every older login token stops working")
    @ApiResponse(
            responseCode = "400",
            description = "The link is unknown, expired or already used (INVALID_RESET_TOKEN),"
                    + " or the new password breaks a rule (VALIDATION_FAILED)")
    @ApiResponse(
            responseCode = "429",
            description = "Too many attempts from this IP (RATE_LIMIT_EXCEEDED)",
            headers = @Header(name = "Retry-After", description = "Seconds to wait before trying again"))
    public void resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        passwordResetService.resetPassword(request);
    }
}
