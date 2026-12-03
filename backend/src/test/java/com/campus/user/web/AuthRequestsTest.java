package com.campus.user.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.campus.user.api.Role;
import com.campus.user.domain.User;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.time.LocalDateTime;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** Plain unit test, no Spring: checks the validation rules of api-contract §3 on the records. */
class AuthRequestsTest {

    private final Validator validator =
            Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void acceptsAValidRegistration() {
        RegisterRequest request = new RegisterRequest("ana@campus.test", "password1", "Ana Pop");

        assertThat(validator.validate(request)).isEmpty();
    }

    @Test
    void trimsEmailAndNameButNotThePassword() {
        RegisterRequest request = new RegisterRequest(" ana@campus.test ", " password1 ", "  Ana Pop ");

        assertThat(request.email()).isEqualTo("ana@campus.test");
        assertThat(request.fullName()).isEqualTo("Ana Pop");
        assertThat(request.password()).isEqualTo(" password1 ");
        assertThat(validator.validate(request)).isEmpty();
    }

    @Test
    void rejectsBadEmailShortPasswordAndBlankName() {
        RegisterRequest request = new RegisterRequest("not-an-email", "short", " ");

        assertThat(invalidFields(validator.validate(request)))
                .containsExactlyInAnyOrder("email", "password", "fullName");
    }

    @Test
    void rejectsPasswordLongerThan72Characters() {
        RegisterRequest request = new RegisterRequest("ana@campus.test", "a".repeat(73), "Ana Pop");

        // 73 ASCII letters are also 73 bytes, so the byte check fails too.
        assertThat(invalidFields(validator.validate(request)))
                .containsExactlyInAnyOrder("password", "passwordWithinBcryptLimit");
    }

    @Test
    void rejectsPasswordLongerThan72BytesEvenIfShortInCharacters() {
        // 40 characters pass @Size, but "ș" takes 2 bytes in UTF-8: 80 bytes, too long for BCrypt.
        RegisterRequest tooLong = new RegisterRequest("ana@campus.test", "ș".repeat(40), "Ana Pop");
        RegisterRequest exactly72Bytes = new RegisterRequest("ana@campus.test", "ș".repeat(36), "Ana Pop");

        assertThat(invalidFields(validator.validate(tooLong))).containsExactly("passwordWithinBcryptLimit");
        assertThat(validator.validate(exactly72Bytes)).isEmpty();
    }

    @Test
    void loginOnlyRequiresBothFields() {
        assertThat(validator.validate(new LoginRequest("anything", "x"))).isEmpty();
        assertThat(invalidFields(validator.validate(new LoginRequest("", ""))))
                .containsExactlyInAnyOrder("email", "password");
    }

    @Test
    void forgotPasswordTrimsEmailAndHandlesNullEmail() {
        ForgotPasswordRequest trimmed = new ForgotPasswordRequest(" ana@campus.test ");
        ForgotPasswordRequest nullEmail = new ForgotPasswordRequest(null);

        assertThat(trimmed.email())
                .as("surrounding spaces are trimmed before @Email validation; see ForgotPasswordRequest")
                .isEqualTo("ana@campus.test");
        assertThat(validator.validate(trimmed))
                .as("trimmed valid email must pass validation; see ForgotPasswordRequest")
                .isEmpty();
        assertThat(nullEmail.email())
                .as("null email stays null without NullPointerException; see ForgotPasswordRequest")
                .isNull();
        assertThat(invalidFields(validator.validate(nullEmail)))
                .as("null email fails @NotBlank; see ForgotPasswordRequest")
                .containsExactly("email");
    }

    @Test
    void resetPasswordValidatesTokenBoundsAndNullPassword() {
        assertThat(validator.validate(new ResetPasswordRequest("a".repeat(128), "newpass123")))
                .as("128-character token is at the @Size(max=128) limit and must pass; see ResetPasswordRequest")
                .isEmpty();
        assertThat(invalidFields(validator.validate(new ResetPasswordRequest("   ", "newpass123"))))
                .as("blank token fails @NotBlank; see ResetPasswordRequest")
                .containsExactly("token");
        assertThat(invalidFields(validator.validate(new ResetPasswordRequest(null, "newpass123"))))
                .as("null token fails @NotBlank; see ResetPasswordRequest")
                .containsExactly("token");
        assertThat(invalidFields(validator.validate(new ResetPasswordRequest("a".repeat(129), "newpass123"))))
                .as("token over 128 characters fails @Size(max=128); see ResetPasswordRequest")
                .containsExactly("token");
        // null password must pass isNewPasswordWithinBcryptLimit() so only @NotBlank reports newPassword.
        ResetPasswordRequest nullPassword = new ResetPasswordRequest("valid-token", null);
        assertThat(nullPassword.isNewPasswordWithinBcryptLimit())
                .as("null password is handled by @NotBlank, not the BCrypt byte check; see ResetPasswordRequest")
                .isTrue();
        assertThat(invalidFields(validator.validate(nullPassword)))
                .as("null password fails only newPassword @NotBlank; see ResetPasswordRequest")
                .containsExactly("newPassword");
    }

    @Test
    void resetPasswordEnforces72ByteUtf8BcryptLimit() {
        ResetPasswordRequest exactUtf8 = new ResetPasswordRequest("valid-token", "ș".repeat(36));
        ResetPasswordRequest exactAscii = new ResetPasswordRequest("valid-token", "a".repeat(72));
        ResetPasswordRequest over72Ascii = new ResetPasswordRequest("valid-token", "a".repeat(73));
        ResetPasswordRequest over72Utf8 = new ResetPasswordRequest("valid-token", "ș".repeat(37));

        assertThat(validator.validate(exactUtf8))
                .as(
                        "36 x 'ș' = 72 UTF-8 bytes is within BCrypt limit; see ResetPasswordRequest.isNewPasswordWithinBcryptLimit")
                .isEmpty();
        assertThat(validator.validate(exactAscii))
                .as("72 ASCII bytes is within BCrypt limit; see ResetPasswordRequest.isNewPasswordWithinBcryptLimit")
                .isEmpty();
        assertThat(invalidFields(validator.validate(over72Ascii)))
                .as("73 ASCII bytes fails both @Size and the BCrypt byte limit; see ResetPasswordRequest")
                .containsExactlyInAnyOrder("newPassword", "newPasswordWithinBcryptLimit");
        assertThat(invalidFields(validator.validate(over72Utf8)))
                .as(
                        "37 x 'ș' = 74 UTF-8 bytes fails only the BCrypt byte limit; see ResetPasswordRequest.isNewPasswordWithinBcryptLimit")
                .containsExactly("newPasswordWithinBcryptLimit");
    }

    @Test
    void userResponseNeverContainsThePasswordHash() {
        User user = new User(
                "Ana@Campus.test", "{bcrypt}hash", "Ana Pop", Role.STUDENT, LocalDateTime.of(2026, 10, 21, 12, 0));

        UserResponse response = UserResponse.from(user);

        assertThat(response)
                .isEqualTo(new UserResponse(
                        null, "ana@campus.test", "Ana Pop", Role.STUDENT, LocalDateTime.of(2026, 10, 21, 12, 0)));
    }

    private static <T> Set<String> invalidFields(Set<ConstraintViolation<T>> violations) {
        return violations.stream().map(v -> v.getPropertyPath().toString()).collect(Collectors.toSet());
    }
}
