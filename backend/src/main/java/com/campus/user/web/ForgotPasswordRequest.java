package com.campus.user.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Body of POST /api/v1/auth/forgot-password. Same e-mail rules as {@link RegisterRequest}. */
public record ForgotPasswordRequest(
        @Schema(example = "student1@campus.test") @NotBlank @Email @Size(max = 255)
        String email) {

    // Trimmed before validation, like RegisterRequest (#165): a space from a phone keyboard is not an error.
    public ForgotPasswordRequest {
        email = email == null ? null : email.trim();
    }
}
