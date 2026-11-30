package com.campus.user.web;

import jakarta.validation.constraints.NotNull;

/**
 * Body of PATCH /api/v1/users/me/settings. {@code Boolean}, not {@code boolean}: a missing field
 * must be a 400 {@code VALIDATION_FAILED}, not a silent {@code false} that turns e-mails off.
 */
public record UpdateUserSettingsRequest(@NotNull Boolean emailNotifications) {}
