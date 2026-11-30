package com.campus.user.web;

import com.campus.user.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Needs a token: SecurityConfig's /api/v1/** rule answers 401 before this controller is reached. */
@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
@Tag(name = "Users", description = "The logged-in user's own account")
public class UserController {

    private final UserService userService;

    @GetMapping("/me")
    @Operation(summary = "The account of the token's user")
    @ApiResponse(responseCode = "200", description = "The logged-in user")
    public UserResponse me() {
        return userService.me();
    }

    @PatchMapping("/me")
    @Operation(
            summary = "Change the logged-in user's full name",
            description = "The name is trimmed. A real change writes a USER_PROFILE_UPDATED audit entry;"
                    + " sending the same name again changes nothing.")
    @ApiResponse(responseCode = "200", description = "The account with the new name")
    @ApiResponse(responseCode = "400", description = "fullName missing, blank or longer than 100 (VALIDATION_FAILED)")
    @ApiResponse(responseCode = "401", description = "Missing or invalid token (UNAUTHORIZED)")
    public UserResponse updateProfile(@Valid @RequestBody UpdateProfileRequest request) {
        return userService.updateMyProfile(request);
    }

    @PutMapping("/me/password")
    @Operation(
            summary = "Change the logged-in user's password",
            description = "Verifies the current password, updates the hash, and writes a USER_PASSWORD_CHANGED audit"
                    + " entry. Every token issued before the change stops working (401 UNAUTHORIZED), including"
                    + " this request's own token, so the response carries a fresh one: same body as login.")
    @ApiResponse(responseCode = "200", description = "Password changed; a new token for this session")
    @ApiResponse(
            responseCode = "400",
            description =
                    "Missing fields, new password outside 8–72 characters or over 72 UTF-8 bytes (VALIDATION_FAILED),"
                            + " or wrong current password (INVALID_CURRENT_PASSWORD)")
    @ApiResponse(responseCode = "401", description = "Missing or invalid token (UNAUTHORIZED)")
    @ApiResponse(responseCode = "409", description = "New password matches the current password (PASSWORD_UNCHANGED)")
    public LoginResponse changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        return userService.changePassword(request);
    }

    @GetMapping("/me/settings")
    @Operation(summary = "The logged-in user's settings")
    @ApiResponse(responseCode = "200", description = "The current settings")
    @ApiResponse(responseCode = "401", description = "Missing or invalid token (UNAUTHORIZED)")
    public UserSettingsResponse settings() {
        return userService.mySettings();
    }

    @PatchMapping("/me/settings")
    @Operation(
            summary = "Turn e-mail notifications on or off",
            description =
                    "Live notifications in the browser are not affected. A real change writes a USER_SETTINGS_CHANGED audit entry.")
    @ApiResponse(responseCode = "200", description = "The new settings")
    @ApiResponse(responseCode = "400", description = "emailNotifications missing or not a boolean (VALIDATION_FAILED)")
    @ApiResponse(responseCode = "401", description = "Missing or invalid token (UNAUTHORIZED)")
    public UserSettingsResponse updateSettings(@Valid @RequestBody UpdateUserSettingsRequest request) {
        return userService.updateMySettings(request);
    }
}
