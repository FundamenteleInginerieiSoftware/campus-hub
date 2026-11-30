package com.campus.user.repository;

import com.campus.user.domain.PasswordResetToken;
import jakarta.persistence.LockModeType;
import java.time.LocalDateTime;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, Long> {

    // Reset, step 1, before BCrypt: whose link is it, if it can still be used? A used or expired link
    // stops here like an unknown one, so dead links cost no BCrypt and answer just as fast as junk.
    // A plain value (no managed entity), so the locked read in step 2 really goes to the database.
    // Step 2 checks again under the lock: the link may get used or expire between the two.
    @Query("select t.userId from PasswordResetToken t"
            + " where t.tokenHash = :tokenHash and t.usedAt is null and t.expiresAt > :now")
    Optional<Long> findUsableUserIdByTokenHash(@Param("tokenHash") String tokenHash, @Param("now") LocalDateTime now);

    // Reset, step 2, after the user's row is locked: the link itself, locked until commit.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from PasswordResetToken t where t.tokenHash = :tokenHash")
    Optional<PasswordResetToken> findByTokenHashForUpdate(@Param("tokenHash") String tokenHash);

    // The per-user e-mail caps (PasswordResetService.requestReset): links created after "since".
    long countByUserIdAndCreatedAtAfter(Long userId, LocalDateTime since);

    // A new link, or a reset, makes every older unused link of the user useless.
    @Modifying
    @Query("update PasswordResetToken t set t.usedAt = :now where t.userId = :userId and t.usedAt is null")
    int markUnusedAsUsed(@Param("userId") Long userId, @Param("now") LocalDateTime now);
}
