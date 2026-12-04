package com.campus.user.service;

import java.nio.charset.StandardCharsets;

/**
 * BCrypt's password limit, in one place. BCrypt reads only the first 72 bytes of a password, and
 * counts UTF-8 bytes, not characters: letters like "ș" take 2 bytes. Used by register, login, the
 * password change and reset requests, and AdminBootstrap.
 */
public final class PasswordRules {

    // public static final int: the web records use it inside @Size(max = ...), and an annotation
    // attribute only accepts a compile-time constant.
    public static final int MAX_BCRYPT_BYTES = 72;

    private PasswordRules() {}

    /** True when the password fits BCrypt's 72 UTF-8 bytes. A null password does not fit. */
    public static boolean fitsBcrypt(String password) {
        return password != null && password.getBytes(StandardCharsets.UTF_8).length <= MAX_BCRYPT_BYTES;
    }
}
