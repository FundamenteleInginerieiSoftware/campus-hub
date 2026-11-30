package com.campus.user.repository;

import com.campus.user.api.Role;
import com.campus.user.domain.User;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

// Spring Data writes the SQL from the method names. IgnoreCase means a login typed as
// "Student1@Campus.test" still finds the stored "student1@campus.test".
public interface UserRepository extends JpaRepository<User, Long> {

    // Login: find the account to check its password.
    Optional<User> findByEmailIgnoreCase(String email);

    // Register: refuse an email that is already taken (409 EMAIL_TAKEN).
    boolean existsByEmailIgnoreCase(String email);

    // Role of an enabled user, empty if disabled or missing. A scalar query always goes to the
    // database (scalar results never come from the persistence context), unlike
    // findById, which returns the copy the caller's transaction already loaded.
    @Query("select u.role from User u where u.id = :id and u.enabled = true")
    Optional<Role> findActiveRoleById(@Param("id") Long id);

    // Same lookup as findActiveRoleById, plus the token version, in the same single query: SecurityConfig
    // runs it on every request with a token. Selected columns (not the entity) come straight from the
    // database, so a password change or a disable is seen at once.
    @Query("select new com.campus.user.repository.ActiveAccount(u.role, u.tokenVersion)"
            + " from User u where u.id = :id and u.enabled = true")
    Optional<ActiveAccount> findActiveAccountById(@Param("id") Long id);

    // Password change, step 1: only the hash, as a plain value (no managed entity), so BCrypt can
    // check it with no transaction and no lock held.
    @Query("select u.passwordHash from User u where u.id = :id")
    Optional<String> findPasswordHashById(@Param("id") Long id);

    // Every write to a user row (password change step 2, e-mail settings): a row lock held until the
    // change commits (PostgreSQL: FOR NO KEY UPDATE, so inserts that only reference the user, like a
    // booking, are not blocked). Stefania's disable, enable
    // and role change take the same lock (AdminUserRepository.findByIdForUpdate), so they wait for each
    // other instead of one overwriting the other.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") Long id);

    // Forgot password (PasswordResetService.requestReset): the account by e-mail, locked like above, so
    // two requests for the same account at once queue and the "one e-mail a minute" check holds.
    // Emails are stored lowercase (User's constructor), so the caller passes a lowercased value.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.email = :email")
    Optional<User> findByEmailForUpdate(@Param("email") String email);
}
