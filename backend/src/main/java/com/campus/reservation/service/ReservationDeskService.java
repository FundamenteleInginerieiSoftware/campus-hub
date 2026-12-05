package com.campus.reservation.service;

import com.campus.catalog.api.CatalogApi;
import com.campus.common.audit.AuditService;
import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.ConflictException;
import com.campus.common.error.InvalidStateTransitionException;
import com.campus.common.error.NotFoundException;
import com.campus.common.security.CurrentUser;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.reservation.web.ReservationResponse;
import com.campus.user.api.UserApi;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Admin lab-desk operations for physical equipment check-out and return.
 */
@Service
@RequiredArgsConstructor
public class ReservationDeskService {

    private final ReservationRepository reservationRepository;
    private final ReservationQueryService reservationQueryService;
    private final CatalogApi catalogApi;
    private final CurrentUser currentUser;
    private final AuditService auditService;
    private final TransferService transferService;
    private final UserApi userApi;
    private final ApplicationEventPublisher eventPublisher;
    private final Clock clock;

    /**
     * Admin action to check out equipment for a confirmed reservation at the lab desk.
     *
     * <p>Check-out window: only permitted between 15 minutes before slot start and 30 minutes after slot start
     * (and strictly before slot end).
     */
    @Transactional
    public ReservationResponse checkOutReservation(Long id) {
        // Lock order: reservation row, then asset row (Reservation -> Asset -> Transfer, #270, #362).
        Reservation reservation = reservationRepository
                .findByIdForUpdate(id)
                .orElseThrow(() -> new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: " + id));

        // Check status before the check-out window so NO_SHOW/CANCELLED bookings get the transition error.
        if (reservation.getStatus() != ReservationStatus.CONFIRMED) {
            throw new InvalidStateTransitionException(
                    "INVALID_RESERVATION_STATUS_TRANSITION",
                    "Cannot check out reservation in status " + reservation.getStatus() + "; expected CONFIRMED");
        }

        // Verify booking owner is still active under the row lock; use 409 BOOKING_OWNER_DISABLED (not 403
        // USER_DISABLED)
        // because the admin caller is authorized and 403 USER_DISABLED tells callers their own account is disabled.
        if (userApi.findActiveRole(reservation.getUserId()).isEmpty()) {
            throw new ConflictException(
                    "BOOKING_OWNER_DISABLED",
                    "This student's account is disabled, so the equipment cannot be handed out");
        }

        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        LocalDateTime windowStart =
                reservation.getStartTime().minusMinutes(ReservationSlotValidator.CHECKOUT_EARLY_WINDOW_MINUTES);
        LocalDateTime windowEnd =
                reservation.getStartTime().plusMinutes(ReservationSlotValidator.CHECKOUT_GRACE_MINUTES);

        // Bug fixed (#362): for a 30-minute slot (e.g. 10:00-10:30), startTime + 30m equals endTime;
        // reject exact endTime so check-out cannot create a CHECKED_OUT row that already ended.
        if (now.isBefore(windowStart) || now.isAfter(windowEnd) || !now.isBefore(reservation.getEndTime())) {
            throw new BusinessRuleException(
                    "CHECKOUT_WINDOW_CLOSED",
                    "Check-out is only allowed between 15 minutes before slot start and 30 minutes after slot start (and before slot end)");
        }

        // Lock the asset row SECOND under the already-held reservation lock to serialize desk check-outs.
        catalogApi.lockForBooking(reservation.getAssetId());

        // Run before reservation.checkOut(now) so Hibernate auto-flush doesn't persist CHECKED_OUT first
        // and make findCurrentCheckout return this reservation instead of an earlier OVERDUE holder.
        ReservationSlotValidator.ensureBookable(
                catalogApi, reservation.getAssetId(), "Asset is not available for check-out");

        Optional<ReservationSummary> currentHolder =
                reservationQueryService.findCurrentCheckout(reservation.getAssetId());
        if (currentHolder.isPresent() && !currentHolder.get().id().equals(reservation.getId())) {
            throw new ConflictException(
                    "RESERVATION_CONFLICT",
                    "Asset is currently checked out or overdue under reservation #"
                            + currentHolder.get().id());
        }

        reservation.checkOut(now);

        // Auto-cancel any pending transfer offer on check-out so it doesn't remain orphaned (#228 point 6).
        transferService.cancelPendingTransferIfExists(
                reservation.getId(),
                now,
                currentUser.id(),
                "Auto-cancelled due to check-out",
                "The reservation offered to you (#" + reservation.getId() + ") was checked out by the owner.");

        auditService.record(
                currentUser.id(), "CHECK_OUT_RESERVATION", "Reservation", reservation.getId(), "Checked out at " + now);
        return ReservationResponse.from(reservation);
    }

    /**
     * Admin action to return equipment for a checked-out or overdue reservation.
     */
    @Transactional
    public ReservationResponse returnReservation(Long id) {
        // Pessimistic lock serializes desk returns against the overdue sweep so neither hits a stale-version error.
        Reservation reservation = reservationRepository
                .findByIdForUpdate(id)
                .orElseThrow(() -> new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: " + id));

        catalogApi.lockForBooking(reservation.getAssetId());

        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        reservation.returnItem(now);
        auditService.record(
                currentUser.id(), "RETURN_RESERVATION", "Reservation", reservation.getId(), "Returned at " + now);
        // Publish unconditionally: returning an OVERDUE booking happens after endTime and still frees future slots.
        eventPublisher.publishEvent(new SlotFreedEvent(reservation.getAssetId()));
        return ReservationResponse.from(reservation);
    }
}
