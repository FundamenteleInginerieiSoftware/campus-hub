package com.campus.reassignment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.campus.catalog.api.AssetRetiredEvent;
import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.common.error.InvalidParameterException;
import com.campus.incident.api.AssetDamagedEvent;
import com.campus.notification.api.NotificationService;
import com.campus.reassignment.domain.ReassignmentLog;
import com.campus.reassignment.domain.ReassignmentOutcome;
import com.campus.reassignment.domain.ReassignmentTrigger;
import com.campus.reassignment.repository.ReassignmentLogRepository;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import com.campus.reservation.api.SubstituteNoLongerFreeException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.transaction.PlatformTransactionManager;

@ExtendWith(MockitoExtension.class)
class ReassignmentServiceTest {

    private static final Long DAMAGED_ASSET_ID = 10L;
    private static final Long SUBSTITUTE_ASSET_ID = 20L;
    private static final Long INCIDENT_ID = 100L;
    private static final Long USER_ID = 42L;

    // Fixed clock with nanos: 2026-11-02T08:00:00.123456789Z -> In Europe/Bucharest (UTC+2 in winter) this is
    // 2026-11-02T10:00:00.123456789 (Monday)
    private final Clock clock =
            Clock.fixed(Instant.parse("2026-11-02T08:00:00.123456789Z"), ZoneId.of("Europe/Bucharest"));
    private static final LocalDateTime FIXED_NOW = LocalDateTime.of(2026, 11, 2, 10, 0, 0);

    @Mock
    private CatalogApi catalogApi;

    @Mock
    private ReservationApi reservationApi;

    @Mock
    private NotificationService notificationService;

    @Mock
    private ReassignmentLogRepository reassignmentLogRepository;

    @Mock
    private SubstituteStrategy primaryStrategy;

    @Mock
    private SubstituteStrategy secondaryStrategy;

    private ReassignmentService reassignmentService;

    private AssetDamagedEvent event;
    private final AssetSummary damagedAsset =
            new AssetSummary(DAMAGED_ASSET_ID, "Damaged Scope", "DS1054Z", 1L, 100L, AssetStatus.UNDER_MAINTENANCE);
    private final AssetSummary substituteAsset =
            new AssetSummary(SUBSTITUTE_ASSET_ID, "Substitute Scope", "DS1054Z", 1L, 100L, AssetStatus.AVAILABLE);

    @BeforeEach
    void setUp() {
        event = new AssetDamagedEvent(INCIDENT_ID, DAMAGED_ASSET_ID, 999L, clock.instant());
        PlatformTransactionManager transactionManager = mock(PlatformTransactionManager.class);
        ReassignmentBookingProcessor bookingProcessor = new ReassignmentBookingProcessor(
                reservationApi,
                reassignmentLogRepository,
                List.of(primaryStrategy, secondaryStrategy),
                clock,
                transactionManager);
        reassignmentService = new ReassignmentService(
                catalogApi, reservationApi, notificationService, bookingProcessor, reassignmentLogRepository, clock);
    }

    @Test
    @DisplayName("Reassigns booking when strategy finds a free substitute and notifies student")
    void reassignsBookingSuccessfully() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of(substituteAsset));
        when(primaryStrategy.name()).thenReturn("SameModelStrategy");
        when(reservationApi.moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(USER_ID));

        reassignmentService.handle(event);

        verify(reservationApi).moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID);
        ArgumentCaptor<ReassignmentLog> captor = ArgumentCaptor.forClass(ReassignmentLog.class);
        verify(reassignmentLogRepository).save(captor.capture());
        ReassignmentLog savedLog = captor.getValue();
        assertThat(savedLog.getIncidentId()).isEqualTo(INCIDENT_ID);
        assertThat(savedLog.getReservationId()).isEqualTo(1L);
        assertThat(savedLog.getFromAssetId()).isEqualTo(DAMAGED_ASSET_ID);
        assertThat(savedLog.getToAssetId()).isEqualTo(SUBSTITUTE_ASSET_ID);
        assertThat(savedLog.getOutcome()).isEqualTo(ReassignmentOutcome.REASSIGNED);
        assertThat(savedLog.getStrategy()).isEqualTo("SameModelStrategy");
        assertThat(savedLog.getCreatedAt().getNano()).isZero();
        assertThat(savedLog.getCreatedAt()).isEqualTo(LocalDateTime.of(2026, 11, 2, 10, 0, 0));
        verify(notificationService)
                .notifyUser(
                        eq(USER_ID),
                        eq("Reservation Reassigned"),
                        argThat(msg -> msg.contains("Mon, 2 Nov 14:00–16:00")
                                && msg.contains("Damaged Scope")
                                && msg.contains("Substitute Scope")
                                && msg.contains("same model substitute")));
    }

    @Test
    @DisplayName("Notification failure does not throw or prevent reassignment completion")
    void notificationFailureDoesNotRollbackReassignment() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of(substituteAsset));
        when(primaryStrategy.name()).thenReturn("SameModelStrategy");
        when(reservationApi.moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(USER_ID));
        doThrow(new RuntimeException("SES service down"))
                .when(notificationService)
                .notifyUser(any(), any(), any());

        reassignmentService.handle(event);

        verify(reservationApi).moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID);
        verify(reassignmentLogRepository).save(any());
    }

    @Test
    @DisplayName("Falls back to next strategy when candidate is no longer free during move")
    void fallsBackToNextStrategyWhenSubstituteNoLongerFree() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);
        AssetSummary fallbackSubstitute =
                new AssetSummary(30L, "Category Substitute", "DS2000", 1L, 100L, AssetStatus.AVAILABLE);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of(substituteAsset));
        doThrow(new SubstituteNoLongerFreeException("No longer free"))
                .when(reservationApi)
                .moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID);

        when(secondaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of(fallbackSubstitute));
        when(secondaryStrategy.name()).thenReturn("SameCategoryStrategy");
        when(reservationApi.moveToAsset(1L, DAMAGED_ASSET_ID, 30L, "Incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(USER_ID));

        reassignmentService.handle(event);

        verify(reservationApi).moveToAsset(1L, DAMAGED_ASSET_ID, 30L, "Incident #" + INCIDENT_ID);
        verify(reassignmentLogRepository)
                .save(argThat(log -> log.getToAssetId().equals(30L)
                        && log.getOutcome() == ReassignmentOutcome.REASSIGNED
                        && log.getStrategy().equals("SameCategoryStrategy")));
        verify(notificationService)
                .notifyUser(
                        eq(USER_ID),
                        eq("Reservation Reassigned"),
                        eq("Your reservation #1 (Mon, 2 Nov 14:00–16:00) has been moved from Damaged Scope "
                                + "to Category Substitute (same category substitute) due to equipment maintenance."));
    }

    @Test
    @DisplayName("Tries remaining candidates of the same strategy before falling back to next strategy (#149)")
    void triesRemainingCandidatesOfSameStrategyBeforeFallingBack() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);
        AssetSummary secondSameModelSubstitute =
                new AssetSummary(25L, "Second Same-Model Scope", "DS1054Z", 1L, 100L, AssetStatus.AVAILABLE);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), any()))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset))
                .thenReturn(List.of(substituteAsset, secondSameModelSubstitute));
        when(primaryStrategy.name()).thenReturn("SameModelStrategy");

        doThrow(new SubstituteNoLongerFreeException("Candidate 20 raced"))
                .when(reservationApi)
                .moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID);
        when(reservationApi.moveToAsset(1L, DAMAGED_ASSET_ID, 25L, "Incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(USER_ID));

        reassignmentService.handle(event);

        verify(reservationApi).moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID);
        verify(reservationApi).moveToAsset(1L, DAMAGED_ASSET_ID, 25L, "Incident #" + INCIDENT_ID);
        verify(secondaryStrategy, never()).findCandidates(any(), any());
        verify(reassignmentLogRepository)
                .save(argThat(log -> log.getToAssetId().equals(25L)
                        && log.getOutcome() == ReassignmentOutcome.REASSIGNED
                        && log.getStrategy().equals("SameModelStrategy")));
        verify(notificationService)
                .notifyUser(eq(USER_ID), eq("Reservation Reassigned"), contains("Second Same-Model Scope"));
    }

    @Test
    @DisplayName(
            "Candidate that threw in primary strategy is not retried if present in secondary strategy candidates (#149)")
    void candidateAlreadyAttemptedInPrimaryStrategyIsSkippedInSecondaryStrategy() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);
        AssetSummary fallbackSubstitute =
                new AssetSummary(30L, "Category Substitute", "DS2000", 1L, 100L, AssetStatus.AVAILABLE);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), any()))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of(substituteAsset));
        doThrow(new SubstituteNoLongerFreeException("Asset 20 busy"))
                .when(reservationApi)
                .moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID);

        when(secondaryStrategy.findCandidates(booking, damagedAsset))
                .thenReturn(List.of(substituteAsset, fallbackSubstitute));
        when(secondaryStrategy.name()).thenReturn("SameCategoryStrategy");
        when(reservationApi.moveToAsset(1L, DAMAGED_ASSET_ID, 30L, "Incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(USER_ID));

        reassignmentService.handle(event);

        // Candidate 20 was tried only once (in primary strategy) and skipped in secondary strategy
        verify(reservationApi, times(1))
                .moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID);
        verify(reservationApi).moveToAsset(1L, DAMAGED_ASSET_ID, 30L, "Incident #" + INCIDENT_ID);
        verify(reassignmentLogRepository)
                .save(argThat(log -> log.getToAssetId().equals(30L)
                        && log.getOutcome() == ReassignmentOutcome.REASSIGNED
                        && log.getStrategy().equals("SameCategoryStrategy")));
        verify(notificationService)
                .notifyUser(
                        eq(USER_ID),
                        eq("Reservation Reassigned"),
                        eq("Your reservation #1 (Mon, 2 Nov 14:00–16:00) has been moved from Damaged Scope "
                                + "to Category Substitute (same category substitute) due to equipment maintenance."));
    }

    @Test
    @DisplayName("Force cancels booking when no strategy finds a free substitute")
    void forceCancelsWhenNoSubstituteFound() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of());
        when(secondaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of());
        when(reservationApi.forceCancel(1L, DAMAGED_ASSET_ID, "Equipment failure, incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(USER_ID));

        reassignmentService.handle(event);

        verify(reservationApi).forceCancel(1L, DAMAGED_ASSET_ID, "Equipment failure, incident #" + INCIDENT_ID);
        verify(reassignmentLogRepository)
                .save(argThat(log -> log.getIncidentId().equals(INCIDENT_ID)
                        && log.getReservationId().equals(1L)
                        && log.getFromAssetId().equals(DAMAGED_ASSET_ID)
                        && log.getToAssetId() == null
                        && log.getOutcome() == ReassignmentOutcome.FORCE_CANCELLED
                        && log.getStrategy() == null));
        verify(notificationService)
                .notifyUser(
                        eq(USER_ID),
                        eq("Reservation Cancelled"),
                        eq("Your reservation #1 for Damaged Scope (Mon, 2 Nov 14:00–16:00) "
                                + "has been cancelled due to equipment failure (incident #100); "
                                + "no substitute was available."));
    }

    @Test
    @DisplayName("Processes multiple upcoming bookings in chronological start-time order")
    void processesBookingsInStartTimeOrder() {
        LocalDateTime earlierStart = LocalDateTime.of(2026, 11, 2, 10, 0);
        LocalDateTime laterStart = LocalDateTime.of(2026, 11, 2, 14, 0);

        ReservationSummary earlierBooking = new ReservationSummary(
                2L, USER_ID, DAMAGED_ASSET_ID, earlierStart, earlierStart.plusHours(2), ReservationStatus.CONFIRMED);
        ReservationSummary laterBooking = new ReservationSummary(
                1L, USER_ID, DAMAGED_ASSET_ID, laterStart, laterStart.plusHours(2), ReservationStatus.CONFIRMED);

        // List returned in reverse order
        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(laterBooking, earlierBooking));

        when(primaryStrategy.findCandidates(any(), any())).thenReturn(List.of());
        when(secondaryStrategy.findCandidates(any(), any())).thenReturn(List.of());

        reassignmentService.handle(event);

        InOrder inOrder = inOrder(reservationApi);
        inOrder.verify(reservationApi).forceCancel(eq(2L), eq(DAMAGED_ASSET_ID), anyString()); // Earlier booking first!
        inOrder.verify(reservationApi).forceCancel(eq(1L), eq(DAMAGED_ASSET_ID), anyString()); // Later booking second!
    }

    @Test
    @DisplayName("Does not write log or send notification when student cancelled between query and move/forceCancel")
    void skipsLogAndNotificationWhenStudentCancelledInBetween() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of(substituteAsset));
        when(reservationApi.moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID))
                .thenReturn(Optional.empty());

        reassignmentService.handle(event);

        verify(reassignmentLogRepository, never()).save(any());
        verify(notificationService, never()).notifyUser(any(), any(), any());
    }

    @Test
    @DisplayName("Exception during single booking reassignment skips that booking and continues processing others")
    void exceptionOnOneBookingContinuesProcessingRemainingBookings() {
        LocalDateTime start1 = LocalDateTime.of(2026, 11, 2, 12, 0);
        LocalDateTime start2 = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime start3 = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary b1 = new ReservationSummary(
                1L, 10L, DAMAGED_ASSET_ID, start1, start1.plusHours(2), ReservationStatus.CONFIRMED);
        ReservationSummary b2 = new ReservationSummary(
                2L, 20L, DAMAGED_ASSET_ID, start2, start2.plusHours(2), ReservationStatus.CONFIRMED);
        ReservationSummary b3 = new ReservationSummary(
                3L, 30L, DAMAGED_ASSET_ID, start3, start3.plusHours(2), ReservationStatus.CONFIRMED);

        ReassignmentBookingProcessor mockProcessor = mock(ReassignmentBookingProcessor.class);
        ReassignmentService service = new ReassignmentService(
                catalogApi, reservationApi, notificationService, mockProcessor, reassignmentLogRepository, clock);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(b1, b2, b3));

        when(mockProcessor.processSingleBooking(eq(event), eq(b1), eq(damagedAsset)))
                .thenReturn(Optional.of(new ReassignmentBookingProcessor.ReassignmentExecutionResult(
                        ReassignmentOutcome.REASSIGNED, "Sub 1", 10L, "SameModelStrategy")));
        when(mockProcessor.processSingleBooking(eq(event), eq(b2), eq(damagedAsset)))
                .thenThrow(new ObjectOptimisticLockingFailureException("Stale version on b2", new Throwable()));
        when(mockProcessor.processSingleBooking(eq(event), eq(b3), eq(damagedAsset)))
                .thenReturn(Optional.of(new ReassignmentBookingProcessor.ReassignmentExecutionResult(
                        ReassignmentOutcome.REASSIGNED, "Sub 3", 30L, "SameCategoryStrategy")));

        service.handle(event);

        verify(mockProcessor).processSingleBooking(eq(event), eq(b1), eq(damagedAsset));
        verify(mockProcessor).processSingleBooking(eq(event), eq(b2), eq(damagedAsset));
        verify(mockProcessor).processSingleBooking(eq(event), eq(b3), eq(damagedAsset));

        verify(notificationService).notifyUser(eq(10L), eq("Reservation Reassigned"), contains("Sub 1"));
        verify(notificationService).notifyUser(eq(30L), eq("Reservation Reassigned"), contains("Sub 3"));
        verify(notificationService, never()).notifyUser(eq(20L), any(), any());
    }

    @Test
    @DisplayName("getLogs returns paginated response mapped from repository")
    void getLogsReturnsPaginatedResponse() {
        LocalDateTime now = LocalDateTime.of(2026, 11, 2, 10, 0);
        ReassignmentLog logEntry = new ReassignmentLog(
                INCIDENT_ID,
                ReassignmentTrigger.INCIDENT,
                1L,
                DAMAGED_ASSET_ID,
                SUBSTITUTE_ASSET_ID,
                ReassignmentOutcome.REASSIGNED,
                "SameModelStrategy",
                now);

        org.springframework.data.domain.Page<ReassignmentLog> page = new org.springframework.data.domain.PageImpl<>(
                List.of(logEntry), org.springframework.data.domain.PageRequest.of(0, 10), 1);

        when(reassignmentLogRepository.findAll(
                        ArgumentMatchers.<Specification<ReassignmentLog>>any(), any(Pageable.class)))
                .thenReturn(page);
        when(reservationApi.findOwnerIdsByReservationIds(List.of(1L))).thenReturn(Map.of(1L, USER_ID));

        com.campus.common.paging.PageResponse<com.campus.reassignment.web.ReassignmentLogResponse> response =
                reassignmentService.getLogs(null, null, 0, 10);

        assertThat(response.content()).hasSize(1);
        assertThat(response.page()).isEqualTo(0);
        assertThat(response.size()).isEqualTo(10);
        assertThat(response.totalElements()).isEqualTo(1);
        assertThat(response.totalPages()).isEqualTo(1);

        com.campus.reassignment.web.ReassignmentLogResponse item =
                response.content().get(0);
        assertThat(item.incidentId()).isEqualTo(INCIDENT_ID);
        assertThat(item.trigger()).isEqualTo(ReassignmentTrigger.INCIDENT);
        assertThat(item.reservationId()).isEqualTo(1L);
        assertThat(item.userId())
                .as("getLogs must populate userId from ReservationApi batch lookup; see ReassignmentService.getLogs")
                .isEqualTo(USER_ID);
        assertThat(item.fromAssetId()).isEqualTo(DAMAGED_ASSET_ID);
        assertThat(item.toAssetId()).isEqualTo(SUBSTITUTE_ASSET_ID);
        assertThat(item.outcome()).isEqualTo(ReassignmentOutcome.REASSIGNED);
        assertThat(item.strategy()).isEqualTo("SameModelStrategy");
        assertThat(item.createdAt()).isEqualTo(now);
    }

    @Test
    @DisplayName("getLogs rejects huge page offset overflow (#150)")
    void getLogsRejectsHugePageOffsetOverflow() {
        assertThatThrownBy(() -> reassignmentService.getLogs(null, null, 999_999_999, 100))
                .isInstanceOf(InvalidParameterException.class)
                .hasMessageContaining("Page offset exceeds maximum supported value");
    }

    @Test
    @DisplayName("getLogs validates boundary conditions for page and size")
    void getLogsBoundaryValidation() {
        // Negative page
        assertThatThrownBy(() -> reassignmentService.getLogs(null, null, -1, 10))
                .isInstanceOf(InvalidParameterException.class)
                .hasMessageContaining("Page index must not be negative");

        // Size < 1 (0)
        assertThatThrownBy(() -> reassignmentService.getLogs(null, null, 0, 0))
                .isInstanceOf(InvalidParameterException.class)
                .hasMessageContaining("Page size must be between 1 and 100");

        // Size > 100 (101)
        assertThatThrownBy(() -> reassignmentService.getLogs(null, null, 0, 101))
                .isInstanceOf(InvalidParameterException.class)
                .hasMessageContaining("Page size must be between 1 and 100");

        // Overflow: (long) page * size > Integer.MAX_VALUE
        long half = ((long) Integer.MAX_VALUE / 2) + 1;
        assertThatThrownBy(() -> reassignmentService.getLogs(null, null, (int) half, 2))
                .isInstanceOf(InvalidParameterException.class)
                .hasMessageContaining("Page offset exceeds maximum supported value");

        // Valid boundaries: size = 1, size = 100, page * size == Integer.MAX_VALUE
        when(reassignmentLogRepository.findAll(
                        ArgumentMatchers.<Specification<ReassignmentLog>>any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));

        assertThatCode(() -> reassignmentService.getLogs(null, null, 0, 1)).doesNotThrowAnyException();
        assertThatCode(() -> reassignmentService.getLogs(null, null, 0, 100)).doesNotThrowAnyException();
        assertThatCode(() -> reassignmentService.getLogs(null, null, Integer.MAX_VALUE, 1))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName(
            "getLogs forwards non-null Specification, newest-first sort, and deduplicated single batch owner lookup")
    void getLogsForwardsFiltersNewestFirstSortAndBatchOwnerLookup() {
        LocalDateTime now = LocalDateTime.of(2026, 11, 2, 10, 0);
        ReassignmentLog first = new ReassignmentLog(
                INCIDENT_ID,
                ReassignmentTrigger.INCIDENT,
                1L,
                DAMAGED_ASSET_ID,
                SUBSTITUTE_ASSET_ID,
                ReassignmentOutcome.REASSIGNED,
                "SameModelStrategy",
                now);
        ReassignmentLog duplicateReservation = new ReassignmentLog(
                INCIDENT_ID,
                ReassignmentTrigger.INCIDENT,
                1L,
                DAMAGED_ASSET_ID,
                SUBSTITUTE_ASSET_ID,
                ReassignmentOutcome.REASSIGNED,
                "SameModelStrategy",
                now.minusMinutes(1));
        ReassignmentLog unmapped = new ReassignmentLog(
                INCIDENT_ID,
                ReassignmentTrigger.INCIDENT,
                2L,
                DAMAGED_ASSET_ID,
                SUBSTITUTE_ASSET_ID,
                ReassignmentOutcome.REASSIGNED,
                "SameModelStrategy",
                now.minusMinutes(2));

        when(reassignmentLogRepository.findAll(
                        ArgumentMatchers.<Specification<ReassignmentLog>>any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(first, duplicateReservation, unmapped)));
        when(reservationApi.findOwnerIdsByReservationIds(List.of(1L, 2L))).thenReturn(Map.of(1L, USER_ID));

        var response = reassignmentService.getLogs(INCIDENT_ID, ReassignmentOutcome.REASSIGNED, 0, 20);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(reassignmentLogRepository)
                .findAll(ArgumentMatchers.<Specification<ReassignmentLog>>any(), pageableCaptor.capture());
        assertThat(pageableCaptor.getValue().getSort())
                .as(
                        "getLogs must keep createdAt DESC, id DESC order when using Specification; see ReassignmentService.getLogs")
                .isEqualTo(Sort.by(Sort.Direction.DESC, "createdAt", "id"));

        verify(reservationApi, times(1)).findOwnerIdsByReservationIds(List.of(1L, 2L));
        assertThat(response.content())
                .as("getLogs must resolve mapped userId and leave unmapped reservation owners null in one batch call")
                .extracting(com.campus.reassignment.web.ReassignmentLogResponse::userId)
                .containsExactly(USER_ID, USER_ID, null);
    }

    @Test
    @DisplayName("getLogs skips owner batch query on empty pages")
    void getLogsEmptyPageSkipsBatchOwnerLookup() {
        when(reassignmentLogRepository.findAll(
                        ArgumentMatchers.<Specification<ReassignmentLog>>any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));

        var response = reassignmentService.getLogs(null, ReassignmentOutcome.FORCE_CANCELLED, 0, 20);

        assertThat(response.content()).isEmpty();
        verify(reservationApi, never()).findOwnerIdsByReservationIds(any());
    }

    @Test
    @DisplayName("handle(AssetRetiredEvent): reassigns upcoming booking with null incidentId and notifies user (#245)")
    void handleAssetRetiredReassignsWithNullIncidentId() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);
        AssetSummary retiredAsset =
                new AssetSummary(DAMAGED_ASSET_ID, "Scope #1", "DS1054Z", 1L, 1L, AssetStatus.RETIRED);
        AssetRetiredEvent retiredEvent = new AssetRetiredEvent(DAMAGED_ASSET_ID, FIXED_NOW, 1L);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(retiredAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.name()).thenReturn("SAME_MODEL");
        when(primaryStrategy.findCandidates(booking, retiredAsset)).thenReturn(List.of(substituteAsset));
        when(reservationApi.moveToAsset(
                        1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Asset retired #" + DAMAGED_ASSET_ID))
                .thenReturn(Optional.of(USER_ID));

        reassignmentService.handle(retiredEvent);

        verify(reassignmentLogRepository)
                .save(argThat(log -> log.getIncidentId() == null
                        && log.getTrigger() == ReassignmentTrigger.RETIRED
                        && log.getReservationId().equals(1L)
                        && log.getFromAssetId().equals(DAMAGED_ASSET_ID)
                        && log.getToAssetId().equals(SUBSTITUTE_ASSET_ID)
                        && log.getOutcome() == ReassignmentOutcome.REASSIGNED
                        && "SAME_MODEL".equals(log.getStrategy())));
        verify(notificationService)
                .notifyUser(
                        eq(USER_ID),
                        eq("Reservation Reassigned"),
                        eq("Your reservation #1 (Mon, 2 Nov 14:00–16:00) has been moved from Scope #1 "
                                + "to Substitute Scope (SAME_MODEL substitute) because Scope #1 was retired."));
    }

    @Test
    @DisplayName("handle(AssetRetiredEvent): force-cancels with null incidentId when no substitute exists (#245)")
    void handleAssetRetiredForceCancelsWhenNoSubstituteFound() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);
        AssetSummary retiredAsset =
                new AssetSummary(DAMAGED_ASSET_ID, "Scope #1", "DS1054Z", 1L, 1L, AssetStatus.RETIRED);
        AssetRetiredEvent retiredEvent = new AssetRetiredEvent(DAMAGED_ASSET_ID, FIXED_NOW, 1L);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(retiredAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, retiredAsset)).thenReturn(List.of());
        when(secondaryStrategy.findCandidates(booking, retiredAsset)).thenReturn(List.of());
        when(reservationApi.forceCancel(1L, DAMAGED_ASSET_ID, "Equipment retired (asset #" + DAMAGED_ASSET_ID + ")"))
                .thenReturn(Optional.of(USER_ID));

        reassignmentService.handle(retiredEvent);

        verify(reassignmentLogRepository)
                .save(argThat(log -> log.getIncidentId() == null
                        && log.getTrigger() == ReassignmentTrigger.RETIRED
                        && log.getReservationId().equals(1L)
                        && log.getFromAssetId().equals(DAMAGED_ASSET_ID)
                        && log.getToAssetId() == null
                        && log.getOutcome() == ReassignmentOutcome.FORCE_CANCELLED
                        && log.getStrategy() == null));
        verify(notificationService)
                .notifyUser(
                        eq(USER_ID),
                        eq("Reservation Cancelled"),
                        eq("Your reservation #1 for Scope #1 (Mon, 2 Nov 14:00–16:00) "
                                + "has been cancelled because Scope #1 was retired and no substitute was available."));
    }

    @Test
    @DisplayName(
            "handle(AssetDamagedEvent): notifies the locked owner returned by moveToAsset after a concurrent transfer (#362 §2.1)")
    void reassignsAndNotifiesLockedOwnerAfterConcurrentTransfer() {
        Long newOwnerId = 777L;
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        // Stale unlocked snapshot still carries original sender USER_ID.
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of(substituteAsset));
        when(primaryStrategy.name()).thenReturn("SameModelStrategy");
        when(reservationApi.moveToAsset(1L, DAMAGED_ASSET_ID, SUBSTITUTE_ASSET_ID, "Incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(newOwnerId));

        reassignmentService.handle(event);

        verify(notificationService)
                .notifyUser(eq(newOwnerId), eq("Reservation Reassigned"), contains("Substitute Scope"));
        verify(notificationService, never()).notifyUser(eq(USER_ID), any(), any());
    }

    @Test
    @DisplayName(
            "handle(AssetDamagedEvent): notifies the locked owner returned by forceCancel after a concurrent transfer (#362 §2.1)")
    void forceCancelsAndNotifiesLockedOwnerAfterConcurrentTransfer() {
        Long newOwnerId = 777L;
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        LocalDateTime end = LocalDateTime.of(2026, 11, 2, 16, 0);
        ReservationSummary booking =
                new ReservationSummary(1L, USER_ID, DAMAGED_ASSET_ID, start, end, ReservationStatus.CONFIRMED);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(booking));
        when(primaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of());
        when(secondaryStrategy.findCandidates(booking, damagedAsset)).thenReturn(List.of());
        when(reservationApi.forceCancel(1L, DAMAGED_ASSET_ID, "Equipment failure, incident #" + INCIDENT_ID))
                .thenReturn(Optional.of(newOwnerId));

        reassignmentService.handle(event);

        verify(notificationService).notifyUser(eq(newOwnerId), eq("Reservation Cancelled"), contains("cancelled"));
        verify(notificationService, never()).notifyUser(eq(USER_ID), any(), any());
    }

    @Test
    @DisplayName(
            "handle(AssetDamagedEvent): uses clean strategy fallback text when strategy name is null or custom (#399)")
    void usesCleanStrategyFallbackWhenStrategyNameIsNullOrCustom() {
        LocalDateTime start = LocalDateTime.of(2026, 11, 2, 14, 0);
        ReservationSummary b1 = new ReservationSummary(
                1L, 10L, DAMAGED_ASSET_ID, start, start.plusHours(2), ReservationStatus.CONFIRMED);
        ReservationSummary b2 = new ReservationSummary(
                2L, 20L, DAMAGED_ASSET_ID, start.plusHours(2), start.plusHours(4), ReservationStatus.CONFIRMED);

        ReassignmentBookingProcessor mockProcessor = mock(ReassignmentBookingProcessor.class);
        ReassignmentService service = new ReassignmentService(
                catalogApi, reservationApi, notificationService, mockProcessor, reassignmentLogRepository, clock);

        when(catalogApi.getAsset(DAMAGED_ASSET_ID)).thenReturn(damagedAsset);
        when(reservationApi.findUpcomingActiveByAsset(eq(DAMAGED_ASSET_ID), eq(FIXED_NOW)))
                .thenReturn(List.of(b1, b2));
        when(mockProcessor.processSingleBooking(eq(event), eq(b1), eq(damagedAsset)))
                .thenReturn(Optional.of(new ReassignmentBookingProcessor.ReassignmentExecutionResult(
                        ReassignmentOutcome.REASSIGNED, "Sub 1", 10L, null)));
        when(mockProcessor.processSingleBooking(eq(event), eq(b2), eq(damagedAsset)))
                .thenReturn(Optional.of(new ReassignmentBookingProcessor.ReassignmentExecutionResult(
                        ReassignmentOutcome.REASSIGNED, "Sub 2", 20L, "SameRoomStrategy")));

        service.handle(event);

        verify(notificationService)
                .notifyUser(eq(10L), eq("Reservation Reassigned"), contains("(automatic substitute)"));
        verify(notificationService)
                .notifyUser(eq(20L), eq("Reservation Reassigned"), contains("(SameRoomStrategy substitute)"));
    }
}
