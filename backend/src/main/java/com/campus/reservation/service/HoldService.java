package com.campus.reservation.service;

import com.campus.catalog.api.CatalogApi;
import com.campus.common.audit.AuditService;
import com.campus.common.error.ConflictException;
import com.campus.common.error.NotFoundException;
import com.campus.common.security.CurrentUser;
import com.campus.notification.api.NotificationService;
import com.campus.reservation.domain.HoldStatus;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.domain.ReservationHold;
import com.campus.reservation.repository.ReservationHoldRepository;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.reservation.web.CreateHoldRequest;
import com.campus.reservation.web.ReservationHoldResponse;
import com.campus.reservation.web.ReservationResponse;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Service managing temporary 1-minute reservation holds (slot locking, confirmation, early release, and expiry sweep).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class HoldService {

    private final ReservationHoldRepository reservationHoldRepository;
    private final ReservationRepository reservationRepository;
    private final CatalogApi catalogApi;
    private final CurrentUser currentUser;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final UserApi userApi;
    private final Clock clock;
    private static final int HOLD_DURATION_MINUTES = 1;
    private static final int HOLD_COOLDOWN_MINUTES = 2;
    private static final int MAX_ACTIVE_HOLDS = 1;

    private final ApplicationEventPublisher eventPublisher;

    /**
     * Temporarily holds a lab asset time slot for 1 minute.
     *
     * <p>Follows the global lock DAG (see {@link ReservationServiceSupport}): locks caller quota
     * first for all roles before locking the asset row.
     */
    @Transactional
    public ReservationHoldResponse createHold(CreateHoldRequest req) {
        Long userId = currentUser.id();
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);

        ReservationSlotValidator.validateSlotRules(req.startTime(), req.endTime(), now);

        // Lock Quota FIRST before Asset and re-check active status for all callers including admins (#362).
        reservationRepository.lockUserQuota(userId);
        Role activeRole = ReservationServiceSupport.requireActiveUserAfterLock(userApi, userId);

        ReservationSlotValidator.lockAndValidateSlotFree(
                catalogApi,
                reservationRepository,
                reservationHoldRepository,
                req.assetId(),
                req.startTime(),
                req.endTime(),
                now,
                null,
                userId,
                activeRole != Role.ADMIN);

        if (activeRole != Role.ADMIN) {
            // Anti-hoarding hold cooldown guard (#240 point 4): reject hold -> release -> hold loops across overlapping
            // slots.
            LocalDateTime cooldownThreshold = now.minusMinutes(HOLD_COOLDOWN_MINUTES);
            if (reservationHoldRepository.existsRecentHoldOverlap(
                    userId, req.assetId(), req.startTime(), req.endTime(), cooldownThreshold)) {
                throw new ConflictException(
                        "HOLD_COOLDOWN_ACTIVE",
                        "You recently held an overlapping slot on this equipment. Please wait before holding it again or book it directly.");
            }

            long activeHolds =
                    reservationHoldRepository.countByUserIdAndStatusAndExpiresAtAfter(userId, HoldStatus.ACTIVE, now);
            if (activeHolds >= MAX_ACTIVE_HOLDS) {
                throw new ConflictException(
                        "ACTIVE_HOLD_LIMIT_REACHED",
                        "You already have an active reservation hold. Please confirm or release it before holding another slot.");
            }

            ReservationServiceSupport.ensureUnderActiveReservationLimit(
                    reservationRepository, userId, "Student cannot exceed active reservation quota (max 2)");
        }

        LocalDateTime expiresAt = now.plusMinutes(HOLD_DURATION_MINUTES);
        ReservationHold hold =
                new ReservationHold(req.assetId(), userId, req.startTime(), req.endTime(), expiresAt, now);
        ReservationHold saved = reservationHoldRepository.save(hold);

        auditService.record(
                userId,
                "HOLD_ACQUIRED",
                "ReservationHold",
                saved.getId(),
                "Held asset #" + req.assetId() + " until " + expiresAt);

        return ReservationHoldResponse.from(saved, now);
    }

    /**
     * Confirms an active reservation hold and converts it into a confirmed reservation.
     *
     * <p>Bug fixed (#362): previously locked Hold before Asset and Quota, deadlocking against createReservation.
     * Fix: reads {@code (assetId, userId)} with a scalar query first, then locks {@code Quota -> Asset -> Hold}.
     */
    @Transactional
    public ReservationResponse confirmHold(Long holdId) {
        Long callerId = currentUser.id();
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);

        ReservationHoldRepository.HoldLockTarget target = reservationHoldRepository
                .findLockTargetById(holdId)
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "Reservation hold not found"));

        Long studentId = target.getUserId();
        if (!studentId.equals(callerId) && !currentUser.isAdmin()) {
            throw new NotFoundException("HOLD_NOT_FOUND", "Reservation hold not found");
        }

        // Lock Quota FIRST in ascending userId order when an admin confirms another student's hold (#362 §1.1, §1.2,
        // §3).
        Role callerRole;
        Role holdOwnerRole;
        if (callerId.equals(studentId)) {
            reservationRepository.lockUserQuota(studentId);
            holdOwnerRole = ReservationServiceSupport.requireActiveUserAfterLock(userApi, studentId);
            callerRole = holdOwnerRole;
        } else {
            Long firstUserId = Math.min(callerId, studentId);
            Long secondUserId = Math.max(callerId, studentId);
            reservationRepository.lockUserQuota(firstUserId);
            reservationRepository.lockUserQuota(secondUserId);
            callerRole = ReservationServiceSupport.requireActiveUserAfterLock(userApi, callerId);
            holdOwnerRole = ReservationServiceSupport.requireActiveUserAfterLock(userApi, studentId);
        }

        // 2. Lock Asset SECOND before locking the Hold row (Quota -> Asset -> Hold).
        catalogApi.lockForBooking(target.getAssetId());

        // 3. Lock Hold LAST.
        ReservationHold hold = reservationHoldRepository
                .findByIdForUpdate(holdId)
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "Reservation hold not found"));

        // Check fresh DB role (not stale JWT claim) so an admin demoted mid-flight cannot confirm another user's hold.
        if (!hold.getUserId().equals(callerId) && callerRole != Role.ADMIN) {
            throw new NotFoundException("HOLD_NOT_FOUND", "Reservation hold not found");
        }

        hold.confirm(now);

        // Re-validate slot rules at confirmation time to prevent past-start confirmations (#228 point 9).
        ReservationSlotValidator.validateSlotRules(hold.getStartTime(), hold.getEndTime(), now);
        ReservationSlotValidator.ensureBookableForNewSlot(
                catalogApi, hold.getAssetId(), callerRole != Role.ADMIN, "Asset is not available for booking");
        ReservationSlotValidator.ensureNoSlotConflict(
                reservationRepository,
                reservationHoldRepository,
                hold.getAssetId(),
                hold.getStartTime(),
                hold.getEndTime(),
                now,
                hold.getId(),
                hold.getUserId(),
                "Requested slot overlaps with an existing reservation",
                "This time slot is temporarily held by another student");

        // Enforce quota whenever the hold owner is a student, including when confirmed by an admin (#228 point 9).
        if (holdOwnerRole == Role.STUDENT) {
            ReservationServiceSupport.ensureUnderActiveReservationLimit(
                    reservationRepository, studentId, "Student cannot have more than 2 active reservations");
        }

        reservationHoldRepository.save(hold);

        Reservation reservation =
                new Reservation(studentId, hold.getAssetId(), hold.getStartTime(), hold.getEndTime(), now);
        Reservation savedReservation = reservationRepository.save(reservation);

        auditService.record(
                callerId,
                "CREATE_RESERVATION",
                "Reservation",
                savedReservation.getId(),
                "Confirmed from hold #" + hold.getId());

        ReservationServiceSupport.notifyUserAfterCommit(
                notificationService,
                studentId,
                "Reservation Confirmed",
                "Your reservation #" + savedReservation.getId() + " is confirmed.");

        return ReservationResponse.from(savedReservation);
    }

    /**
     * Releases an active hold early, freeing the slot for other students.
     */
    @Transactional
    public ReservationHoldResponse releaseHold(Long holdId) {
        Long userId = currentUser.id();
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);

        ReservationHold hold = reservationHoldRepository
                .findByIdForUpdate(holdId)
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "Reservation hold not found"));

        if (!hold.getUserId().equals(userId) && !currentUser.isAdmin()) {
            throw new NotFoundException("HOLD_NOT_FOUND", "Reservation hold not found");
        }

        hold.release(now);
        ReservationHold saved = reservationHoldRepository.save(hold);

        auditService.record(userId, "HOLD_RELEASED", "ReservationHold", saved.getId(), "Released by user #" + userId);
        eventPublisher.publishEvent(new SlotFreedEvent(saved.getAssetId()));

        return ReservationHoldResponse.from(saved, now);
    }

    /**
     * Lists current active unexpired reservation holds for the authenticated user.
     */
    @Transactional(readOnly = true)
    public List<ReservationHoldResponse> getMyActiveHolds() {
        Long userId = currentUser.id();
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        return reservationHoldRepository.findByUserIdAndStatusAndExpiresAtAfter(userId, HoldStatus.ACTIVE, now).stream()
                .map(h -> ReservationHoldResponse.from(h, now))
                .toList();
    }

    /**
     * Sweeps expired reservation holds in status ACTIVE where expiresAt <= now.
     */
    @Transactional
    public int sweepExpiredHolds(LocalDateTime now) {
        List<Long> affectedAssetIds = reservationHoldRepository.findExpiredActiveHoldAssetIds(now);
        int count = reservationHoldRepository.expireOldHolds(now);
        if (count > 0) {
            log.info("Expired {} abandoned reservation holds", count);
            affectedAssetIds.forEach(assetId -> eventPublisher.publishEvent(new SlotFreedEvent(assetId)));
        }
        return count;
    }
}
