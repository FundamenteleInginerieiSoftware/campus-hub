package com.campus.user.web;

/** The logged-in user's own settings (GET and PATCH /api/v1/users/me/settings). */
public record UserSettingsResponse(boolean emailNotifications) {}
