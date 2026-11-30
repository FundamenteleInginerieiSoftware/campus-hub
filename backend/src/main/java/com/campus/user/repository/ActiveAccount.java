package com.campus.user.repository;

import com.campus.user.api.Role;

/**
 * The two columns SecurityConfig's per-request account check needs, read in one query
 * ({@link UserRepository#findActiveAccountById}). Internal to the user module.
 */
public record ActiveAccount(Role role, int tokenVersion) {}
