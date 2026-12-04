package com.campus.user.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class PasswordRulesTest {

    @Test
    void nullPasswordDoesNotFit() {
        assertThat(PasswordRules.fitsBcrypt(null))
                .as("null password: must not fit and must not throw; see PasswordRules.fitsBcrypt")
                .isFalse();
    }

    @Test
    void acceptsExactly72AsciiBytes() {
        assertThat(PasswordRules.fitsBcrypt("a".repeat(72)))
                .as("72 ASCII bytes is BCrypt's limit and must be accepted; see PasswordRules.fitsBcrypt")
                .isTrue();
    }

    @Test
    void rejects73AsciiBytes() {
        assertThat(PasswordRules.fitsBcrypt("a".repeat(73)))
                .as("73 ASCII bytes is over BCrypt's 72-byte limit; see PasswordRules.fitsBcrypt")
                .isFalse();
    }

    @Test
    void countsMultibyteLettersAsTwoBytes() {
        String fits = "ș".repeat(36);
        String tooLong = "ș".repeat(37);
        assertThat(fits.getBytes(StandardCharsets.UTF_8)).hasSize(72);

        assertThat(PasswordRules.fitsBcrypt(fits))
                .as("36 x \"ș\" = 72 UTF-8 bytes must be accepted; see PasswordRules.fitsBcrypt")
                .isTrue();
        assertThat(PasswordRules.fitsBcrypt(tooLong))
                .as("37 x \"ș\" = 74 UTF-8 bytes (only 37 characters) must be rejected; see PasswordRules.fitsBcrypt")
                .isFalse();
    }
}
