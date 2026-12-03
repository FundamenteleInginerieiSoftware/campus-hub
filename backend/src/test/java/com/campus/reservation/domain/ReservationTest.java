package com.campus.reservation.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.campus.common.error.InvalidStateTransitionException;
import com.campus.reservation.api.ReservationStatus;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class ReservationTest {

    private final LocalDateTime now = LocalDateTime.of(2026, 10, 25, 10, 0);
    private final LocalDateTime start = LocalDateTime.of(2026, 10, 25, 14, 0);
    private final LocalDateTime end = LocalDateTime.of(2026, 10, 25, 16, 0);

    private Reservation reservation;

    @BeforeEach
    void setUp() {
        reservation = new Reservation(1L, 10L, start, end, now);
    }

    private Reservation createReservationInStatus(ReservationStatus status) {
        Reservation r = new Reservation(1L, 10L, start, end, now);
        switch (status) {
            case CONFIRMED -> {}
            case CHECKED_OUT -> r.checkOut(now.plusHours(1));
            case RETURNED -> {
                r.checkOut(now.plusHours(1));
                r.returnItem(now.plusHours(2));
            }
            case CANCELLED -> r.cancel(now.plusHours(1), "Cancelled");
            case FORCE_CANCELLED -> r.forceCancel(now.plusHours(1), "Force cancelled");
            case OVERDUE -> {
                r.checkOut(now.plusHours(1));
                r.markOverdue();
            }
            case NO_SHOW -> r.markNoShow();
        }
        return r;
    }

    @Test
    @DisplayName("New reservation is CONFIRMED with safe initial fields")
    void newReservationIsConfirmed() {
        assertEquals(ReservationStatus.CONFIRMED, reservation.getStatus());
        assertEquals(1L, reservation.getUserId());
        assertEquals(10L, reservation.getAssetId());
        assertNull(reservation.getOriginalAssetId());
        assertEquals(start, reservation.getStartTime());
        assertEquals(end, reservation.getEndTime());
        assertEquals(now, reservation.getCreatedAt());
        assertNull(reservation.getCheckedOutAt());
        assertNull(reservation.getReturnedAt());
        assertNull(reservation.getCancelledAt());
        assertNull(reservation.getCancelReason());
    }

    @Test
    @DisplayName("checkOut sets CHECKED_OUT and checkedOutAt from CONFIRMED")
    void checkOutValidFromConfirmed() {
        LocalDateTime checkOutTime = now.plusHours(4);
        reservation.checkOut(checkOutTime);

        assertEquals(ReservationStatus.CHECKED_OUT, reservation.getStatus());
        assertEquals(checkOutTime, reservation.getCheckedOutAt());
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CHECKED_OUT", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("checkOut throws InvalidStateTransitionException from non-CONFIRMED statuses")
    void checkOutInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.checkOut(now.plusHours(4)))
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("returnItem sets RETURNED and returnedAt from CHECKED_OUT")
    void returnItemValidFromCheckedOut() {
        reservation.checkOut(now.plusHours(4));
        LocalDateTime returnTime = now.plusHours(6);

        reservation.returnItem(returnTime);

        assertEquals(ReservationStatus.RETURNED, reservation.getStatus());
        assertEquals(returnTime, reservation.getReturnedAt());
    }

    @Test
    @DisplayName("returnItem sets RETURNED and returnedAt from OVERDUE")
    void returnItemValidFromOverdue() {
        reservation.checkOut(now.plusHours(4));
        reservation.markOverdue();
        LocalDateTime returnTime = now.plusHours(8);

        reservation.returnItem(returnTime);

        assertEquals(ReservationStatus.RETURNED, reservation.getStatus());
        assertEquals(returnTime, reservation.getReturnedAt());
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CONFIRMED", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "NO_SHOW"})
    @DisplayName("returnItem throws InvalidStateTransitionException when not CHECKED_OUT or OVERDUE")
    void returnItemInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.returnItem(now.plusHours(6)))
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("cancel sets CANCELLED, cancelledAt, and cancelReason from CONFIRMED")
    void cancelValidFromConfirmed() {
        LocalDateTime cancelTime = now.plusHours(1);
        String reason = "User changed mind";

        reservation.cancel(cancelTime, reason);

        assertEquals(ReservationStatus.CANCELLED, reservation.getStatus());
        assertEquals(cancelTime, reservation.getCancelledAt());
        assertEquals(reason, reservation.getCancelReason());
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CHECKED_OUT", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("cancel throws InvalidStateTransitionException from non-CONFIRMED statuses")
    void cancelInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.cancel(now, "Reason"))
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("forceCancel sets FORCE_CANCELLED, cancelledAt, and cancelReason from CONFIRMED")
    void forceCancelValidFromConfirmed() {
        LocalDateTime cancelTime = now.plusHours(2);
        String reason = "Asset damaged in prior incident";

        reservation.forceCancel(cancelTime, reason);

        assertEquals(ReservationStatus.FORCE_CANCELLED, reservation.getStatus());
        assertEquals(cancelTime, reservation.getCancelledAt());
        assertEquals(reason, reservation.getCancelReason());
    }

    @Test
    @DisplayName("forceCancel is idempotent when reservation is already FORCE_CANCELLED")
    void forceCancelIsIdempotent() {
        LocalDateTime cancelTime = now.plusHours(2);
        String reason = "Initial force cancel";
        reservation.forceCancel(cancelTime, reason);

        // Second call with different reason/time should return silently without throwing
        reservation.forceCancel(now.plusHours(3), "Second force cancel");

        assertEquals(ReservationStatus.FORCE_CANCELLED, reservation.getStatus());
        assertEquals(cancelTime, reservation.getCancelledAt());
        assertEquals(reason, reservation.getCancelReason());
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CHECKED_OUT", "RETURNED", "CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("forceCancel throws InvalidStateTransitionException from non-CONFIRMED statuses")
    void forceCancelInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.forceCancel(now, "Reason"))
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("moveTo updates assetId and records originalAssetId from CONFIRMED")
    void moveToValidFromConfirmed() {
        Long originalId = reservation.getAssetId();
        Long newAssetId = 20L;

        reservation.moveTo(newAssetId);

        assertEquals(newAssetId, reservation.getAssetId());
        assertEquals(originalId, reservation.getOriginalAssetId());
    }

    @Test
    @DisplayName("moveTo preserves originalAssetId when moved multiple times")
    void moveToPreservesOriginalAssetIdOnMultipleMoves() {
        Long originalId = reservation.getAssetId();

        reservation.moveTo(20L);
        reservation.moveTo(30L);

        assertEquals(30L, reservation.getAssetId());
        assertEquals(originalId, reservation.getOriginalAssetId());
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CHECKED_OUT", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("moveTo throws InvalidStateTransitionException from non-CONFIRMED statuses")
    void moveToInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.moveTo(99L))
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("markNoShow sets NO_SHOW status from CONFIRMED")
    void markNoShowValidFromConfirmed() {
        reservation.markNoShow();
        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.NO_SHOW);
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CHECKED_OUT", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("markNoShow throws InvalidStateTransitionException from non-CONFIRMED statuses")
    void markNoShowInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(r::markNoShow)
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("markOverdue sets OVERDUE status from CHECKED_OUT")
    void markOverdueValidFromCheckedOut() {
        reservation.checkOut(now.plusHours(4));
        reservation.markOverdue();
        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.OVERDUE);
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CONFIRMED", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("markOverdue throws InvalidStateTransitionException from non-CHECKED_OUT statuses")
    void markOverdueInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(r::markOverdue)
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("extendEndTime: updates endTime when status is CONFIRMED or CHECKED_OUT")
    void extendEndTime_success() {
        LocalDateTime newEnd = end.plusHours(1);
        reservation.extendEndTime(newEnd);
        assertThat(reservation.getEndTime()).isEqualTo(newEnd);

        Reservation checkedOut = createReservationInStatus(ReservationStatus.CHECKED_OUT);
        checkedOut.extendEndTime(newEnd);
        assertThat(checkedOut.getEndTime()).isEqualTo(newEnd);

        assertThatThrownBy(() -> reservation.extendEndTime(end))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("newEndTime must be after current endTime");

        assertThatThrownBy(() -> reservation.extendEndTime(end.minusMinutes(30)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("newEndTime must be after current endTime");

        assertThatThrownBy(() -> reservation.extendEndTime(null)).isInstanceOf(NullPointerException.class);
    }

    @Test
    @DisplayName("transferOwnership: changes userId when reservation is in CONFIRMED status")
    void transferOwnershipValidFromConfirmed() {
        reservation.transferOwnership(88L);
        assertThat(reservation.getUserId()).isEqualTo(88L);

        assertThatThrownBy(() -> reservation.transferOwnership(null))
                .isInstanceOf(NullPointerException.class)
                .hasMessageContaining("newUserId must not be null");
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("extendEndTime: throws InvalidStateTransitionException from non-CONFIRMED/CHECKED_OUT statuses")
    void extendEndTime_invalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.extendEndTime(end.plusHours(1)))
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CHECKED_OUT", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("transferOwnership throws InvalidStateTransitionException from non-CONFIRMED statuses")
    void transferOwnershipInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.transferOwnership(88L))
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CHECKED_OUT", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("markPickupReminded throws InvalidStateTransitionException from non-CONFIRMED statuses")
    void markPickupRemindedInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.markPickupReminded(now))
                .as("pickup reminders apply only to CONFIRMED bookings; see Reservation.markPickupReminded")
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @ParameterizedTest
    @EnumSource(
            value = ReservationStatus.class,
            names = {"CONFIRMED", "RETURNED", "CANCELLED", "FORCE_CANCELLED", "OVERDUE", "NO_SHOW"})
    @DisplayName("markReturnReminded throws InvalidStateTransitionException from non-CHECKED_OUT statuses")
    void markReturnRemindedInvalidFromOtherStatuses(ReservationStatus initialStatus) {
        Reservation r = createReservationInStatus(initialStatus);

        assertThatThrownBy(() -> r.markReturnReminded(now))
                .as("return reminders apply only to CHECKED_OUT bookings; see Reservation.markReturnReminded")
                .isInstanceOf(InvalidStateTransitionException.class)
                .hasFieldOrPropertyWithValue("code", "INVALID_RESERVATION_STATUS_TRANSITION");
    }

    @Test
    @DisplayName("extendEndTime clears returnRemindedAt and transferOwnership clears pickupRemindedAt (#406)")
    void reminderTimestampsResetOnExtendAndTransfer() {
        Reservation checkedOut = createReservationInStatus(ReservationStatus.CHECKED_OUT);
        checkedOut.markReturnReminded(end.minusMinutes(10));
        checkedOut.extendEndTime(end.plusHours(1));

        assertThat(checkedOut.getReturnRemindedAt())
                .as(
                        "extending endTime must reset returnRemindedAt so a new return reminder fires; see Reservation.extendEndTime")
                .isNull();

        reservation.markPickupReminded(start.minusMinutes(20));
        reservation.transferOwnership(88L);

        assertThat(reservation.getPickupRemindedAt())
                .as(
                        "transferring ownership must reset pickupRemindedAt for the new student; see Reservation.transferOwnership")
                .isNull();
    }
}
