package com.campus.reservation.service;

import com.campus.catalog.api.CatalogApi;
import com.campus.common.audit.AuditService;
import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.ConflictException;
import com.campus.common.error.InvalidParameterException;
import com.campus.common.error.InvalidStateTransitionException;
import com.campus.common.error.NotFoundException;
import com.campus.common.security.CurrentUser;
import com.campus.notification.api.NotificationService;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import com.campus.reservation.api.SubstituteNoLongerFreeException;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.repository.ReservationHoldRepository;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.reservation.web.CreateMultiAssetReservationRequest;
import com.campus.reservation.web.CreateReservationRequest;
import com.campus.reservation.web.ExtendReservationRequest;
import com.campus.reservation.web.MultiAssetReservationResponse;
import com.campus.reservation.web.ReservationResponse;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Service managing reservations and implementing the public {@link ReservationApi} facade.
 */
@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ReservationService implements ReservationApi {

    static final long NO_RESERVATION_ID = -1L;
    private static final int MIN_USER_BUNDLE_SIZE = 2;
    private static final int MIN_FACADE_BUNDLE_SIZE = 1;
    private static final int MAX_BUNDLE_SIZE = 5;

    private final ReservationRepository reservationRepository;
    private final ReservationQueryService reservationQueryService;
    private final CatalogApi catalogApi;
    private final CurrentUser currentUser;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final Clock clock;
    private final TransferService transferService;
    private final UserApi userApi;
    private final ReservationHoldRepository reservationHoldRepository;
    private final ApplicationEventPublisher eventPublisher;

    /**
     * Creates a new reservation adhering to the global lock DAG (see {@link ReservationServiceSupport})
     * and business rule validations.
     */
    @Transactional
    public ReservationResponse createReservation(CreateReservationRequest req) {
        Long userId = currentUser.id();
        LocalDateTime now = now();

        ReservationSlotValidator.validateSlotRules(req.startTime(), req.endTime(), now);

        // Bug fixed (#362): lock Quota FIRST for all callers including admins so disabled accounts fail cleanly
        // and no path inverts the global lock DAG.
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

        // Active limit check for students (admins bypass the >= MAX_ACTIVE_RESERVATIONS cap only).
        if (activeRole != Role.ADMIN) {
            ReservationServiceSupport.ensureUnderActiveReservationLimit(
                    reservationRepository, userId, "Student cannot have more than 2 active reservations");
        }

        ReservationServiceSupport.confirmOwnedHoldsForSlots(
                reservationHoldRepository, userId, List.of(req.assetId()), req.startTime(), req.endTime(), now);

        Reservation reservation = new Reservation(userId, req.assetId(), req.startTime(), req.endTime(), now);
        Reservation saved = reservationRepository.save(reservation);

        auditService.record(userId, "CREATE_RESERVATION", "Reservation", saved.getId(), "Asset " + req.assetId());

        return ReservationResponse.from(saved);
    }

    /**
     * Simultaneously reserves multiple equipment items in a single atomic transaction.
     *
     * <p>Deadlock prevention & concurrency order: Asset rows are sorted in ascending ID order
     * before acquiring pessimistic row locks. This eliminates any possibility of circular lock waits
     * between simultaneous multi-asset booking transactions.
     *
     * <p>All-or-nothing guarantee: If any equipment item is unavailable (not bookable or overlapping booking),
     * the entire bundle is rejected with {@code 409} and no reservations are created.
     */
    @Transactional
    public MultiAssetReservationResponse createMultiAssetReservation(CreateMultiAssetReservationRequest req) {
        Long userId = currentUser.id();
        LocalDateTime now = now();

        ReservationSlotValidator.validateSlotRules(req.startTime(), req.endTime(), now);
        validateBundleAssetIds(req.assetIds(), MIN_USER_BUNDLE_SIZE, MAX_BUNDLE_SIZE);

        return executeBundleBooking(userId, req.assetIds(), req.startTime(), req.endTime(), now, true);
    }

    /**
     * In-process facade implementation for atomically booking a kit of 1 to 5 assets (all-or-nothing).
     * Used by the Project Assistant engine (#140) and other cross-module integrations.
     *
     * <p>Keeps {@code 409 ASSET_NOT_BOOKABLE} when an asset is retired or under maintenance because the caller
     * already selected an operational unit from project suggestions rather than probing arbitrary IDs.
     */
    @Override
    @Transactional
    public UUID bookBundle(Long userId, List<Long> assetIds, LocalDateTime start, LocalDateTime end) {
        LocalDateTime now = now();
        ReservationSlotValidator.validateSlotRules(start, end, now);
        validateBundleAssetIds(assetIds, MIN_FACADE_BUNDLE_SIZE, MAX_BUNDLE_SIZE);

        return executeBundleBooking(userId, assetIds, start, end, now, false).bundleId();
    }

    private void validateBundleAssetIds(Collection<Long> assetIds, int minSize, int maxSize) {
        if (assetIds == null
                || assetIds.size() < minSize
                || assetIds.size() > maxSize
                || assetIds.stream().anyMatch(Objects::isNull)) {
            throw new BusinessRuleException(
                    "INVALID_BUNDLE_SIZE",
                    "Multi-asset booking must include between " + minSize + " and " + maxSize + " assets");
        }
        // Bug fixed (#362): reject duplicate asset IDs up front before locking so a kit never inserts overlapping rows.
        if (Set.copyOf(assetIds).size() != assetIds.size()) {
            throw new BusinessRuleException(
                    "DUPLICATE_ASSET_IN_BUNDLE", "Multi-asset booking cannot contain duplicate asset IDs");
        }
    }

    private MultiAssetReservationResponse executeBundleBooking(
            Long userId,
            Collection<Long> assetIds,
            LocalDateTime start,
            LocalDateTime end,
            LocalDateTime now,
            boolean hideRetired) {
        List<Long> sortedAssetIds = assetIds.stream().sorted().toList();

        // Acquire per-user quota lock FIRST (Quota -> Asset -> Hold, #362 §1.1, §3) and verify the account is active
        // for all callers.
        reservationRepository.lockUserQuota(userId);
        Role role = ReservationServiceSupport.requireActiveUserAfterLock(userApi, userId);

        // 2. Pessimistic lock on all assets in deterministic ID order (deadlock-free)
        for (Long assetId : sortedAssetIds) {
            catalogApi.lockForBooking(assetId);
        }

        // 3. Bookable check on all assets (REST bundle endpoint hides RETIRED from students with 404 ASSET_NOT_FOUND;
        //    in-process bookBundle facade keeps 409 ASSET_NOT_BOOKABLE).
        boolean hideRetiredForRole = hideRetired && role != Role.ADMIN;
        for (Long assetId : sortedAssetIds) {
            ReservationSlotValidator.ensureBookableForNewSlot(
                    catalogApi, assetId, hideRetiredForRole, "Asset " + assetId + " is not available for booking");
        }

        // 4. User quota check for students (entire multi-asset bundle counts as 1 lab session slot).
        if (role != Role.ADMIN) {
            ReservationServiceSupport.ensureUnderActiveReservationLimit(
                    reservationRepository, userId, "Student cannot have more than 2 active reservations");
        }

        // 5. Overlap check on all assets (all-or-nothing atomicity against reservations and holds)
        for (Long assetId : sortedAssetIds) {
            ReservationSlotValidator.ensureNoSlotConflict(
                    reservationRepository,
                    reservationHoldRepository,
                    assetId,
                    start,
                    end,
                    now,
                    null,
                    userId,
                    "Asset " + assetId + " overlaps with an existing reservation in the requested window",
                    "Asset " + assetId + " is temporarily held by another student");
        }

        // 6. Persist all reservations sharing a bundle UUID
        UUID bundleId = UUID.randomUUID();
        List<Reservation> savedList = new ArrayList<>();
        for (Long assetId : sortedAssetIds) {
            Reservation r = new Reservation(userId, assetId, start, end, now);
            r.assignBundle(bundleId);
            savedList.add(reservationRepository.save(r));
        }

        // Confirm any overlapping active holds the student already placed on these slots (locked FOR UPDATE).
        ReservationServiceSupport.confirmOwnedHoldsForSlots(
                reservationHoldRepository, userId, sortedAssetIds, start, end, now);

        auditService.record(
                userId,
                "CREATE_BUNDLE_RESERVATION",
                "ReservationBundle",
                sortedAssetIds.get(0),
                "Bundle " + bundleId + " with " + savedList.size() + " assets: " + sortedAssetIds);

        ReservationServiceSupport.notifyUserAfterCommit(
                notificationService,
                userId,
                "Reservation Bundle Confirmed",
                "Your reservation bundle #" + bundleId + " with " + savedList.size() + " assets was confirmed.");

        List<ReservationResponse> responses =
                savedList.stream().map(ReservationResponse::from).toList();
        return new MultiAssetReservationResponse(bundleId, start, end, responses.size(), responses);
    }

    /**
     * Cancels all active items in a multi-asset reservation bundle (owner or admin).
     */
    @Transactional
    public List<ReservationResponse> cancelBundle(UUID bundleId, String reason) {
        Long userId = currentUser.id();
        LocalDateTime now = now();
        List<Reservation> items =
                ReservationServiceSupport.loadOwnedOrAdminBundle(reservationRepository, currentUser, bundleId, true);

        Reservation first = items.get(0);
        // Student cancellation is only allowed before start time (#72)
        if (!currentUser.isAdmin() && !now.isBefore(first.getStartTime())) {
            throw new ConflictException(
                    "CANCELLATION_NOT_ALLOWED", "Reservations can only be cancelled before start time");
        }

        List<ReservationResponse> results = new ArrayList<>();
        Set<Long> ownerIds = new HashSet<>();
        Set<Long> cancelledAssetIds = new LinkedHashSet<>();
        for (Reservation r : items) {
            if (r.getStatus() == ReservationStatus.CONFIRMED) {
                if (currentUser.isAdmin()) {
                    r.cancel(now, reason != null ? reason : "Cancelled by admin");
                } else {
                    r.cancel(now, "Cancelled by user");
                }
                reservationRepository.save(r);
                transferService.cancelPendingTransferIfExists(
                        r.getId(),
                        now,
                        userId,
                        "Auto-cancelled due to bundle cancellation",
                        "The transfer offer for reservation #"
                                + r.getId()
                                + " was cancelled because the bundle was cancelled.");
                auditService.record(userId, "CANCEL_RESERVATION", "Reservation", r.getId(), "Bundle " + bundleId);
                ownerIds.add(r.getUserId());
                cancelledAssetIds.add(r.getAssetId());
            }
            results.add(ReservationResponse.from(r));
        }

        // Bug fixed (#362): reject with 409 when 0 items were CONFIRMED rather than returning a silent 200 OK.
        if (cancelledAssetIds.isEmpty()) {
            throw new ConflictException(
                    "CANCELLATION_NOT_ALLOWED", "No CONFIRMED reservations remain in this bundle to cancel");
        }

        // Notify each owner of the cancelled items rather than the acting admin (#228 point 12).
        for (Long ownerId : ownerIds) {
            ReservationServiceSupport.notifyUserAfterCommit(
                    notificationService,
                    ownerId,
                    "Reservation Bundle Cancelled",
                    "Your reservation bundle #" + bundleId + " was cancelled.");
        }
        cancelledAssetIds.forEach(assetId -> eventPublisher.publishEvent(new SlotFreedEvent(assetId)));

        return results;
    }

    /**
     * Cancels a CONFIRMED reservation.
     */
    @Transactional
    public ReservationResponse cancelReservation(Long id) {
        // Lock the reservation row FOR UPDATE so a concurrent rejectTransfer/cancelTransfer waits instead
        // of causing a STALE_VERSION error on the student's cancel (#329 follow-up).
        Reservation r = ReservationServiceSupport.loadOwnedOrAdminForUpdate(reservationRepository, currentUser, id);
        LocalDateTime now = now();

        // Check status before timing so non-CONFIRMED bookings get the status error rather than a timing error.
        if (r.getStatus() != ReservationStatus.CONFIRMED) {
            throw new ConflictException("CANCELLATION_NOT_ALLOWED", "Only CONFIRMED reservations can be cancelled");
        }

        if (!currentUser.isAdmin() && !now.isBefore(r.getStartTime())) {
            throw new ConflictException(
                    "CANCELLATION_NOT_ALLOWED", "Students can only cancel before the reservation start time");
        }

        // Distinguish admin cancellations on another student's booking from self-cancellations so the audit
        // log records the real actor reason and the owner is notified after commit.
        boolean cancelledByAdminForAnotherUser = !r.getUserId().equals(currentUser.id());
        String reason = cancelledByAdminForAnotherUser ? "Cancelled by administrator" : "Cancelled by user";
        r.cancel(now, reason);
        auditService.record(currentUser.id(), "CANCEL_RESERVATION", "Reservation", r.getId(), reason);

        // Auto-cancel any pending transfer offer to prevent orphaned transfers (#214, #228 point 6).
        transferService.cancelPendingTransferIfExists(
                id,
                now,
                currentUser.id(),
                "Auto-cancelled due to reservation cancellation",
                "The transfer offer for reservation #" + id + " was cancelled because the reservation was cancelled.");

        if (cancelledByAdminForAnotherUser) {
            ReservationServiceSupport.notifyUserAfterCommit(
                    notificationService,
                    r.getUserId(),
                    "Reservation Cancelled by Administrator",
                    "Your reservation #" + r.getId() + " has been cancelled by an administrator.");
        }
        eventPublisher.publishEvent(new SlotFreedEvent(r.getAssetId()));
        return ReservationResponse.from(r);
    }

    /**
     * Extends the duration of an active reservation (CONFIRMED or CHECKED_OUT).
     *
     * <p>Follows the global lock DAG (see {@link ReservationServiceSupport}): locks caller quota and
     * verifies active status before locking reservation and asset rows.
     */
    @Transactional
    public ReservationResponse extendReservation(Long id, ExtendReservationRequest req) {
        Long callerId = currentUser.id();
        reservationRepository.lockUserQuota(callerId);
        // Use fresh DB role (not stale JWT claim) so an admin demoted mid-flight cannot extend another user's booking.
        Role callerRole = ReservationServiceSupport.requireActiveUserAfterLock(userApi, callerId);

        Reservation reservation = ReservationServiceSupport.loadOwnedOrAdminForUpdate(
                reservationRepository, callerId, callerRole == Role.ADMIN, id);
        LocalDateTime now = now();

        if (reservation.getStatus() != ReservationStatus.CONFIRMED
                && reservation.getStatus() != ReservationStatus.CHECKED_OUT) {
            throw new InvalidStateTransitionException(
                    "INVALID_RESERVATION_STATUS_TRANSITION",
                    "Only CONFIRMED or CHECKED_OUT reservations can be extended; current status is "
                            + reservation.getStatus());
        }

        // Items in a multi-asset bundle cannot be extended individually (#240 point 5).
        if (reservation.getBundleId() != null) {
            throw new ConflictException(
                    "BUNDLE_EXTEND_NOT_ALLOWED", "Individual items in a bundle booking cannot be extended");
        }

        LocalDateTime newEndTime = req.newEndTime();

        if (!now.isBefore(reservation.getEndTime())) {
            throw new ConflictException(
                    "RESERVATION_ALREADY_EXPIRED", "Cannot extend an expired or completed reservation");
        }

        // A CONFIRMED booking cannot be extended if its check-out grace window has already passed
        if (reservation.getStatus() == ReservationStatus.CONFIRMED
                && now.isAfter(
                        reservation.getStartTime().plusMinutes(ReservationSlotValidator.CHECKOUT_GRACE_MINUTES))) {
            throw new ConflictException(
                    "CHECKOUT_WINDOW_CLOSED", "Reservation cannot be extended because check-out deadline has passed");
        }

        if (!newEndTime.isAfter(reservation.getEndTime())) {
            throw new BusinessRuleException("INVALID_TIME_RANGE", "Extended end time must be after current end time");
        }

        ReservationSlotValidator.validateExtensionRules(reservation.getStartTime(), newEndTime, now);

        // Lock asset row under the already-held reservation lock to serialize concurrent bookings and extensions.
        catalogApi.lockForBooking(reservation.getAssetId());

        ReservationSlotValidator.ensureBookable(
                catalogApi,
                reservation.getAssetId(),
                "Asset " + reservation.getAssetId() + " is under maintenance or retired and cannot be extended");

        // 3. Overlap check on the extension window [currentEndTime, newEndTime] against reservations and holds
        if (reservationRepository.existsOverlap(
                reservation.getAssetId(), reservation.getEndTime(), newEndTime, reservation.getId())) {
            throw new ConflictException(
                    "EXTENSION_CONFLICT", "Cannot extend reservation: subsequent slot is already booked");
        }
        ReservationSlotValidator.ensureNoActiveHoldOverlap(
                reservationHoldRepository,
                reservation.getAssetId(),
                reservation.getEndTime(),
                newEndTime,
                now,
                null,
                reservation.getUserId(),
                "This time slot is temporarily held by another student");

        // Confirm any overlapping active hold held by this user on the extension window so they are not blocked
        // by ACTIVE_HOLD_LIMIT_REACHED for the remaining hold TTL.
        ReservationServiceSupport.confirmOwnedHoldsForSlots(
                reservationHoldRepository,
                reservation.getUserId(),
                List.of(reservation.getAssetId()),
                reservation.getEndTime(),
                newEndTime,
                now);

        reservation.extendEndTime(newEndTime);
        Reservation saved = reservationRepository.save(reservation);

        // Auto-cancel any pending transfer offer when reservation duration is extended (#240 point 6).
        transferService.cancelPendingTransferIfExists(
                reservation.getId(),
                now,
                currentUser.id(),
                "Auto-cancelled due to reservation duration extension",
                "The transfer offer for reservation #"
                        + reservation.getId()
                        + " was cancelled because the reservation duration was extended.");

        auditService.record(
                currentUser.id(),
                "EXTEND_RESERVATION",
                "Reservation",
                saved.getId(),
                "Extended to " + newEndTime + " on asset " + saved.getAssetId());

        ReservationServiceSupport.notifyUserAfterCommit(
                notificationService,
                reservation.getUserId(),
                "Reservation Extended",
                "Your reservation #"
                        + saved.getId()
                        + " on asset "
                        + saved.getAssetId()
                        + " has been extended to "
                        + newEndTime
                        + ".");

        return ReservationResponse.from(saved);
    }

    @Override
    public List<ReservationSummary> findUpcomingActiveByAsset(Long assetId, LocalDateTime from) {
        return reservationQueryService.findUpcomingActiveByAsset(assetId, from);
    }

    @Override
    public boolean isAssetFree(Long assetId, LocalDateTime start, LocalDateTime end, Long ignoreReservationId) {
        return reservationQueryService.isAssetFree(assetId, start, end, ignoreReservationId);
    }

    // noRollbackFor keeps the caller's REQUIRES_NEW transaction alive when ReassignmentService catches
    // SubstituteNoLongerFreeException and moves on to the next substitute.
    @Override
    @Transactional(noRollbackFor = SubstituteNoLongerFreeException.class)
    public Optional<Long> moveToAsset(Long reservationId, Long expectedSourceAssetId, Long newAssetId, String reason) {
        // Lock reservation row before substitute asset (Reservation -> Asset -> Transfer, #270, #362) so concurrent
        // moves serialize and return the locked owner userId (#362 §2.1).
        Reservation r = reservationRepository.findByIdForUpdate(reservationId).orElse(null);
        if (r == null
                || r.getStatus() != ReservationStatus.CONFIRMED
                || (expectedSourceAssetId != null && !expectedSourceAssetId.equals(r.getAssetId()))) {
            return Optional.empty();
        }

        catalogApi.lockForBooking(newAssetId);

        if (!catalogApi.isBookable(newAssetId)
                || !reservationQueryService.isAssetFreeExceptHoldsOf(
                        newAssetId, r.getStartTime(), r.getEndTime(), r.getId(), r.getUserId())) {
            throw new SubstituteNoLongerFreeException("Substitute asset " + newAssetId + " is not free");
        }

        r.moveTo(newAssetId);
        transferService.cancelPendingTransferIfExists(
                reservationId,
                now(),
                null,
                "Auto-cancelled due to equipment reassignment to asset #" + newAssetId,
                "The transfer offer for reservation #"
                        + reservationId
                        + " was cancelled due to equipment reassignment.");
        auditService.record(null, "REASSIGN_RESERVATION", "Reservation", r.getId(), reason);
        return Optional.of(r.getUserId());
    }

    @Override
    @Transactional
    public Optional<Long> forceCancel(Long reservationId, Long expectedSourceAssetId, String reason) {
        // Lock reservation row so a stale concurrent handler cannot force-cancel a booking that moved
        // to a substitute (#319), and return the locked owner userId (#362 §2.1).
        Reservation r = reservationRepository.findByIdForUpdate(reservationId).orElse(null);
        if (r == null
                || r.getStatus() != ReservationStatus.CONFIRMED
                || (expectedSourceAssetId != null && !expectedSourceAssetId.equals(r.getAssetId()))) {
            return Optional.empty();
        }

        LocalDateTime now = now();
        r.forceCancel(now, reason);
        transferService.cancelPendingTransferIfExists(
                reservationId,
                now,
                null,
                "Auto-cancelled due to equipment force cancellation: " + reason,
                "The transfer offer for reservation #"
                        + reservationId
                        + " was cancelled due to equipment force cancellation.");
        auditService.record(null, "FORCE_CANCEL_RESERVATION", "Reservation", r.getId(), reason);
        return Optional.of(r.getUserId());
    }

    @Override
    public Optional<ReservationSummary> findCurrentCheckout(Long assetId) {
        return reservationQueryService.findCurrentCheckout(assetId);
    }

    @Override
    public Optional<ReservationSummary> findById(Long reservationId) {
        return reservationQueryService.findById(reservationId);
    }

    @Override
    public Map<Long, Long> findOwnerIdsByReservationIds(Collection<Long> reservationIds) {
        return reservationQueryService.findOwnerIdsByReservationIds(reservationIds);
    }

    /**
     * Cancels all upcoming CONFIRMED reservations for the specified user (e.g. when an admin disables their account).
     *
     * <p>Auto-cancels any pending outgoing transfer offers for those reservations so they do not remain orphaned.
     * Active 1-minute slot holds expire on their own, and incoming transfer offers where the disabled user is the
     * recipient remain {@code PENDING} (accepting is blocked by the disabled account).
     * Equipment already checked out (CHECKED_OUT or OVERDUE) is not modified as physical return is required at the desk.
     *
     * @param userId the ID of the user whose upcoming bookings should be cancelled
     * @param reason the cancellation explanation (max 255 characters)
     * @return the number of upcoming reservations cancelled
     */
    @Override
    @Transactional
    public int cancelUpcomingReservationsForUser(Long userId, String reason) {
        if (reason != null && reason.length() > 255) {
            throw new InvalidParameterException("Cancellation reason must not exceed 255 characters");
        }
        if (userId == null) {
            return 0;
        }
        if (!userApi.exists(userId)) {
            throw new NotFoundException("USER_NOT_FOUND", "User not found: " + userId);
        }

        // Serialize against concurrent bookings, holds, or transfers for the same student.
        reservationRepository.lockUserQuota(userId);

        LocalDateTime now = now();
        String effectiveReason = (reason != null && !reason.isBlank()) ? reason : "Account disabled by administrator";

        // Lock upcoming rows FOR UPDATE so a concurrent extendReservation waits instead of tripping
        // @Version and rolling back the entire disable-cancel batch (#229, #322).
        List<Reservation> upcoming = reservationRepository.findUpcomingConfirmedByUserForUpdate(userId, now);
        if (upcoming.isEmpty()) {
            return 0;
        }

        Long actorId = ReservationServiceSupport.currentUserIdOrNull(currentUser);
        Set<UUID> notifiedBundles = new HashSet<>();

        for (Reservation r : upcoming) {
            r.cancel(now, effectiveReason);
            transferService.cancelPendingTransferIfExists(
                    r.getId(),
                    now,
                    actorId,
                    "Auto-cancelled due to account status: " + effectiveReason,
                    "The transfer offer for reservation #" + r.getId() + " was cancelled: " + effectiveReason);
            auditService.record(actorId, "CANCEL_RESERVATION", "Reservation", r.getId(), effectiveReason);
            // Send one summary notification per bundle instead of N emails for an N-asset kit.
            if (r.getBundleId() == null) {
                ReservationServiceSupport.notifyUserAfterCommit(
                        notificationService,
                        r.getUserId(),
                        "Reservation Cancelled",
                        "Your reservation #" + r.getId() + " has been cancelled. Reason: " + effectiveReason);
            } else if (notifiedBundles.add(r.getBundleId())) {
                ReservationServiceSupport.notifyUserAfterCommit(
                        notificationService,
                        r.getUserId(),
                        "Reservation Bundle Cancelled",
                        "Your reservation bundle #" + r.getBundleId() + " was cancelled. Reason: " + effectiveReason);
            }
        }

        reservationRepository.saveAll(upcoming);
        upcoming.stream()
                .map(Reservation::getAssetId)
                .distinct()
                .forEach(assetId -> eventPublisher.publishEvent(new SlotFreedEvent(assetId)));
        log.info(
                "Cancelled {} upcoming reservation(s) for user {} (actorId: {}): {}",
                upcoming.size(),
                userId,
                actorId,
                effectiveReason);
        return upcoming.size();
    }

    /**
     * Computes real equipment usage minutes per asset within {@code [from, to]} for Stefania's
     * Equipment Reliability report (#289).
     */
    @Override
    @Transactional(readOnly = true)
    public Map<Long, Long> usedMinutesByAsset(LocalDateTime from, LocalDateTime to) {
        return reservationQueryService.usedMinutesByAsset(from, to);
    }

    private LocalDateTime now() {
        return ReservationServiceSupport.truncatedNow(clock);
    }
}
