package com.campus.user.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Body of PATCH /api/v1/users/me. Only the name can be changed here: the e-mail is the login, the
 * role is an admin decision, and the id always comes from the token.
 */
public record UpdateProfileRequest(
        // 100 = users.full_name VARCHAR(100), the same limit as RegisterRequest.
        @Schema(example = "Ana Popescu") @NotBlank @Size(max = 100)
        String fullName) {

    // Same idea as RegisterRequest: Jackson builds the record through this constructor, so the
    // validation rules see the trimmed value and "   " is blank (400), not a name of spaces.
    public UpdateProfileRequest {
        fullName = fullName == null ? null : fullName.trim();
    }
}
