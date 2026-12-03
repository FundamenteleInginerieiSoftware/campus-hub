package com.campus.user.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.campus.user.api.Role;
import com.campus.user.domain.User;
import jakarta.persistence.EntityManager;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.dao.DataIntegrityViolationException;

// Runs Flyway against the local campus_test database, so a mismatch between the migration and the
// entity fails here. Each test is rolled back afterwards.
@DataJpaTest
class UserRepositoryTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 10, 21, 15, 0);

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EntityManager entityManager;

    // #408: the entity field and the users.email_notifications column agree, and the value survives a reload.
    @Test
    void emailNotificationsDefaultsToTrueAndIsStored() {
        User user = userRepository.save(new User("opt@campus.test", "{bcrypt}hash", "Opt", Role.STUDENT, NOW));
        user.setEmailNotifications(false);
        entityManager.flush();
        entityManager.clear();

        assertThat(userRepository.findById(user.getId()).orElseThrow().isEmailNotifications())
                .as("emailNotifications=false must be written to users.email_notifications; see User")
                .isFalse();
    }

    @Test
    void findsUserByEmailIgnoringCase() {
        userRepository.save(new User(" Student1@Campus.test ", "{bcrypt}hash", "Student One", Role.STUDENT, NOW));

        assertThat(userRepository.findByEmailIgnoreCase("STUDENT1@campus.test"))
                .get()
                .extracting(User::getEmail)
                .isEqualTo("student1@campus.test");
        assertThat(userRepository.existsByEmailIgnoreCase("student1@campus.test"))
                .isTrue();
    }

    @Test
    void rejectsSameEmailWithDifferentCase() {
        userRepository.saveAndFlush(new User("ana@campus.test", "{bcrypt}hash", "Ana", Role.STUDENT, NOW));

        // saveAndFlush sends the INSERT now, so the UNIQUE constraint fires inside the test.
        assertThatThrownBy(() -> userRepository.saveAndFlush(
                        new User("ANA@campus.test", "{bcrypt}hash", "Ana Two", Role.STUDENT, NOW)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void storesCreatedAtInWholeSecondsSoTheSavedAndReloadedUserAgree() {
        // A real clock gives nanoseconds; PostgreSQL TIMESTAMP keeps only microseconds (#134).
        LocalDateTime withNanos = LocalDateTime.of(2026, 11, 4, 22, 0, 5, 123_456_789);
        User saved = userRepository.saveAndFlush(
                new User("nano@campus.test", "{bcrypt}hash", "Nano", Role.STUDENT, withNanos));
        // clear() drops the cached entity, so findById really reads the row from the database.
        entityManager.clear();

        User reloaded = userRepository.findById(saved.getId()).orElseThrow();

        assertThat(saved.getCreatedAt()).isEqualTo(LocalDateTime.of(2026, 11, 4, 22, 0, 5));
        assertThat(reloaded.getCreatedAt()).isEqualTo(saved.getCreatedAt());
    }

    @Test
    void findActiveAccountAndRoleReturnActiveUserOnlyAndReflectTokenVersion() {
        User active = userRepository.saveAndFlush(
                new User("active-repo@campus.test", "{bcrypt}old", "Active User", Role.ADMIN, NOW));
        active.changePassword("{bcrypt}new");
        User disabled = userRepository.saveAndFlush(
                new User("disabled-repo@campus.test", "{bcrypt}hash", "Disabled User", Role.STUDENT, NOW));
        disabled.disable();
        entityManager.flush();
        entityManager.clear();

        assertThat(userRepository.findActiveAccountById(active.getId()))
                .as("enabled user returns role and updated tokenVersion; see UserRepository.findActiveAccountById")
                .contains(new ActiveAccount(Role.ADMIN, 1));
        assertThat(userRepository.findActiveAccountById(disabled.getId()))
                .as("disabled user returns empty; see UserRepository.findActiveAccountById")
                .isEmpty();
        assertThat(userRepository.findActiveAccountById(999_999_999L))
                .as("missing user returns empty; see UserRepository.findActiveAccountById")
                .isEmpty();

        assertThat(userRepository.findActiveRoleById(active.getId()))
                .as("enabled user returns role; see UserRepository.findActiveRoleById")
                .contains(Role.ADMIN);
        assertThat(userRepository.findActiveRoleById(disabled.getId()))
                .as("disabled user returns empty; see UserRepository.findActiveRoleById")
                .isEmpty();
        assertThat(userRepository.findActiveRoleById(999_999_999L))
                .as("missing user returns empty; see UserRepository.findActiveRoleById")
                .isEmpty();
    }

    @Test
    void findPasswordHashAndRowLockQueriesLoadUserOrReturnEmpty() {
        User saved = userRepository.saveAndFlush(
                new User("LockMe@Campus.test", "{bcrypt}stored-hash", "Locked User", Role.STUDENT, NOW));
        entityManager.clear();

        assertThat(userRepository.findPasswordHashById(saved.getId()))
                .as("returns stored password hash as scalar; see UserRepository.findPasswordHashById")
                .contains("{bcrypt}stored-hash");
        assertThat(userRepository.findPasswordHashById(999_999_999L))
                .as("missing user returns empty hash; see UserRepository.findPasswordHashById")
                .isEmpty();

        assertThat(userRepository.findByIdForUpdate(saved.getId()))
                .as("loads existing user under PESSIMISTIC_WRITE; see UserRepository.findByIdForUpdate")
                .get()
                .extracting(User::getEmail)
                .isEqualTo("lockme@campus.test");
        assertThat(userRepository.findByIdForUpdate(999_999_999L))
                .as("missing id returns empty; see UserRepository.findByIdForUpdate")
                .isEmpty();

        assertThat(userRepository.findByEmailForUpdate("lockme@campus.test"))
                .as("loads user by lowercased email under PESSIMISTIC_WRITE; see UserRepository.findByEmailForUpdate")
                .get()
                .extracting(User::getId)
                .isEqualTo(saved.getId());
        assertThat(userRepository.findByEmailForUpdate("nobody@campus.test"))
                .as("missing email returns empty; see UserRepository.findByEmailForUpdate")
                .isEmpty();
    }
}
