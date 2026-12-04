package com.campus.reservation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.notification.api.NotificationService;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.reservation.web.LifecycleSweepSummary;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class ReservationLifecycleServiceTest {

    private static final Long ASSET_ID = 10L;
    private static final Long SUB_ASSET_ID = 20L;

    @Mock
    private ReservationRepository reservationRepository;

    @Mock
    private ReservationService reservationService;

    @Mock
    private ReservationQueryService reservationQueryService;

    @Mock
    private ReservationLifecycleTransitionService transitionService;

    @Mock
    private HoldService holdService;

    @Mock
    private WaitlistService waitlistService;

    @Mock
    private CatalogApi catalogApi;

    @Mock
    private NotificationService notificationService;

    private Clock clock;
    private ReservationLifecycleService lifecycleService;

    @BeforeEach
    void setUp() {
        // 2026-11-02T10:00:00 Europe/Bucharest
        clock = Clock.fixed(Instant.parse("2026-11-02T08:00:00Z"), ZoneId.of("Europe/Bucharest"));
        lifecycleService = new ReservationLifecycleService(
                reservationRepository,
                reservationService,
                reservationQueryService,
                transitionService,
                holdService,
                waitlistService,
                catalogApi,
                notificationService,
                clock);
    }

    @Test
    @DisplayName(
            "runLifecycleSweep releases unclaimed reservations as NO_SHOW and proactively moves threatened bookings on OVERDUE assets")
    void runLifecycleSweepHandlesNoShowsAndOverdueCascade() {
        LocalDateTime now = LocalDateTime.now(clock);

        // 1. Unclaimed reservation that started at 09:00 (> 30m ago)
        Reservation noShowRes = new Reservation(
                101L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 9, 0),
                LocalDateTime.of(2026, 11, 2, 10, 0),
                LocalDateTime.of(2026, 11, 2, 8, 0));
        ReflectionTestUtils.setField(noShowRes, "id", 11L);

        // 2. Checked-out reservation whose endTime was 09:30 (now overdue)
        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);
        overdueRes.checkOut(LocalDateTime.of(2026, 11, 2, 8, 5));

        // 3. Threatened reservation on the same asset starting at 10:30 (within 60m horizon)
        Reservation threatenedRes = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatenedRes, "id", 33L);

        AssetSummary asset = new AssetSummary(ASSET_ID, "Scope 1", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary sub = new AssetSummary(SUB_ASSET_ID, "Scope 2", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of(noShowRes));
        when(transitionService.markNoShow(11L)).thenReturn(Optional.of(101L));
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of(overdueRes));
        when(transitionService.markOverdue(22L)).thenReturn(true);
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now)).thenReturn(List.of(threatenedRes));
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset);
        when(catalogApi.findAvailableByModel("Tek-100", ASSET_ID)).thenReturn(List.of(sub));
        when(reservationQueryService.isAssetFree(
                        SUB_ASSET_ID, threatenedRes.getStartTime(), threatenedRes.getEndTime(), 33L))
                .thenReturn(true);
        when(reservationService.moveToAsset(eq(33L), eq(ASSET_ID), eq(SUB_ASSET_ID), any()))
                .thenReturn(Optional.of(103L));

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.noShowReleasedCount()).isEqualTo(1);
        assertThat(summary.markedOverdueCount()).isEqualTo(1);
        assertThat(summary.preventivelyReassignedCount()).isEqualTo(1);
        assertThat(summary.preventivelyReassignedReservationIds()).containsExactly(33L);

        verify(waitlistService).expireStaleEntries();
        verify(reservationService).moveToAsset(eq(33L), eq(ASSET_ID), eq(SUB_ASSET_ID), any());
        verify(holdService, never()).sweepExpiredHolds(any());
        verify(notificationService).notifyUser(eq(101L), eq("Reservation Marked as No-Show"), any());
        verify(notificationService).notifyUser(eq(102L), eq("Equipment Overdue"), any());
        verify(notificationService)
                .notifyUser(
                        eq(103L),
                        eq("Proactive Reservation Reassignment"),
                        eq(
                                "Because the previous holder has not yet returned Scope 1, your upcoming reservation #33 (Mon, 2 Nov 10:30–12:00) has been proactively moved from Scope 1 to Scope 2 (same model substitute)."));
    }

    @Test
    @DisplayName("Cascade does not move threatened booking when substitute is not free")
    void cascadeDoesNotMoveWhenSubstituteNotFree() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);

        Reservation threatenedRes = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatenedRes, "id", 33L);

        AssetSummary asset = new AssetSummary(ASSET_ID, "Scope 1", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary sub = new AssetSummary(SUB_ASSET_ID, "Scope 2", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of(overdueRes));
        when(transitionService.markOverdue(22L)).thenReturn(true);
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now)).thenReturn(List.of(threatenedRes));
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset);
        when(catalogApi.findAvailableByModel("Tek-100", ASSET_ID)).thenReturn(List.of(sub));
        when(reservationQueryService.isAssetFree(
                        SUB_ASSET_ID, threatenedRes.getStartTime(), threatenedRes.getEndTime(), 33L))
                .thenReturn(false);

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.markedOverdueCount()).isEqualTo(1);
        assertThat(summary.preventivelyReassignedCount()).isZero();
        verify(reservationService, never()).moveToAsset(anyLong(), anyLong(), anyLong(), any());
        verify(notificationService, never()).notifyUser(eq(103L), any(), any());
    }

    @Test
    @DisplayName("Cascade does not send email when moveToAsset returns false (concurrently cancelled)")
    void cascadeDoesNotEmailWhenMoveToAssetReturnsFalse() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);

        Reservation threatenedRes = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatenedRes, "id", 33L);

        AssetSummary asset = new AssetSummary(ASSET_ID, "Scope 1", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary sub = new AssetSummary(SUB_ASSET_ID, "Scope 2", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of(overdueRes));
        when(transitionService.markOverdue(22L)).thenReturn(true);
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now)).thenReturn(List.of(threatenedRes));
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset);
        when(catalogApi.findAvailableByModel("Tek-100", ASSET_ID)).thenReturn(List.of(sub));
        when(reservationQueryService.isAssetFree(
                        SUB_ASSET_ID, threatenedRes.getStartTime(), threatenedRes.getEndTime(), 33L))
                .thenReturn(true);
        when(reservationService.moveToAsset(eq(33L), eq(ASSET_ID), eq(SUB_ASSET_ID), any()))
                .thenReturn(Optional.empty());

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.preventivelyReassignedCount()).isZero();
        assertThat(summary.preventivelyReassignedReservationIds()).isEmpty();
        verify(notificationService, never()).notifyUser(eq(103L), any(), any());
    }

    @Test
    @DisplayName("Cascade does not move booking starting beyond the 60-minute horizon")
    void cascadeDoesNotMoveBookingBeyond60MinuteHorizon() {
        LocalDateTime now = LocalDateTime.now(clock); // 10:00

        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);

        // Starts at 11:30 (90 minutes after 10:00 -> beyond the 60-minute horizon)
        Reservation farFutureRes = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 11, 30),
                LocalDateTime.of(2026, 11, 2, 13, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(farFutureRes, "id", 44L);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of(overdueRes));
        when(transitionService.markOverdue(22L)).thenReturn(true);
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now)).thenReturn(List.of(farFutureRes));

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.markedOverdueCount()).isEqualTo(1);
        assertThat(summary.preventivelyReassignedCount()).isZero();
        verify(catalogApi, never()).getAsset(anyLong());
        verify(reservationService, never()).moveToAsset(anyLong(), anyLong(), anyLong(), any());
    }

    @Test
    @DisplayName(
            "Optimistic-lock failure on one reservation skips its email and still processes remaining reservations")
    void sweepIsolatesOptimisticLockFailurePerReservation() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation r1 = new Reservation(
                201L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 9, 0),
                LocalDateTime.of(2026, 11, 2, 10, 0),
                LocalDateTime.of(2026, 11, 2, 8, 0));
        ReflectionTestUtils.setField(r1, "id", 51L);

        Reservation r2 = new Reservation(
                202L,
                SUB_ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 9, 0),
                LocalDateTime.of(2026, 11, 2, 10, 0),
                LocalDateTime.of(2026, 11, 2, 8, 0));
        ReflectionTestUtils.setField(r2, "id", 52L);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of(r1, r2));
        when(transitionService.markNoShow(51L))
                .thenThrow(new ObjectOptimisticLockingFailureException(Reservation.class, 51L));
        when(transitionService.markNoShow(52L)).thenReturn(Optional.of(202L));
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of());

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.noShowReleasedCount()).isEqualTo(1);
        verify(notificationService, never()).notifyUser(eq(201L), any(), any());
        verify(notificationService).notifyUser(eq(202L), eq("Reservation Marked as No-Show"), any());
    }

    @Test
    @DisplayName(
            "Preventive cascade runs across multiple sweeps: second sweep moves later booking for already-OVERDUE asset")
    void cascadeRunsAcrossMultipleSweepsForAlreadyOverdueAsset() {
        LocalDateTime now1 = LocalDateTime.now(clock); // 10:00

        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);

        // Threatened 1: starts at 10:30 (within 60m horizon of 10:00 sweep)
        Reservation threatened1 = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatened1, "id", 33L);

        // Threatened 2: starts at 11:30 (outside 60m horizon at 10:00, but inside at 11:00)
        Reservation threatened2 = new Reservation(
                104L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 11, 30),
                LocalDateTime.of(2026, 11, 2, 13, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatened2, "id", 44L);

        AssetSummary asset = new AssetSummary(ASSET_ID, "Scope 1", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary sub = new AssetSummary(SUB_ASSET_ID, "Scope 2", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);

        when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset);
        when(catalogApi.findAvailableByModel("Tek-100", ASSET_ID)).thenReturn(List.of(sub));

        // --- Sweep 1: at 10:00 ---
        when(reservationRepository.findConfirmedBeforeCutoff(now1.minusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(now1)).thenReturn(List.of(overdueRes));
        when(transitionService.markOverdue(22L)).thenReturn(true);
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now1))
                .thenReturn(List.of(threatened1, threatened2));
        when(reservationQueryService.isAssetFree(
                        SUB_ASSET_ID, threatened1.getStartTime(), threatened1.getEndTime(), 33L))
                .thenReturn(true);
        when(reservationService.moveToAsset(eq(33L), eq(ASSET_ID), eq(SUB_ASSET_ID), any()))
                .thenReturn(Optional.of(103L));

        LifecycleSweepSummary sweep1 = lifecycleService.runLifecycleSweep();

        assertThat(sweep1.markedOverdueCount()).isEqualTo(1);
        assertThat(sweep1.preventivelyReassignedCount()).isEqualTo(1);
        assertThat(sweep1.preventivelyReassignedReservationIds()).containsExactly(33L);

        // --- Sweep 2: at 11:00 (60 minutes later, equipment still OVERDUE) ---
        Clock clock2 = Clock.fixed(Instant.parse("2026-11-02T09:00:00Z"), ZoneId.of("Europe/Bucharest"));
        ReservationLifecycleService service2 = new ReservationLifecycleService(
                reservationRepository,
                reservationService,
                reservationQueryService,
                transitionService,
                holdService,
                waitlistService,
                catalogApi,
                notificationService,
                clock2);

        LocalDateTime now2 = LocalDateTime.now(clock2); // 11:00
        when(reservationRepository.findConfirmedBeforeCutoff(now2.minusMinutes(30)))
                .thenReturn(List.of());
        // No new expired checkouts, reservation 22L is already OVERDUE
        when(reservationRepository.findCheckedOutPastEnd(now2)).thenReturn(List.of());
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now2)).thenReturn(List.of(threatened2));
        when(reservationQueryService.isAssetFree(
                        SUB_ASSET_ID, threatened2.getStartTime(), threatened2.getEndTime(), 44L))
                .thenReturn(true);
        when(reservationService.moveToAsset(eq(44L), eq(ASSET_ID), eq(SUB_ASSET_ID), any()))
                .thenReturn(Optional.of(104L));

        LifecycleSweepSummary sweep2 = service2.runLifecycleSweep();

        assertThat(sweep2.markedOverdueCount()).isZero(); // Not marked again
        assertThat(sweep2.preventivelyReassignedCount()).isEqualTo(1); // Second booking moved!
        assertThat(sweep2.preventivelyReassignedReservationIds()).containsExactly(44L);

        verify(notificationService).notifyUser(eq(102L), eq("Equipment Overdue"), any());
        verify(notificationService).notifyUser(eq(103L), eq("Proactive Reservation Reassignment"), any());
        verify(notificationService).notifyUser(eq(104L), eq("Proactive Reservation Reassignment"), any());
    }

    @Test
    @DisplayName(
            "Preventive cascade prioritizes same lab room first, then lowest ID, and queries catalog once per overdue asset (#155)")
    void cascadePrioritizesSameLabRoomAndQueriesCatalogOnce() {
        LocalDateTime now = LocalDateTime.now(clock); // 10:00

        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);

        // Two threatened bookings within the 60m horizon on the same overdue asset
        Reservation threatened1 = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 0),
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatened1, "id", 33L);

        Reservation threatened2 = new Reservation(
                104L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 11, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatened2, "id", 44L);

        // Overdue asset is in labRoomId = 100L
        AssetSummary overdueAsset = new AssetSummary(ASSET_ID, "Scope 1", "Tek-100", 1L, 100L, AssetStatus.AVAILABLE);
        // Lower ID (15L) but in a different room (200L)
        AssetSummary differentRoomSub = new AssetSummary(15L, "Scope 15", "Tek-100", 1L, 200L, AssetStatus.AVAILABLE);
        // Non-available unit in the same room (should be filtered out)
        AssetSummary retiredSub = new AssetSummary(18L, "Scope 18", "Tek-100", 1L, 100L, AssetStatus.RETIRED);
        // Same room (100L) with higher ID (25L) -> must win over differentRoomSub (15L)
        AssetSummary sameRoomSub = new AssetSummary(25L, "Scope 25", "Tek-100", 1L, 100L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of());
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now))
                .thenReturn(List.of(threatened1, threatened2));
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(overdueAsset);
        when(catalogApi.findAvailableByModel("Tek-100", ASSET_ID))
                .thenReturn(List.of(differentRoomSub, retiredSub, sameRoomSub));

        // Both substitutes (15L in different room and 25L in same room) are free, so the strategy
        // ordering alone determines that sameRoomSub (25L) is selected first over differentRoomSub (15L).
        when(reservationQueryService.isAssetFree(anyLong(), any(), any(), anyLong()))
                .thenReturn(true);
        when(reservationService.moveToAsset(eq(33L), eq(ASSET_ID), eq(25L), any()))
                .thenReturn(Optional.of(103L));
        when(reservationService.moveToAsset(eq(44L), eq(ASSET_ID), eq(25L), any()))
                .thenReturn(Optional.of(104L));

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.preventivelyReassignedCount()).isEqualTo(2);
        assertThat(summary.preventivelyReassignedReservationIds()).containsExactly(33L, 44L);
        verify(reservationService).moveToAsset(eq(33L), eq(ASSET_ID), eq(25L), any());
        verify(reservationService).moveToAsset(eq(44L), eq(ASSET_ID), eq(25L), any());
        verify(catalogApi).getAsset(ASSET_ID);
        verify(catalogApi).findAvailableByModel("Tek-100", ASSET_ID);
    }

    @Test
    @DisplayName("Preventive cascade catches RuntimeException during moveToAsset and skips to return false")
    void preventiveMoveSkipsWhenMoveToAssetThrowsRuntimeException() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);

        Reservation threatened = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatened, "id", 33L);

        AssetSummary overdueAsset = new AssetSummary(ASSET_ID, "Scope 1", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary sub = new AssetSummary(SUB_ASSET_ID, "Scope 2", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedBeforeCutoff(any())).thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(any())).thenReturn(List.of());
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now)).thenReturn(List.of(threatened));
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(overdueAsset);
        when(catalogApi.findAvailableByModel("Tek-100", ASSET_ID)).thenReturn(List.of(sub));
        when(reservationQueryService.isAssetFree(eq(SUB_ASSET_ID), any(), any(), eq(33L)))
                .thenReturn(true);
        when(reservationService.moveToAsset(eq(33L), eq(ASSET_ID), eq(SUB_ASSET_ID), any()))
                .thenThrow(new RuntimeException("Concurrent conflict"));

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.preventivelyReassignedCount()).isZero();
        assertThat(summary.preventivelyReassignedReservationIds()).isEmpty();
        verify(notificationService, never()).notifyUser(anyLong(), any(), any());
    }

    @Test
    @DisplayName("sweepExpiredHolds: delegates to holdService and returns count")
    void sweepExpiredHolds_delegatesToServiceAndReturnsCount() {
        LocalDateTime expectedNow = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        when(holdService.sweepExpiredHolds(expectedNow)).thenReturn(5);

        int swept = lifecycleService.sweepExpiredHolds();

        assertThat(swept)
                .as(
                        "sweep expired holds: lifecycle scheduled runner must return count of holds swept; see ReservationLifecycleService.sweepExpiredHolds")
                .isEqualTo(5);
        verify(holdService).sweepExpiredHolds(expectedNow);
    }

    @Test
    @DisplayName(
            "processNoShows notifies the owner read under the FOR UPDATE lock rather than the stale unlocked read (#346)")
    void processNoShowsNotifiesLockedRowOwnerRatherThanStaleUnlockedRead() {
        LocalDateTime now = LocalDateTime.now(clock);
        Reservation staleSnapshot =
                new Reservation(101L, ASSET_ID, now.minusHours(1), now.plusHours(1), now.minusHours(2));
        ReflectionTestUtils.setField(staleSnapshot, "id", 77L);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of(staleSnapshot));
        // Simulate a concurrent transfer before markNoShow acquired FOR UPDATE: locked row now belongs to 202L.
        when(transitionService.markNoShow(77L)).thenReturn(Optional.of(202L));
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of());

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.noShowReleasedCount())
                .as(
                        "no-show sweep must count the transitioned reservation; see ReservationLifecycleService.processNoShows")
                .isEqualTo(1);
        verify(notificationService).notifyUser(eq(202L), eq("Reservation Marked as No-Show"), any());
        verify(notificationService, never()).notifyUser(eq(101L), any(), any());
    }

    @Test
    @DisplayName(
            "Preventive cascade notifies the locked owner returned by moveToAsset rather than the stale unlocked read (#362 §2.1)")
    void cascadeNotifiesLockedOwnerAfterConcurrentTransfer() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation overdueRes = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 0),
                LocalDateTime.of(2026, 11, 2, 9, 30),
                LocalDateTime.of(2026, 11, 1, 12, 0));
        ReflectionTestUtils.setField(overdueRes, "id", 22L);

        // Stale unlocked read still shows original owner 103L before concurrent acceptTransfer changed it to 205L.
        Reservation threatenedRes = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 15, 0));
        ReflectionTestUtils.setField(threatenedRes, "id", 33L);

        AssetSummary asset = new AssetSummary(ASSET_ID, "Scope 1", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary sub = new AssetSummary(SUB_ASSET_ID, "Scope 2", "Tek-100", 1L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of());
        when(reservationRepository.findByStatus(ReservationStatus.OVERDUE)).thenReturn(List.of(overdueRes));
        when(reservationRepository.findUpcomingConfirmedByAsset(ASSET_ID, now)).thenReturn(List.of(threatenedRes));
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset);
        when(catalogApi.findAvailableByModel("Tek-100", ASSET_ID)).thenReturn(List.of(sub));
        when(reservationQueryService.isAssetFree(
                        SUB_ASSET_ID, threatenedRes.getStartTime(), threatenedRes.getEndTime(), 33L))
                .thenReturn(true);
        when(reservationService.moveToAsset(eq(33L), eq(ASSET_ID), eq(SUB_ASSET_ID), any()))
                .thenReturn(Optional.of(205L));

        LifecycleSweepSummary summary = lifecycleService.runLifecycleSweep();

        assertThat(summary.preventivelyReassignedCount())
                .as(
                        "preventive cascade must count the moved reservation; see ReservationLifecycleService.tryPreventiveMove")
                .isEqualTo(1);
        verify(notificationService).notifyUser(eq(205L), eq("Proactive Reservation Reassignment"), any());
        verify(notificationService, never()).notifyUser(eq(103L), any(), any());
    }

    @Test
    @DisplayName("runLifecycleSweep triggers waitlist promotion for assets that still have WAITING entries (#350)")
    void runLifecycleSweepPromotesAssetsWithWaitingEntries() {
        LocalDateTime now = LocalDateTime.now(clock);
        when(reservationRepository.findConfirmedBeforeCutoff(now.minusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutPastEnd(now)).thenReturn(List.of());
        when(waitlistService.findAssetIdsWithWaitingEntries()).thenReturn(List.of(ASSET_ID, SUB_ASSET_ID));

        lifecycleService.runLifecycleSweep();

        verify(waitlistService).expireStaleEntries();
        verify(waitlistService).processPromotionsForAsset(ASSET_ID);
        verify(waitlistService).processPromotionsForAsset(SUB_ASSET_ID);
    }

    @Test
    @DisplayName("sendUpcomingReminders sends pickup (~30m) and return (~15m) reminders with asset names (#406)")
    void sendUpcomingRemindersSendsPickupAndReturnReminders() {
        LocalDateTime now = LocalDateTime.now(clock); // 10:00

        Reservation pickupDue = new Reservation(
                101L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(pickupDue, "id", 41L);

        Reservation returnDue = new Reservation(
                102L,
                SUB_ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 30),
                LocalDateTime.of(2026, 11, 2, 10, 15),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(returnDue, "id", 42L);
        returnDue.checkOut(LocalDateTime.of(2026, 11, 2, 8, 35));

        AssetSummary asset1 = new AssetSummary(ASSET_ID, "Rigol Scope 1", "DS1054Z", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary asset2 = new AssetSummary(SUB_ASSET_ID, "Fluke DMM", "87V", 2L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedDueForPickupReminder(now, now.plusMinutes(30)))
                .thenReturn(List.of(pickupDue));
        when(reservationRepository.findCheckedOutDueForReturnReminder(now, now.plusMinutes(15)))
                .thenReturn(List.of(returnDue));
        when(catalogApi.findAssetsByIds(any())).thenReturn(Map.of(ASSET_ID, asset1, SUB_ASSET_ID, asset2));
        when(transitionService.markPickupReminded(41L, 30))
                .thenReturn(Optional.of(new ReservationLifecycleTransitionService.ReminderTarget(
                        101L, ASSET_ID, pickupDue.getStartTime(), pickupDue.getEndTime())));
        when(transitionService.markReturnReminded(42L, 15))
                .thenReturn(Optional.of(new ReservationLifecycleTransitionService.ReminderTarget(
                        102L, SUB_ASSET_ID, returnDue.getStartTime(), returnDue.getEndTime())));

        int sent = lifecycleService.sendUpcomingReminders();

        assertThat(sent)
                .as(
                        "sendUpcomingReminders must count both pickup and return reminders sent; see ReservationLifecycleService.sendUpcomingReminders")
                .isEqualTo(2);
        verify(catalogApi).findAssetsByIds(Set.of(ASSET_ID, SUB_ASSET_ID));
        verify(notificationService)
                .notifyUser(
                        eq(101L),
                        eq("Upcoming Equipment Pickup"),
                        eq(
                                "Reminder: pick up Rigol Scope 1 at 10:30 (reservation #41). Open Pickup pass in the app to show your desk code."));
        verify(notificationService)
                .notifyUser(
                        eq(102L),
                        eq("Equipment Return Due Soon"),
                        eq("Reminder: please return Fluke DMM by 10:15 (reservation #42)."));
    }

    @Test
    @DisplayName("sendUpcomingReminders returns 0 without querying CatalogApi when no reminders are due (#406)")
    void sendUpcomingRemindersReturnsZeroWhenNothingDue() {
        LocalDateTime now = LocalDateTime.now(clock);
        when(reservationRepository.findConfirmedDueForPickupReminder(now, now.plusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutDueForReturnReminder(now, now.plusMinutes(15)))
                .thenReturn(List.of());

        int sent = lifecycleService.sendUpcomingReminders();

        assertThat(sent)
                .as(
                        "no due reminders must short-circuit before loading catalog assets; see ReservationLifecycleService.sendUpcomingReminders")
                .isZero();
        verifyNoInteractions(catalogApi, reservationService, notificationService);
    }

    @Test
    @DisplayName("sendUpcomingReminders processes return reminders even when no pickup reminders are due (#406)")
    void sendUpcomingRemindersProcessesReturnOnlyWhenPickupListEmpty() {
        LocalDateTime now = LocalDateTime.now(clock);
        Reservation returnDue = new Reservation(
                102L,
                SUB_ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 30),
                LocalDateTime.of(2026, 11, 2, 10, 15),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(returnDue, "id", 43L);
        returnDue.checkOut(LocalDateTime.of(2026, 11, 2, 8, 35));

        AssetSummary asset2 = new AssetSummary(SUB_ASSET_ID, "Fluke DMM", "87V", 2L, 1L, AssetStatus.AVAILABLE);
        when(reservationRepository.findConfirmedDueForPickupReminder(now, now.plusMinutes(30)))
                .thenReturn(List.of());
        when(reservationRepository.findCheckedOutDueForReturnReminder(now, now.plusMinutes(15)))
                .thenReturn(List.of(returnDue));
        when(catalogApi.findAssetsByIds(Set.of(SUB_ASSET_ID))).thenReturn(Map.of(SUB_ASSET_ID, asset2));
        when(transitionService.markReturnReminded(43L, 15))
                .thenReturn(Optional.of(new ReservationLifecycleTransitionService.ReminderTarget(
                        102L, SUB_ASSET_ID, returnDue.getStartTime(), returnDue.getEndTime())));

        int sent = lifecycleService.sendUpcomingReminders();

        assertThat(sent)
                .as(
                        "return reminders must still run when pickup list is empty; see ReservationLifecycleService.sendUpcomingReminders")
                .isEqualTo(1);
        verify(notificationService)
                .notifyUser(
                        eq(102L),
                        eq("Equipment Return Due Soon"),
                        eq("Reminder: please return Fluke DMM by 10:15 (reservation #43)."));
    }

    @Test
    @DisplayName(
            "sendUpcomingReminders skips already-reminded rows and continues when one row fails concurrently (#406)")
    void sendUpcomingRemindersSkipsAlreadyRemindedAndContinuesOnConcurrentError() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation concurrentPickup = new Reservation(
                101L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 20),
                LocalDateTime.of(2026, 11, 2, 11, 20),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(concurrentPickup, "id", 51L);

        Reservation alreadyRemindedReturn = new Reservation(
                102L,
                SUB_ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 8, 30),
                LocalDateTime.of(2026, 11, 2, 10, 10),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(alreadyRemindedReturn, "id", 52L);

        when(reservationRepository.findConfirmedDueForPickupReminder(now, now.plusMinutes(30)))
                .thenReturn(List.of(concurrentPickup));
        when(reservationRepository.findCheckedOutDueForReturnReminder(now, now.plusMinutes(15)))
                .thenReturn(List.of(alreadyRemindedReturn));
        when(catalogApi.findAssetsByIds(any())).thenThrow(new RuntimeException("Catalog unreachable"));
        when(transitionService.markPickupReminded(51L, 30))
                .thenThrow(new ObjectOptimisticLockingFailureException(Reservation.class, 51L));
        when(transitionService.markReturnReminded(52L, 15)).thenReturn(Optional.empty());

        int sent = lifecycleService.sendUpcomingReminders();

        assertThat(sent)
                .as(
                        "skipped/errored reminders must not increment sentCount or emit emails; see ReservationLifecycleService.sendUpcomingReminders")
                .isZero();
        verify(notificationService, never()).notifyUser(anyLong(), any(), any());
    }

    @Test
    @DisplayName("sendUpcomingReminders falls back to catalogApi.getAsset when booking moved before locking")
    void sendUpcomingRemindersFallsBackWhenBookingReassignedBeforeLock() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation pickupDue = new Reservation(
                101L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 25),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(pickupDue, "id", 61L);

        AssetSummary originalAsset =
                new AssetSummary(ASSET_ID, "Broken Scope", "DS1054Z", 1L, 1L, AssetStatus.UNDER_MAINTENANCE);
        AssetSummary movedSubstitute =
                new AssetSummary(SUB_ASSET_ID, "Backup Scope", "DS1054Z", 1L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedDueForPickupReminder(now, now.plusMinutes(30)))
                .thenReturn(List.of(pickupDue));
        when(reservationRepository.findCheckedOutDueForReturnReminder(now, now.plusMinutes(15)))
                .thenReturn(List.of());
        when(catalogApi.findAssetsByIds(Set.of(ASSET_ID))).thenReturn(Map.of(ASSET_ID, originalAsset));
        when(transitionService.markPickupReminded(61L, 30))
                .thenReturn(Optional.of(new ReservationLifecycleTransitionService.ReminderTarget(
                        101L, SUB_ASSET_ID, pickupDue.getStartTime(), pickupDue.getEndTime())));
        when(catalogApi.getAsset(SUB_ASSET_ID)).thenReturn(movedSubstitute);

        int sent = lifecycleService.sendUpcomingReminders();

        assertThat(sent)
                .as(
                        "moved reminder must succeed using fallback asset name; see ReservationLifecycleService.sendUpcomingReminders")
                .isEqualTo(1);
        verify(catalogApi).getAsset(SUB_ASSET_ID);
        verify(notificationService)
                .notifyUser(
                        eq(101L),
                        eq("Upcoming Equipment Pickup"),
                        eq(
                                "Reminder: pick up Backup Scope at 10:25 (reservation #61). Open Pickup pass in the app to show your desk code."));
    }

    @Test
    @DisplayName("sendUpcomingReminders caches fallback substitute assets and falls back cleanly on null")
    void sendUpcomingRemindersCachesFallbackSubstituteAssetAndHandlesNullFallback() {
        LocalDateTime now = LocalDateTime.now(clock);

        Reservation firstMoved = new Reservation(
                101L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 20),
                LocalDateTime.of(2026, 11, 2, 11, 0),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(firstMoved, "id", 71L);

        Reservation secondMoved = new Reservation(
                102L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 25),
                LocalDateTime.of(2026, 11, 2, 11, 30),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(secondMoved, "id", 72L);

        Reservation missingFallback = new Reservation(
                103L,
                ASSET_ID,
                LocalDateTime.of(2026, 11, 2, 10, 30),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                LocalDateTime.of(2026, 11, 1, 14, 0));
        ReflectionTestUtils.setField(missingFallback, "id", 73L);

        AssetSummary originalAsset =
                new AssetSummary(ASSET_ID, "Broken Scope", "DS1054Z", 1L, 1L, AssetStatus.UNDER_MAINTENANCE);
        AssetSummary movedSubstitute =
                new AssetSummary(SUB_ASSET_ID, "Backup Scope", "DS1054Z", 1L, 1L, AssetStatus.AVAILABLE);

        when(reservationRepository.findConfirmedDueForPickupReminder(now, now.plusMinutes(30)))
                .thenReturn(List.of(firstMoved, secondMoved, missingFallback));
        when(reservationRepository.findCheckedOutDueForReturnReminder(now, now.plusMinutes(15)))
                .thenReturn(List.of());
        when(catalogApi.findAssetsByIds(Set.of(ASSET_ID))).thenReturn(Map.of(ASSET_ID, originalAsset));
        when(transitionService.markPickupReminded(71L, 30))
                .thenReturn(Optional.of(new ReservationLifecycleTransitionService.ReminderTarget(
                        101L, SUB_ASSET_ID, firstMoved.getStartTime(), firstMoved.getEndTime())));
        when(transitionService.markPickupReminded(72L, 30))
                .thenReturn(Optional.of(new ReservationLifecycleTransitionService.ReminderTarget(
                        102L, SUB_ASSET_ID, secondMoved.getStartTime(), secondMoved.getEndTime())));
        when(transitionService.markPickupReminded(73L, 30))
                .thenReturn(Optional.of(new ReservationLifecycleTransitionService.ReminderTarget(
                        103L, 999L, missingFallback.getStartTime(), missingFallback.getEndTime())));
        when(catalogApi.getAsset(SUB_ASSET_ID)).thenReturn(movedSubstitute);
        when(catalogApi.getAsset(999L)).thenReturn(null);

        int sent = lifecycleService.sendUpcomingReminders();

        assertThat(sent)
                .as(
                        "moved and null-fallback reminders must all be delivered; see ReservationLifecycleService.sendUpcomingReminders")
                .isEqualTo(3);
        // Mockito's single-arg verify asserts exact invocation count of 1 (proving cache reuse).
        verify(catalogApi).getAsset(SUB_ASSET_ID);
        verify(notificationService)
                .notifyUser(
                        eq(102L),
                        eq("Upcoming Equipment Pickup"),
                        eq(
                                "Reminder: pick up Backup Scope at 10:25 (reservation #72). Open Pickup pass in the app to show your desk code."));
        verify(notificationService)
                .notifyUser(
                        eq(103L),
                        eq("Upcoming Equipment Pickup"),
                        eq(
                                "Reminder: pick up Asset #999 at 10:30 (reservation #73). Open Pickup pass in the app to show your desk code."));
    }
}
