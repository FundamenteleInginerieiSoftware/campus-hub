package com.campus.user.web;

import com.campus.user.service.PasswordRules;
import com.fasterxml.jackson.annotation.JsonIgnore;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Body of POST /api/v1/auth/reset-password. {@code token} is the {@code ?token=} of the e-mailed link
 * (43 characters; 128 is only a cap so nobody makes us hash megabytes). The new password follows
 * the same rules as {@link RegisterRequest} and {@link ChangePasswordRequest}, and is not trimmed.
 */
public record ResetPasswordRequest(
        @Schema(example = "q3Zt0b6m3x1rM2kH4cJ9pW8vY7uT5sR0aB1cD2eF3gH") @NotBlank @Size(max = 128)
        String token,

        @Schema(example = "newpass123") @NotBlank @Size(min = 8, max = PasswordRules.MAX_BCRYPT_BYTES)
        String newPassword) {

    // @Size counts characters, BCrypt bytes: 40 x "ș" is 80 bytes. Same check as ChangePasswordRequest.
    @JsonIgnore
    @AssertTrue(message = "must be at most 72 bytes (letters like ș count twice)")
    public boolean isNewPasswordWithinBcryptLimit() {
        return newPassword == null || PasswordRules.fitsBcrypt(newPassword);
    }
}
