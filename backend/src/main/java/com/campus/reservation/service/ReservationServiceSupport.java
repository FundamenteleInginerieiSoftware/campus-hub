package com.campus.reservation.service;

import com.campus.catalog.api.AssetSummary;
import com.campus.common.error.ConflictException;
import com.campus.common.error.ForbiddenException;
import com.campus.common.error.InvalidParameterException;
import com.campus.common.error.NotFoundException;
import com.campus.common.security.CurrentUser;
import com.campus.notification.api.NotificationService;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.repository.ReservationHoldRepository;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Package-private utilities and concurrency invariants shared across reservation services.
 *
 * <p>Global lock DAG across all write paths: {@code Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold}
 * (when two user quotas must be locked, acquire them in ascending {@code userId} order).
 */
@Slf4j
final class ReservationServiceSupport {

    static final int MAX_ACTIVE_RESERVATIONS = 2;

    private ReservationServiceSupport() {}

    // Bug fixed (#123): truncate to whole seconds so POST and GET match PostgreSQL storage without subsecond drift.
    // Boundary checks (e.g. past-start) see whole seconds too, matching the API timestamp format.
    static LocalDateTime truncatedNow(Clock clock) {
        return LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
    }

    /**
     * Dispatches notification to the recipient strictly after the active database transaction commits.
     * Prevents phantom notifications in production (e.g. SES) if an operation subsequently rolls back.
     */
    static void notifyUserAfterCommit(
            NotificationService notificationService, Long userId, String subject, String body) {
        Runnable task = () -> {
            try {
                notificationService.notifyUser(userId, subject, body);
            } catch (Exception e) {
                log.warn("Failed to notify user {} of '{}': {}", userId, subject, e.getMessage());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    static Reservation loadOwnedOrAdmin(ReservationRepository reservationRepository, CurrentUser currentUser, Long id) {
        Reservation reservation = reservationRepository
                .findById(id)
                .orElseThrow(() -> new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: " + id));

        if (!reservation.getUserId().equals(currentUser.id()) && !currentUser.isAdmin()) {
            throw new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: " + id);
        }

        return reservation;
    }

    static Reservation loadOwnedOrAdminForUpdate(
            ReservationRepository reservationRepository, CurrentUser currentUser, Long id) {
        return loadOwnedOrAdminForUpdate(reservationRepository, currentUser.id(), currentUser.isAdmin(), id);
    }

    static Reservation loadOwnedOrAdminForUpdate(
            ReservationRepository reservationRepository, Long callerId, boolean isAdmin, Long id) {
        Reservation reservation = reservationRepository
                .findByIdForUpdate(id)
                .orElseThrow(() -> new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: " + id));

        if (!reservation.getUserId().equals(callerId) && !isAdmin) {
            throw new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: " + id);
        }

        return reservation;
    }

    static List<Reservation> loadOwnedOrAdminBundle(
            ReservationRepository reservationRepository, CurrentUser currentUser, UUID bundleId, boolean forUpdate) {
        Long userId = currentUser.id();
        boolean isAdmin = currentUser.isAdmin();
        List<Reservation> items;
        if (forUpdate) {
            items = isAdmin
                    ? reservationRepository.findByBundleIdForUpdate(bundleId)
                    : reservationRepository.findByBundleIdAndUserIdForUpdate(bundleId, userId);
        } else {
            items = reservationRepository.findByBundleIdOrderByAssetIdAsc(bundleId);
            // Non-admins can only view their own bundle items.
            if (!isAdmin) {
                items = items.stream().filter(r -> r.getUserId().equals(userId)).toList();
            }
        }
        if (items.isEmpty()) {
            throw new NotFoundException("BUNDLE_NOT_FOUND", "Reservation bundle not found");
        }
        return items;
    }

    static Long currentUserIdOrNull(CurrentUser currentUser) {
        try {
            return currentUser.id();
        } catch (Exception ignored) {
            // Background execution or non-web context
            return null;
        }
    }

    // Bug fixed (#150): reject huge page offsets before Hibernate casts pageable.getOffset() to int and overflows.
    static void validatePagination(int page, int size) {
        if (page < 0) {
            throw new InvalidParameterException("Page index must not be negative");
        }
        if (size < 1 || size > 100) {
            throw new InvalidParameterException("Page size must be between 1 and 100");
        }
        if ((long) page * size > Integer.MAX_VALUE) {
            throw new InvalidParameterException("Page offset exceeds maximum supported value");
        }
    }

    // Bug fixed (#229): a request authenticated before an admin disables the user could wait on lockUserQuota
    // and still insert a booking afterward. Fix: re-check active status from the DB under the lock.
    static Role requireActiveUserAfterLock(UserApi userApi, Long userId) {
        return userApi.findActiveRole(userId)
                .orElseThrow(() -> new ForbiddenException("USER_DISABLED", "Account is disabled or no longer active"));
    }

    static boolean hasReachedActiveReservationLimit(ReservationRepository reservationRepository, Long userId) {
        return reservationRepository.countBookingSessionsByUserIdAndStatusIn(userId, ReservationStatus.ACTIVE_STATUSES)
                >= MAX_ACTIVE_RESERVATIONS;
    }

    static void ensureUnderActiveReservationLimit(
            ReservationRepository reservationRepository, Long userId, String message) {
        if (hasReachedActiveReservationLimit(reservationRepository, userId)) {
            throw new ConflictException("RESERVATION_LIMIT_REACHED", message);
        }
    }

    /**
     * Orders substitute equipment with units in {@code preferredLabRoomId} first, then ascending asset ID.
     */
    static Comparator<AssetSummary> sameRoomFirst(Long preferredLabRoomId) {
        return Comparator.comparing((AssetSummary asset) -> !Objects.equals(asset.labRoomId(), preferredLabRoomId))
                .thenComparing(AssetSummary::id);
    }

    static void confirmOwnedHoldsForSlots(
            ReservationHoldRepository reservationHoldRepository,
            Long userId,
            Collection<Long> assetIds,
            LocalDateTime start,
            LocalDateTime end,
            LocalDateTime now) {
        if (assetIds == null || assetIds.isEmpty()) {
            return;
        }
        // Lock overlapping own holds FOR UPDATE ORDER BY id ASC (last in global lock DAG) so concurrent
        // hold releases wait instead of tripping @Version and partial overlaps are confirmed cleanly (#349, #362).
        reservationHoldRepository
                .findActiveOverlappingForUserAndAssetsForUpdate(userId, assetIds, start, end, now)
                .stream()
                .filter(h -> assetIds.contains(h.getAssetId())
                        && h.getStartTime().isBefore(end)
                        && h.getEndTime().isAfter(start))
                .forEach(h -> {
                    h.confirm(now);
                    reservationHoldRepository.save(h);
                });
    }
}
