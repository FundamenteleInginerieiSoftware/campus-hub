package com.campus.user.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.campus.user.api.Role;
import com.campus.user.domain.PasswordResetToken;
import com.campus.user.domain.User;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;

// Runs Flyway against campus_test and rolls back each test: checks the JPQL queries, row locks,
// bulk update, boundary timestamps and ON DELETE CASCADE on password_reset_tokens.
@DataJpaTest
class PasswordResetTokenRepositoryTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-01T08:00:00Z"), ZoneId.of("Europe/Bucharest"));
    private static final LocalDateTime NOW = LocalDateTime.now(FIXED_CLOCK);
    private static final Duration LIFETIME = Duration.ofMinutes(30);

    @Autowired
    private PasswordResetTokenRepository tokenRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EntityManager entityManager;

    @Test
    void findUsableUserIdByTokenHashReturnsUserIdOnlyWhenUnusedAndNotExpired() {
        User user = saveUser("usable@campus.test");
        String validHash = hexHash('a');
        String expiredExactHash = hexHash('b');
        String usedHash = hexHash('c');

        // Valid: created 10 min ago, expires in 20 min (> NOW).
        tokenRepository.save(new PasswordResetToken(user.getId(), validHash, NOW.minusMinutes(10), LIFETIME));
        // Expired right at NOW: expiresAt == NOW must NOT match (expiresAt > :now).
        tokenRepository.save(new PasswordResetToken(user.getId(), expiredExactHash, NOW.minusMinutes(30), LIFETIME));
        // Already used: valid expiry, but usedAt is set.
        PasswordResetToken used =
                tokenRepository.save(new PasswordResetToken(user.getId(), usedHash, NOW.minusMinutes(5), LIFETIME));
        entityManager.flush();
        entityManager
                .createQuery("update PasswordResetToken t set t.usedAt = :usedAt where t.id = :id")
                .setParameter("usedAt", NOW.minusMinutes(1))
                .setParameter("id", used.getId())
                .executeUpdate();
        entityManager.clear();

        assertThat(tokenRepository.findUsableUserIdByTokenHash(validHash, NOW))
                .as(
                        "unused non-expired token must return its userId; see PasswordResetTokenRepository.findUsableUserIdByTokenHash")
                .contains(user.getId());
        assertThat(tokenRepository.findUsableUserIdByTokenHash(expiredExactHash, NOW))
                .as(
                        "token with expiresAt == now is expired and must return empty; see PasswordResetTokenRepository.findUsableUserIdByTokenHash")
                .isEmpty();
        assertThat(tokenRepository.findUsableUserIdByTokenHash(usedHash, NOW))
                .as(
                        "already-used token must return empty; see PasswordResetTokenRepository.findUsableUserIdByTokenHash")
                .isEmpty();
        assertThat(tokenRepository.findUsableUserIdByTokenHash(hexHash('z'), NOW))
                .as(
                        "unknown token hash must return empty; see PasswordResetTokenRepository.findUsableUserIdByTokenHash")
                .isEmpty();
    }

    @Test
    void markUnusedAsUsedOnlyMarksTargetUsersUnusedRows() {
        User target = saveUser("target@campus.test");
        User other = saveUser("other@campus.test");

        PasswordResetToken targetUnused = tokenRepository.save(
                new PasswordResetToken(target.getId(), hexHash('1'), NOW.minusMinutes(5), LIFETIME));
        PasswordResetToken targetAlreadyUsed = tokenRepository.save(
                new PasswordResetToken(target.getId(), hexHash('2'), NOW.minusMinutes(10), LIFETIME));
        PasswordResetToken otherUnused = tokenRepository.save(
                new PasswordResetToken(other.getId(), hexHash('3'), NOW.minusMinutes(5), LIFETIME));
        entityManager.flush();

        LocalDateTime earlierUsedAt = NOW.minusMinutes(3);
        entityManager
                .createQuery("update PasswordResetToken t set t.usedAt = :usedAt where t.id = :id")
                .setParameter("usedAt", earlierUsedAt)
                .setParameter("id", targetAlreadyUsed.getId())
                .executeUpdate();
        entityManager.clear();

        int updated = tokenRepository.markUnusedAsUsed(target.getId(), NOW);
        entityManager.flush();
        entityManager.clear();

        assertThat(updated)
                .as(
                        "only target user's single unused row should be updated; see PasswordResetTokenRepository.markUnusedAsUsed")
                .isEqualTo(1);
        assertThat(tokenRepository.findById(targetUnused.getId()).orElseThrow().getUsedAt())
                .as("target user's unused row gets usedAt = now; see PasswordResetTokenRepository.markUnusedAsUsed")
                .isEqualTo(NOW);
        assertThat(tokenRepository
                        .findById(targetAlreadyUsed.getId())
                        .orElseThrow()
                        .getUsedAt())
                .as(
                        "target user's already-used row keeps its original usedAt; see PasswordResetTokenRepository.markUnusedAsUsed")
                .isEqualTo(earlierUsedAt);
        assertThat(tokenRepository.findById(otherUnused.getId()).orElseThrow().getUsedAt())
                .as(
                        "another user's unused row must remain untouched; see PasswordResetTokenRepository.markUnusedAsUsed")
                .isNull();
    }

    @Test
    void countByUserIdAndCreatedAtAfterCountsStrictlyAfterSinceForTargetUser() {
        User target = saveUser("count-target@campus.test");
        User other = saveUser("count-other@campus.test");
        LocalDateTime cutoff = NOW.minusMinutes(1);

        // Strictly before, equal to cutoff, and strictly after cutoff.
        tokenRepository.save(new PasswordResetToken(target.getId(), hexHash('4'), cutoff.minusSeconds(1), LIFETIME));
        tokenRepository.save(new PasswordResetToken(target.getId(), hexHash('5'), cutoff, LIFETIME));
        tokenRepository.save(new PasswordResetToken(target.getId(), hexHash('6'), cutoff.plusSeconds(1), LIFETIME));
        tokenRepository.save(new PasswordResetToken(other.getId(), hexHash('7'), cutoff.plusSeconds(10), LIFETIME));
        entityManager.flush();
        entityManager.clear();

        assertThat(tokenRepository.countByUserIdAndCreatedAtAfter(target.getId(), cutoff))
                .as(
                        "only target user's rows with createdAt strictly after cutoff count; see PasswordResetTokenRepository.countByUserIdAndCreatedAtAfter")
                .isEqualTo(1L);
    }

    @Test
    void findByTokenHashForUpdateLoadsMatchingRowAndReturnsEmptyWhenMissing() {
        User user = saveUser("lock-token@campus.test");
        String hash = hexHash('8');
        tokenRepository.saveAndFlush(new PasswordResetToken(user.getId(), hash, NOW, LIFETIME));
        entityManager.clear();

        assertThat(tokenRepository.findByTokenHashForUpdate(hash))
                .as(
                        "existing token hash must be loaded under PESSIMISTIC_WRITE; see PasswordResetTokenRepository.findByTokenHashForUpdate")
                .get()
                .extracting(PasswordResetToken::getUserId)
                .isEqualTo(user.getId());
        assertThat(tokenRepository.findByTokenHashForUpdate(hexHash('9')))
                .as("unknown token hash returns empty; see PasswordResetTokenRepository.findByTokenHashForUpdate")
                .isEmpty();
    }

    @Test
    void deletingUserCascadesToPasswordResetTokens() {
        User user = saveUser("cascade@campus.test");
        String hash = hexHash('d');
        tokenRepository.saveAndFlush(new PasswordResetToken(user.getId(), hash, NOW, LIFETIME));
        entityManager.clear();

        entityManager
                .createNativeQuery("DELETE FROM users WHERE id = :id")
                .setParameter("id", user.getId())
                .executeUpdate();
        entityManager.flush();
        entityManager.clear();

        assertThat(tokenRepository.findByTokenHashForUpdate(hash))
                .as("deleting the owning user must delete its password_reset_tokens rows via ON DELETE CASCADE")
                .isEmpty();
    }

    private User saveUser(String email) {
        return userRepository.saveAndFlush(new User(email, "{bcrypt}hash", "Reset Repo", Role.STUDENT, NOW));
    }

    private static String hexHash(char c) {
        return String.valueOf(c).repeat(64);
    }
}
