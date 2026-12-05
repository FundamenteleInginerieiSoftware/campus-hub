package com.campus.reservation.service;

import com.campus.catalog.api.CatalogApi;
import com.campus.common.audit.AuditService;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.repository.ReservationRepository;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Isolated per-booking state transitions invoked through the Spring proxy by
 * {@link ReservationLifecycleService} during background sweeps so one optimistic-lock failure never
 * rolls back other processed bookings.
 */
@Service
@RequiredArgsConstructor
public class ReservationLifecycleTransitionService {

    private final ReservationRepository reservationRepository;
    private final CatalogApi catalogApi;
    private final TransferService transferService;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final Clock clock;

    /**
     * Snapshot of a locked reservation needed to build a reminder email after transaction commit.
     */
    record ReminderTarget(Long userId, Long assetId, LocalDateTime startTime, LocalDateTime endTime) {}

    /**
     * Marks a single confirmed reservation as {@code NO_SHOW} in its own transaction.
     *
     * @return the owner {@code userId} read under the row lock if transitioned, or empty if skipped
     */
    @Transactional
    public Optional<Long> markNoShow(Long reservationId) {
        Reservation r = reservationRepository.findByIdForUpdate(reservationId).orElse(null);
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        LocalDateTime cutoff = now.minusMinutes(ReservationSlotValidator.CHECKOUT_GRACE_MINUTES);
        if (r == null
                || r.getStatus() != ReservationStatus.CONFIRMED
                || !r.getStartTime().isBefore(cutoff)) {
            return Optional.empty();
        }
        r.markNoShow();
        transferService.cancelPendingTransferIfExists(
                reservationId,
                now,
                null,
                "Auto-cancelled due to no-show",
                "The transfer offer for reservation #" + reservationId + " was cancelled due to no-show.");
        auditService.record(null, "AUTO_NO_SHOW", "Reservation", r.getId(), "Unclaimed 30m after startTime");
        eventPublisher.publishEvent(new SlotFreedEvent(r.getAssetId()));
        return Optional.of(r.getUserId());
    }

    /**
     * Marks a single checked-out reservation as {@code OVERDUE} in its own transaction.
     */
    @Transactional
    public boolean markOverdue(Long reservationId) {
        Reservation r = reservationRepository.findByIdForUpdate(reservationId).orElse(null);
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        // Re-check endTime under FOR UPDATE so a concurrent extendReservation committed before the lock
        // cannot be falsely marked OVERDUE (TOCTOU race fix).
        if (r == null
                || r.getStatus() != ReservationStatus.CHECKED_OUT
                || !r.getEndTime().isBefore(now)) {
            return false;
        }
        catalogApi.lockForBooking(r.getAssetId());
        r.markOverdue();
        auditService.record(null, "MARK_OVERDUE", "Reservation", r.getId(), "Equipment not returned by endTime");
        return true;
    }

    /**
     * Marks a single {@code CONFIRMED} reservation as pickup-reminded under {@code FOR UPDATE}.
     */
    @Transactional
    public Optional<ReminderTarget> markPickupReminded(Long reservationId, int horizonMinutes) {
        Reservation r = reservationRepository.findByIdForUpdate(reservationId).orElse(null);
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        if (r == null
                || r.getStatus() != ReservationStatus.CONFIRMED
                || r.getPickupRemindedAt() != null
                || !r.getStartTime().isAfter(now)
                || r.getStartTime().isAfter(now.plusMinutes(horizonMinutes))) {
            return Optional.empty();
        }
        r.markPickupReminded(now);
        return Optional.of(new ReminderTarget(r.getUserId(), r.getAssetId(), r.getStartTime(), r.getEndTime()));
    }

    /**
     * Marks a single {@code CHECKED_OUT} reservation as return-reminded under {@code FOR UPDATE}.
     */
    @Transactional
    public Optional<ReminderTarget> markReturnReminded(Long reservationId, int horizonMinutes) {
        Reservation r = reservationRepository.findByIdForUpdate(reservationId).orElse(null);
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        if (r == null
                || r.getStatus() != ReservationStatus.CHECKED_OUT
                || r.getReturnRemindedAt() != null
                || !r.getEndTime().isAfter(now)
                || r.getEndTime().isAfter(now.plusMinutes(horizonMinutes))) {
            return Optional.empty();
        }
        r.markReturnReminded(now);
        return Optional.of(new ReminderTarget(r.getUserId(), r.getAssetId(), r.getStartTime(), r.getEndTime()));
    }
}
