package com.campus.reservation.repository;

import com.campus.reservation.domain.HoldStatus;
import com.campus.reservation.domain.ReservationHold;
import jakarta.persistence.LockModeType;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReservationHoldRepository extends JpaRepository<ReservationHold, Long> {

    interface HoldLockTarget {
        Long getAssetId();

        Long getUserId();
    }

    // Scalar lookup (does not load ReservationHold into L1 cache) so confirmHold can lock in global DAG order
    // (see ReservationServiceSupport), eliminating the Hold <-> Asset deadlock (#362 §1.2, #349).
    @Query("SELECT h.assetId AS assetId, h.userId AS userId FROM ReservationHold h WHERE h.id = :id")
    Optional<HoldLockTarget> findLockTargetById(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT h FROM ReservationHold h WHERE h.id = :id")
    Optional<ReservationHold> findByIdForUpdate(@Param("id") Long id);

    List<ReservationHold> findByUserIdAndStatusAndExpiresAtAfter(Long userId, HoldStatus status, LocalDateTime now);

    // Locks active own holds overlapping [startTime, endTime] in ascending id order (last in global DAG)
    // so concurrent releases wait instead of tripping @Version and partial-overlap holds confirm cleanly (#349, #362).
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
        SELECT h FROM ReservationHold h
        WHERE h.userId = :userId
          AND h.assetId IN :assetIds
          AND h.status = com.campus.reservation.domain.HoldStatus.ACTIVE
          AND h.expiresAt > :now
          AND h.startTime < :endTime
          AND h.endTime > :startTime
        ORDER BY h.id ASC
        """)
    List<ReservationHold> findActiveOverlappingForUserAndAssetsForUpdate(
            @Param("userId") Long userId,
            @Param("assetIds") Collection<Long> assetIds,
            @Param("startTime") LocalDateTime startTime,
            @Param("endTime") LocalDateTime endTime,
            @Param("now") LocalDateTime now);

    List<ReservationHold> findByAssetIdAndStatusAndExpiresAtAfter(Long assetId, HoldStatus status, LocalDateTime now);

    long countByUserIdAndStatusAndExpiresAtAfter(Long userId, HoldStatus status, LocalDateTime now);

    // Typed Long parameters (:excludeHoldId / :excludeUserId) keep NULL checks safe on PostgreSQL here
    // without needing dynamic Specifications.
    @Query("""
        SELECT COUNT(h) > 0 FROM ReservationHold h
        WHERE h.assetId = :assetId
          AND h.status = 'ACTIVE'
          AND h.expiresAt > :now
          AND (:excludeHoldId IS NULL OR h.id != :excludeHoldId)
          AND (:excludeUserId IS NULL OR h.userId != :excludeUserId)
          AND h.startTime < :endTime
          AND h.endTime > :startTime
    """)
    boolean existsActiveOverlap(
            @Param("assetId") Long assetId,
            @Param("startTime") LocalDateTime startTime,
            @Param("endTime") LocalDateTime endTime,
            @Param("now") LocalDateTime now,
            @Param("excludeHoldId") Long excludeHoldId,
            @Param("excludeUserId") Long excludeUserId);

    // Keep: typed Long :excludeUserId null check is safe on PostgreSQL (Hibernate binds BIGINT).
    @Query("""
        SELECT DISTINCT h.assetId FROM ReservationHold h
        WHERE h.status = 'ACTIVE'
          AND h.expiresAt > :now
          AND (:excludeUserId IS NULL OR h.userId != :excludeUserId)
          AND h.startTime < :endTime
          AND h.endTime > :startTime
    """)
    List<Long> findHeldAssetIds(
            @Param("startTime") LocalDateTime startTime,
            @Param("endTime") LocalDateTime endTime,
            @Param("now") LocalDateTime now,
            @Param("excludeUserId") Long excludeUserId);

    // Keep: typed Long :excludeUserId null check is safe on PostgreSQL (Hibernate binds BIGINT).
    @Query("""
        SELECT DISTINCT h.assetId FROM ReservationHold h
        WHERE h.status = 'ACTIVE'
          AND h.expiresAt <= :now
    """)
    List<Long> findExpiredActiveHoldAssetIds(@Param("now") LocalDateTime now);

    // Lock expired rows in deterministic id order with SKIP LOCKED so concurrent confirmOwnedHoldsForSlots
    // locks cannot deadlock (40P01) with the expiry sweep, and increment @Version.
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
                UPDATE reservation_holds
                SET status = 'EXPIRED',
                    version = version + 1
                WHERE id IN (
                    SELECT id
                    FROM reservation_holds
                    WHERE status = 'ACTIVE'
                      AND expires_at <= :now
                    ORDER BY id ASC
                    FOR UPDATE SKIP LOCKED
                )
                """, nativeQuery = true)
    int expireOldHolds(@Param("now") LocalDateTime now);

    // Cooldown check (#240 point 4): verifies if the student recently held an overlapping window on this asset.
    @Query("""
        SELECT COUNT(h) > 0 FROM ReservationHold h
        WHERE h.userId = :userId
          AND h.assetId = :assetId
          AND h.startTime < :endTime
          AND h.endTime > :startTime
          AND h.createdAt > :threshold
    """)
    boolean existsRecentHoldOverlap(
            @Param("userId") Long userId,
            @Param("assetId") Long assetId,
            @Param("startTime") LocalDateTime startTime,
            @Param("endTime") LocalDateTime endTime,
            @Param("threshold") LocalDateTime threshold);
}
