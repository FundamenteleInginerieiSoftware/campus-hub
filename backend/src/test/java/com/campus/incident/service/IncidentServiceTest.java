package com.campus.incident.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.description;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.common.audit.AuditService;
import com.campus.common.error.BadRequestException;
import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.InvalidParameterException;
import com.campus.common.error.InvalidStateTransitionException;
import com.campus.common.error.NotFoundException;
import com.campus.common.error.PayloadTooLargeException;
import com.campus.common.paging.PageResponse;
import com.campus.incident.api.AssetDamagedEvent;
import com.campus.incident.domain.IncidentReport;
import com.campus.incident.domain.IncidentReport.IncidentSeverity;
import com.campus.incident.domain.IncidentReport.IncidentStatus;
import com.campus.incident.repository.IncidentReportRepository;
import com.campus.incident.web.CreateIncidentRequest;
import com.campus.incident.web.IncidentResponse;
import com.campus.notification.api.NotificationService;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import com.campus.storage.api.StorageService;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@ExtendWith(MockitoExtension.class)
class IncidentServiceTest {

    private static final Long ASSET_ID = 10L;

    @Mock
    private IncidentReportRepository incidentReportRepository;

    @Mock
    private CatalogApi catalogApi;

    @Mock
    private ReservationApi reservationApi;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @Mock
    private AuditService auditService;

    @Mock
    private StorageService storageService;

    @Mock
    private NotificationService notificationService;

    private Clock clock;
    private IncidentService incidentService;
    private final Long adminId = 99L;
    private final Long reporterId = 42L;

    @BeforeEach
    void setUp() {
        // 123 ms on purpose: the service must cut the time to whole seconds.
        clock = Clock.fixed(Instant.parse("2026-10-25T12:00:00.123Z"), ZoneId.of("UTC"));
        incidentService = new IncidentService(
                incidentReportRepository,
                catalogApi,
                reservationApi,
                eventPublisher,
                auditService,
                storageService,
                notificationService,
                clock);
    }

    private LocalDateTime nowInSeconds() {
        return LocalDateTime.of(2026, 10, 25, 12, 0, 0);
    }

    private IncidentReport incident(Long id, IncidentStatus status) {
        return incident(id, status, IncidentSeverity.HIGH);
    }

    private IncidentReport incident(Long id, IncidentStatus status, IncidentSeverity severity) {
        IncidentReport report = new IncidentReport(
                ASSET_ID,
                null,
                reporterId,
                "Defect",
                severity,
                null,
                nowInSeconds().minusHours(1));
        ReflectionTestUtils.setField(report, "id", id);
        ReflectionTestUtils.setField(report, "status", status);
        return report;
    }

    private static AssetSummary asset(AssetStatus status) {
        return new AssetSummary(ASSET_ID, "Oscilloscope", "DS1054Z", 1L, 1L, status);
    }

    private void givenIncident(IncidentReport report) {
        when(incidentReportRepository.findById(report.getId())).thenReturn(Optional.of(report));
    }

    private void givenSaveReturnsItsArgument() {
        when(incidentReportRepository.save(any(IncidentReport.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    // ---- report ------------------------------------------------------------------------------

    @Nested
    class ReportIncident {

        private final CreateIncidentRequest request =
                new CreateIncidentRequest(ASSET_ID, "Display cracked", IncidentSeverity.HIGH);

        @Test
        void savesTheReportAsOpen_andPublishesTheEvent() {
            when(incidentReportRepository.save(any(IncidentReport.class))).thenAnswer(invocation -> {
                IncidentReport report = invocation.getArgument(0);
                ReflectionTestUtils.setField(report, "id", 100L);
                return report;
            });

            IncidentResponse response = incidentService.reportIncident(request, reporterId, false);

            assertThat(response.id()).isEqualTo(100L);
            assertThat(response.status()).isEqualTo(IncidentStatus.OPEN);
            assertThat(response.reportedById()).isEqualTo(reporterId);
            assertThat(response.description()).isEqualTo("Display cracked");
            assertThat(response.severity()).isEqualTo(IncidentSeverity.HIGH);
            assertThat(response.createdAt()).isEqualTo(nowInSeconds());
            assertThat(response.resolvedAt()).isNull();

            ArgumentCaptor<AssetDamagedEvent> eventCaptor = ArgumentCaptor.forClass(AssetDamagedEvent.class);
            verify(eventPublisher).publishEvent(eventCaptor.capture());
            AssetDamagedEvent event = eventCaptor.getValue();
            assertThat(event.incidentId()).isEqualTo(100L);
            assertThat(event.assetId()).isEqualTo(ASSET_ID);
            assertThat(event.reportedById()).isEqualTo(reporterId);
            assertThat(event.occurredAt()).isEqualTo(clock.instant());
        }

        // #164: the asset lock comes before the INSERT, so report and resolve on one asset never race.
        @Test
        void locksTheAssetBeforeSavingTheReport() {
            givenSaveReturnsItsArgument();

            incidentService.reportIncident(request, reporterId, false);

            InOrder order = inOrder(catalogApi, incidentReportRepository, eventPublisher);
            order.verify(catalogApi).markUnderMaintenance(ASSET_ID);
            order.verify(incidentReportRepository).save(any(IncidentReport.class));
            order.verify(eventPublisher).publishEvent(any(AssetDamagedEvent.class));
            verify(catalogApi, never()).getAsset(any());
        }

        @Test
        void savesNothing_whenTheAssetDoesNotExist() {
            doThrow(new NotFoundException("ASSET_NOT_FOUND", "Asset 10 was not found"))
                    .when(catalogApi)
                    .markUnderMaintenance(ASSET_ID);

            assertThatThrownBy(() -> incidentService.reportIncident(request, reporterId, false))
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("ASSET_NOT_FOUND");

            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(eventPublisher);
        }

        // #164: a retired asset used to burn an id (INSERT, then rollback). Now nothing is inserted.
        @Test
        void savesNothing_whenTheAssetIsRetired() {
            doThrow(new InvalidStateTransitionException("ASSET_RETIRED", "Asset is retired"))
                    .when(catalogApi)
                    .markUnderMaintenance(ASSET_ID);

            assertThatThrownBy(() -> incidentService.reportIncident(request, reporterId, false))
                    .isInstanceOf(InvalidStateTransitionException.class)
                    .extracting("code")
                    .isEqualTo("ASSET_RETIRED");

            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(eventPublisher);
        }
    }

    // ---- start repair ------------------------------------------------------------------------

    @Nested
    class StartRepair {

        @Test
        void movesOpenToInRepair_andLeavesTheAssetAlone() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            givenSaveReturnsItsArgument();

            IncidentResponse response = incidentService.startRepair(1L, adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.IN_REPAIR);
            assertThat(response.resolvedAt()).isNull();
            verifyNoInteractions(catalogApi);
        }

        @Test
        void returnsItUnchanged_whenAlreadyInRepair() {
            givenIncident(incident(1L, IncidentStatus.IN_REPAIR));

            IncidentResponse response = incidentService.startRepair(1L, adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.IN_REPAIR);
            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(auditService);
        }

        @ParameterizedTest(name = "from {0}")
        @CsvSource({"RESOLVED", "REJECTED"})
        void fails_fromAClosedIncident(IncidentStatus closed) {
            givenIncident(incident(1L, closed));

            assertThatThrownBy(() -> incidentService.startRepair(1L, adminId))
                    .isInstanceOf(InvalidStateTransitionException.class)
                    .hasMessageContaining("Repair cannot start from status: " + closed)
                    .extracting("code")
                    .isEqualTo("INVALID_INCIDENT_STATUS_TRANSITION");
            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(auditService);
        }

        @Test
        void fails_whenTheIncidentDoesNotExist() {
            when(incidentReportRepository.findById(404L)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> incidentService.startRepair(404L, adminId))
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("INCIDENT_NOT_FOUND");
        }
    }

    // ---- resolve -----------------------------------------------------------------------------

    @Nested
    class ResolveIncident {

        @ParameterizedTest(name = "from {0}")
        @CsvSource({"OPEN", "IN_REPAIR"})
        void resolves_andMarksTheAssetAvailable_whenNoOtherIncidentIsActive(IncidentStatus from) {
            givenIncident(incident(1L, from));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.UNDER_MAINTENANCE));

            IncidentResponse response = incidentService.resolveIncident(1L, "Replaced display panel", adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.RESOLVED);
            assertThat(response.resolvedById()).isEqualTo(adminId);
            assertThat(response.resolvedAt()).isEqualTo(nowInSeconds());
            assertThat(response.resolutionNotes()).isEqualTo("Replaced display panel");
            verify(catalogApi).markAvailable(ASSET_ID);
        }

        // #108 review: lock the asset row first, then ask "any incident still active?".
        @Test
        void locksTheAssetBeforeCheckingForOtherIncidents() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.UNDER_MAINTENANCE));

            incidentService.resolveIncident(1L, null, adminId);

            InOrder order = inOrder(catalogApi, incidentReportRepository);
            order.verify(incidentReportRepository).save(any(IncidentReport.class));
            order.verify(catalogApi).lockForBooking(ASSET_ID);
            order.verify(incidentReportRepository).existsIncidentKeepingAssetOutOfUse(ASSET_ID);
            order.verify(catalogApi).markAvailable(ASSET_ID);
        }

        @Test
        void keepsTheAssetUnderMaintenance_whenAnotherIncidentIsStillActive() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(true);

            IncidentResponse response = incidentService.resolveIncident(1L, null, adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.RESOLVED);
            verify(catalogApi, never()).getAsset(any());
            verify(catalogApi, never()).markAvailable(any());
        }

        // #146: the asset was retired while the incident was open. The incident must still close.
        @Test
        void resolves_andLeavesARetiredAssetRetired() {
            givenIncident(incident(1L, IncidentStatus.IN_REPAIR));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.RETIRED));

            IncidentResponse response = incidentService.resolveIncident(1L, "Beyond repair", adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.RESOLVED);
            verify(catalogApi, never()).markAvailable(any());
        }

        @Test
        void doesNotTouchAnAssetThatIsAlreadyAvailable() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.AVAILABLE));

            incidentService.resolveIncident(1L, null, adminId);

            verify(catalogApi, never()).markAvailable(any());
        }

        @Test
        void returnsItUnchanged_whenAlreadyResolved() {
            givenIncident(incident(1L, IncidentStatus.RESOLVED));

            IncidentResponse response = incidentService.resolveIncident(1L, "Again", adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.RESOLVED);
            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(catalogApi);
            verifyNoInteractions(auditService);
        }

        @Test
        void fails_fromRejected() {
            givenIncident(incident(2L, IncidentStatus.REJECTED));

            assertThatThrownBy(() -> incidentService.resolveIncident(2L, "Notes", adminId))
                    .isInstanceOf(InvalidStateTransitionException.class)
                    .hasMessageContaining("Incident cannot be resolved from status: REJECTED")
                    .extracting("code")
                    .isEqualTo("INVALID_INCIDENT_STATUS_TRANSITION");
            verifyNoInteractions(catalogApi);
            verifyNoInteractions(auditService);
        }

        @Test
        void fails_whenTheIncidentDoesNotExist() {
            when(incidentReportRepository.findById(404L)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> incidentService.resolveIncident(404L, "Notes", adminId))
                    .isInstanceOf(NotFoundException.class)
                    .hasMessageContaining("Incident report not found with id: 404")
                    .extracting("code")
                    .isEqualTo("INCIDENT_NOT_FOUND");
        }
    }

    // ---- reject ------------------------------------------------------------------------------

    @Nested
    class RejectIncident {

        @ParameterizedTest(name = "from {0}")
        @CsvSource({"OPEN", "IN_REPAIR"})
        void rejects_andMarksTheAssetAvailable_whenNoOtherIncidentIsActive(IncidentStatus from) {
            givenIncident(incident(1L, from));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.UNDER_MAINTENANCE));

            IncidentResponse response = incidentService.rejectIncident(1L, "Works fine, wrong cable", adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.REJECTED);
            assertThat(response.resolvedById()).isEqualTo(adminId);
            assertThat(response.resolvedAt()).isEqualTo(nowInSeconds());
            assertThat(response.resolutionNotes()).isEqualTo("Works fine, wrong cable");
            verify(catalogApi).lockForBooking(ASSET_ID);
            verify(catalogApi).markAvailable(ASSET_ID);
        }

        @Test
        void keepsTheAssetUnderMaintenance_whenAnotherIncidentIsStillActive() {
            givenIncident(incident(1L, IncidentStatus.IN_REPAIR));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(true);

            IncidentResponse response = incidentService.rejectIncident(1L, null, adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.REJECTED);
            verify(catalogApi, never()).markAvailable(any());
        }

        // #146 for reject: same retired-asset rule as resolve.
        @Test
        void rejects_andLeavesARetiredAssetRetired() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.RETIRED));

            IncidentResponse response = incidentService.rejectIncident(1L, null, adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.REJECTED);
            verify(catalogApi, never()).markAvailable(any());
        }

        @Test
        void returnsItUnchanged_whenAlreadyRejected() {
            givenIncident(incident(1L, IncidentStatus.REJECTED));

            IncidentResponse response = incidentService.rejectIncident(1L, "Again", adminId);

            assertThat(response.status()).isEqualTo(IncidentStatus.REJECTED);
            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(catalogApi);
            verifyNoInteractions(auditService);
        }

        @Test
        void fails_fromResolved() {
            givenIncident(incident(1L, IncidentStatus.RESOLVED));

            assertThatThrownBy(() -> incidentService.rejectIncident(1L, null, adminId))
                    .isInstanceOf(InvalidStateTransitionException.class)
                    .hasMessageContaining("Incident cannot be rejected from status: RESOLVED")
                    .extracting("code")
                    .isEqualTo("INVALID_INCIDENT_STATUS_TRANSITION");
            verifyNoInteractions(catalogApi);
            verifyNoInteractions(auditService);
        }

        @Test
        void fails_whenTheIncidentDoesNotExist() {
            when(incidentReportRepository.findById(404L)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> incidentService.rejectIncident(404L, null, adminId))
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("INCIDENT_NOT_FOUND");
        }
    }

    // ---- lists -------------------------------------------------------------------------------

    @Nested
    class Lists {

        @Test
        void adminList_openTab_isMostUrgentFirst_soTheSortComesFromTheSpecification() {
            ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
            when(incidentReportRepository.findAll(anySpecification(), pageable.capture()))
                    .thenAnswer(invocation ->
                            new PageImpl<>(List.of(incident(5L, IncidentStatus.OPEN)), invocation.getArgument(1), 1));

            PageResponse<IncidentResponse> results = incidentService.getAllIncidents(IncidentStatus.OPEN, null, 0, 20);

            assertThat(results.content()).extracting(IncidentResponse::id).containsExactly(5L);
            assertThat(pageable.getValue().getPageSize()).isEqualTo(20);
            // A Spring Data sort would be added after the CASE severity order of
            // IncidentSpecifications.mostUrgentFirst and override it (F16), so the page request has none.
            assertThat(pageable.getValue().getSort().isUnsorted())
                    .as("OPEN queue: order comes from IncidentSpecifications.mostUrgentFirst; see "
                            + "IncidentService.getAllIncidents")
                    .isTrue();
        }

        @ParameterizedTest(name = "status={0}")
        @CsvSource(
                value = {"RESOLVED", "REJECTED", "null"},
                nullValues = "null")
        void adminList_historyTabs_stayNewestFirst(IncidentStatus status) {
            ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
            when(incidentReportRepository.findAll(anySpecification(), pageable.capture()))
                    .thenAnswer(invocation -> new PageImpl<>(List.of(), invocation.getArgument(1), 0));

            incidentService.getAllIncidents(status, 7L, 0, 20);

            // createdAt has whole seconds only, so the id breaks ties (#108 review).
            assertThat(pageable.getValue().getSort())
                    .as("history tabs and All stay newest first; see IncidentService.getAllIncidents")
                    .containsExactly(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
        }

        @ParameterizedTest(name = "reporterId={0}")
        @CsvSource({"0", "-3"})
        void adminList_reporterIdBelowOne_isA400(long reporterId) {
            assertThatThrownBy(() -> incidentService.getAllIncidents(null, reporterId, 0, 20))
                    .as("reporterId < 1 is INVALID_PARAMETER; see IncidentService.getAllIncidents")
                    .isInstanceOf(InvalidParameterException.class)
                    .hasMessage("Reporter id must be positive");
            verifyNoInteractions(incidentReportRepository);
        }

        @Test
        void myIncidents_asksOnlyForTheReportersOwn() {
            ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
            when(incidentReportRepository.findByReportedById(eq(reporterId), pageable.capture()))
                    .thenAnswer(invocation ->
                            new PageImpl<>(List.of(incident(7L, IncidentStatus.OPEN)), invocation.getArgument(1), 1));

            PageResponse<IncidentResponse> results = incidentService.getMyIncidents(reporterId, 2, 5);

            assertThat(results.content())
                    .extracting(IncidentResponse::reportedById)
                    .containsExactly(reporterId);
            assertThat(pageable.getValue().getPageNumber()).isEqualTo(2);
            assertThat(pageable.getValue().getPageSize()).isEqualTo(5);
        }

        // #146, #164: bad page/size is a 400, never a 500 from Hibernate.
        @ParameterizedTest(name = "page={0}, size={1}")
        @CsvSource({
            "-1, 20, Page index must not be negative",
            "0, 0, Page size must be between 1 and 100",
            "0, 101, Page size must be between 1 and 100",
            "999999999, 100, Page offset exceeds maximum supported value"
        })
        void badPageOrSize_isA400(int page, int size, String message) {
            assertThatThrownBy(() -> incidentService.getMyIncidents(reporterId, page, size))
                    .isInstanceOf(InvalidParameterException.class)
                    .hasMessage(message)
                    .extracting("code")
                    .isEqualTo("INVALID_PARAMETER");
            assertThatThrownBy(() -> incidentService.getAllIncidents(null, null, page, size))
                    .isInstanceOf(InvalidParameterException.class);
            verifyNoInteractions(incidentReportRepository);
        }

        @Test
        void theLargestAllowedPageAndSizeAreAccepted() {
            Pageable pageable = IncidentService.pageRequest(Integer.MAX_VALUE / 100, 100);

            assertThat(pageable.getOffset()).isLessThanOrEqualTo(Integer.MAX_VALUE);
        }
    }

    // ---- one incident ------------------------------------------------------------------------

    @Nested
    class GetIncident {

        @Test
        void isVisibleToItsReporter() {
            givenIncident(incident(1L, IncidentStatus.OPEN));

            assertThat(incidentService.getIncident(1L, reporterId, false).id()).isEqualTo(1L);
        }

        @Test
        void isVisibleToAnAdmin() {
            givenIncident(incident(1L, IncidentStatus.OPEN));

            assertThat(incidentService.getIncident(1L, adminId, true).id()).isEqualTo(1L);
        }

        // Same answer as a missing id, so another student cannot learn which ids exist.
        @Test
        void isA404_forAnotherStudent() {
            givenIncident(incident(1L, IncidentStatus.OPEN));

            assertThatThrownBy(() -> incidentService.getIncident(1L, 7L, false))
                    .isInstanceOf(NotFoundException.class)
                    .hasMessageContaining("Incident report not found with id: 1")
                    .extracting("code")
                    .isEqualTo("INCIDENT_NOT_FOUND");
        }

        @Test
        void isA404_whenItDoesNotExist() {
            when(incidentReportRepository.findById(404L)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> incidentService.getIncident(404L, adminId, true))
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("INCIDENT_NOT_FOUND");
        }
    }

    // ---- audit log (#159) --------------------------------------------------------------------

    // #394: a report is linked to the booking during which the problem was found, when that is safe to show.
    @Nested
    class LinkToTheCurrentCheckout {

        private final CreateIncidentRequest lowReport =
                new CreateIncidentRequest(ASSET_ID, "Loose knob", IncidentSeverity.LOW);

        private void givenCheckoutBy(Long userId) {
            when(reservationApi.findCurrentCheckout(ASSET_ID))
                    .thenReturn(Optional.of(new ReservationSummary(
                            500L,
                            userId,
                            ASSET_ID,
                            nowInSeconds().minusHours(1),
                            nowInSeconds().plusHours(1),
                            ReservationStatus.CHECKED_OUT)));
        }

        @Test
        void theStudentWhoHasTheItemGetsTheReportLinkedToTheirBooking() {
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.AVAILABLE));
            givenSaveReturnsItsArgument();
            givenCheckoutBy(reporterId);

            IncidentResponse response = incidentService.reportIncident(lowReport, reporterId, false);

            assertThat(response.reservationId())
                    .as("own check-out is linked; see IncidentService.currentCheckoutToLink")
                    .isEqualTo(500L);
        }

        @Test
        void aStudentReportingSomeoneElsesCheckoutDoesNotSeeTheirBooking() {
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.AVAILABLE));
            givenSaveReturnsItsArgument();
            givenCheckoutBy(7L);

            IncidentResponse response = incidentService.reportIncident(lowReport, reporterId, false);

            assertThat(response.reservationId())
                    .as("another student's booking id must not leak to the reporter; see currentCheckoutToLink")
                    .isNull();
        }

        @Test
        void anAdminReportGetsTheStudentsCheckoutLinked() {
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.AVAILABLE));
            givenSaveReturnsItsArgument();
            givenCheckoutBy(7L);

            IncidentResponse response = incidentService.reportIncident(lowReport, adminId, true);

            assertThat(response.reservationId())
                    .as("desk report (#415): the admin links the student's check-out; see currentCheckoutToLink")
                    .isEqualTo(500L);
        }

        @Test
        void noCheckoutMeansNoLink() {
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.AVAILABLE));
            givenSaveReturnsItsArgument();

            IncidentResponse response = incidentService.reportIncident(lowReport, reporterId, false);

            assertThat(response.reservationId())
                    .as("nothing checked out on the asset")
                    .isNull();
        }
    }

    // #395: the reporter hears how their report ended. LOW + OPEN on purpose: closing it touches no asset,
    // so these tests only need the incident itself.
    @Nested
    class NotifyReporter {

        @Test
        void resolveTellsTheReporterWithTheAdminNote() {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.LOW));
            givenSaveReturnsItsArgument();

            incidentService.resolveIncident(1L, "  Replaced the probe  ", adminId);

            verify(notificationService)
                    .notifyUser(
                            reporterId,
                            "Your problem report #1 was resolved",
                            "The problem was fixed. Admin note: Replaced the probe");
        }

        @Test
        void rejectTellsTheReporterWithoutANoteWhenThereIsNone() {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.LOW));
            givenSaveReturnsItsArgument();

            incidentService.rejectIncident(1L, null, adminId);

            verify(notificationService)
                    .notifyUser(
                            reporterId,
                            "Your problem report #1 was rejected",
                            "An admin checked it and found no real problem.");
        }

        @Test
        void aRepeatedResolveSendsNothingAgain() {
            givenIncident(incident(1L, IncidentStatus.RESOLVED, IncidentSeverity.LOW));

            incidentService.resolveIncident(1L, null, adminId);

            verify(notificationService, never()).notifyUser(any(), any(), any());
        }

        @Test
        void anAdminClosingTheirOwnReportGetsNothing() {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.LOW));
            givenSaveReturnsItsArgument();

            incidentService.resolveIncident(1L, null, reporterId);

            verify(notificationService, never()).notifyUser(any(), any(), any());
        }

        @ParameterizedTest(name = "commit {0} -> sent {1}")
        @CsvSource({"true, true", "false, false"})
        void insideATransaction_theMessageWaitsForTheCommit(boolean committed, boolean sent) {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.LOW));
            givenSaveReturnsItsArgument();

            TransactionSynchronizationManager.initSynchronization();
            try {
                incidentService.resolveIncident(1L, null, adminId);
                verify(notificationService, never()).notifyUser(any(), any(), any());
                // Spring calls afterCommit only after a successful commit; a rollback skips it.
                if (committed) {
                    TransactionSynchronizationManager.getSynchronizations().forEach(sync -> sync.afterCommit());
                }
            } finally {
                TransactionSynchronizationManager.clearSynchronization();
            }

            verify(notificationService, sent ? times(1) : never()).notifyUser(eq(reporterId), any(), any());
        }

        @Test
        void aFailingNotificationDoesNotFailTheResolve() {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.LOW));
            givenSaveReturnsItsArgument();
            doThrow(new IllegalStateException("SES down"))
                    .when(notificationService)
                    .notifyUser(any(), any(), any());

            IncidentResponse response = incidentService.resolveIncident(1L, null, adminId);

            assertThat(response.status())
                    .as("the resolve is already committed; see IncidentService.notifyReporterAfterCommit")
                    .isEqualTo(IncidentStatus.RESOLVED);
        }
    }

    @Nested
    class AuditLog {

        @Test
        void report_isAudited_withTheReporterAndSeverity() {
            when(incidentReportRepository.save(any(IncidentReport.class))).thenAnswer(invocation -> {
                IncidentReport report = invocation.getArgument(0);
                ReflectionTestUtils.setField(report, "id", 100L);
                return report;
            });

            incidentService.reportIncident(
                    new CreateIncidentRequest(ASSET_ID, "Display cracked", IncidentSeverity.HIGH), reporterId, false);

            verify(auditService).record(reporterId, "INCIDENT_REPORTED", "INCIDENT", 100L, "Asset 10: HIGH");
        }

        @Test
        void startRepair_isAudited_withTheAdmin() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            givenSaveReturnsItsArgument();

            incidentService.startRepair(1L, adminId);

            verify(auditService).record(adminId, "INCIDENT_REPAIR_STARTED", "INCIDENT", 1L, "Asset 10");
        }

        @Test
        void resolve_isAudited_withTheNotes_afterTheAssetIsReleased() {
            givenIncident(incident(1L, IncidentStatus.IN_REPAIR));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.UNDER_MAINTENANCE));

            incidentService.resolveIncident(1L, "Replaced display panel", adminId);

            InOrder order = inOrder(catalogApi, auditService);
            order.verify(catalogApi).markAvailable(ASSET_ID);
            order.verify(auditService)
                    .record(adminId, "INCIDENT_RESOLVED", "INCIDENT", 1L, "Asset 10: Replaced display panel");
        }

        @Test
        void reject_isAudited_withoutNotes() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(true);

            incidentService.rejectIncident(1L, "  ", adminId);

            verify(auditService).record(adminId, "INCIDENT_REJECTED", "INCIDENT", 1L, "Asset 10");
        }

        // A failed report (retired asset) must leave no audit entry either.
        @Test
        void aRefusedReport_isNotAudited() {
            doThrow(new InvalidStateTransitionException("ASSET_RETIRED", "Asset is retired"))
                    .when(catalogApi)
                    .markUnderMaintenance(ASSET_ID);

            assertThatThrownBy(() -> incidentService.reportIncident(
                            new CreateIncidentRequest(ASSET_ID, "Broken", IncidentSeverity.HIGH), reporterId, false))
                    .isInstanceOf(InvalidStateTransitionException.class);
            verifyNoInteractions(auditService);
        }
    }

    // ---- severity and the per-student limit (#229) -------------------------------------------

    @Nested
    class OnlyHighAndCriticalTakeTheAssetOutOfUse {

        private CreateIncidentRequest request(IncidentSeverity severity) {
            return new CreateIncidentRequest(ASSET_ID, "Scratch on the case", severity);
        }

        @ParameterizedTest(name = "{0}")
        @CsvSource({"LOW", "MEDIUM"})
        void aLowOrMediumReport_isSavedAsOpen_butTheAssetStaysInUse(IncidentSeverity severity) {
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.AVAILABLE));
            givenSaveReturnsItsArgument();

            IncidentResponse response = incidentService.reportIncident(request(severity), reporterId, false);

            assertThat(response.status())
                    .as("a new %s report starts OPEN; see IncidentService.reportIncident", severity)
                    .isEqualTo(IncidentStatus.OPEN);
            assertThat(response.severity())
                    .as("the report keeps the severity the student chose")
                    .isEqualTo(severity);
            // Same lock as a HIGH report, so it still waits for a resolve on the same asset.
            InOrder order = inOrder(catalogApi, incidentReportRepository);
            order.verify(catalogApi).lockForBooking(ASSET_ID);
            order.verify(incidentReportRepository).save(any(IncidentReport.class));
            verify(catalogApi, never()).markUnderMaintenance(any());
            verifyNoInteractions(eventPublisher);
            verify(auditService).record(reporterId, "INCIDENT_REPORTED", "INCIDENT", null, "Asset 10: " + severity);
        }

        @Test
        void aCriticalReport_takesTheAssetOutOfUse_andStartsTheEngine() {
            givenSaveReturnsItsArgument();

            incidentService.reportIncident(request(IncidentSeverity.CRITICAL), reporterId, false);

            verify(catalogApi).markUnderMaintenance(ASSET_ID);
            verify(eventPublisher).publishEvent(any(AssetDamagedEvent.class));
        }

        @Test
        void aLowReport_onARetiredAsset_isA409_andSavesNothing() {
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.RETIRED));

            assertThatThrownBy(() -> incidentService.reportIncident(request(IncidentSeverity.LOW), reporterId, false))
                    .as("a LOW report on a retired asset is refused; see IncidentService.lockAndRefuseRetired")
                    .isInstanceOf(InvalidStateTransitionException.class)
                    .extracting("code")
                    .isEqualTo("ASSET_RETIRED");
            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(auditService, eventPublisher);
        }

        @Test
        void aLowReport_onAMissingAsset_isA404() {
            doThrow(new NotFoundException("ASSET_NOT_FOUND", "Asset 10 was not found"))
                    .when(catalogApi)
                    .lockForBooking(ASSET_ID);

            assertThatThrownBy(
                            () -> incidentService.reportIncident(request(IncidentSeverity.MEDIUM), reporterId, false))
                    .as("a MEDIUM report on a missing asset is a 404 from CatalogApi.lockForBooking")
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("ASSET_NOT_FOUND");
            verify(incidentReportRepository, never()).save(any());
        }

        @Test
        void aStudentWith3OpenReports_isRefused_beforeTheAssetIsTouched() {
            when(incidentReportRepository.countByReportedByIdAndStatus(reporterId, IncidentStatus.OPEN))
                    .thenReturn(3L);

            assertThatThrownBy(() -> incidentService.reportIncident(request(IncidentSeverity.HIGH), reporterId, false))
                    .as("limit: 3 OPEN reports block a 4th; see IncidentService.MAX_OPEN_REPORTS_PER_STUDENT")
                    .isInstanceOf(BusinessRuleException.class)
                    .extracting("code")
                    .isEqualTo("TOO_MANY_OPEN_INCIDENTS");
            verifyNoInteractions(catalogApi, eventPublisher, auditService);
            verify(incidentReportRepository, never()).save(any());
        }

        @Test
        void aStudentWith2OpenReports_canStillReport() {
            when(incidentReportRepository.countByReportedByIdAndStatus(reporterId, IncidentStatus.OPEN))
                    .thenReturn(2L);
            givenSaveReturnsItsArgument();

            assertThat(incidentService
                            .reportIncident(request(IncidentSeverity.HIGH), reporterId, false)
                            .status())
                    .as("limit: 2 OPEN reports still allow a 3rd; see IncidentService.reportIncident")
                    .isEqualTo(IncidentStatus.OPEN);
        }

        // #229 review: the count must run under the per-student lock, and the lock must come first,
        // or two parallel reports both read the same count (IncidentQuotaConcurrencyIT shows the race).
        @Test
        void aStudentReport_takesTheQuotaLock_thenCounts_thenSaves() {
            givenSaveReturnsItsArgument();

            incidentService.reportIncident(request(IncidentSeverity.HIGH), reporterId, false);

            InOrder order = inOrder(incidentReportRepository);
            order.verify(incidentReportRepository).lockReporterQuota(reporterId);
            order.verify(incidentReportRepository).countByReportedByIdAndStatus(reporterId, IncidentStatus.OPEN);
            order.verify(incidentReportRepository).save(any(IncidentReport.class));
        }

        @Test
        void anAdmin_hasNoLimit_soTakesNoQuotaLockAndDoesNotCount() {
            givenSaveReturnsItsArgument();

            incidentService.reportIncident(request(IncidentSeverity.HIGH), adminId, true);

            verify(incidentReportRepository, never()).lockReporterQuota(any());
            verify(incidentReportRepository, never()).countByReportedByIdAndStatus(any(), any());
            verify(incidentReportRepository).save(any(IncidentReport.class));
        }

        @Test
        void startRepair_onALowReport_takesAnAvailableAssetOutOfUse_andStartsTheEngine() {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.LOW));
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.AVAILABLE));
            givenSaveReturnsItsArgument();

            IncidentResponse response = incidentService.startRepair(1L, adminId);

            assertThat(response.status())
                    .as("start repair moves OPEN to IN_REPAIR; see IncidentService.startRepair")
                    .isEqualTo(IncidentStatus.IN_REPAIR);
            InOrder order = inOrder(catalogApi, incidentReportRepository, eventPublisher);
            order.verify(catalogApi).lockForBooking(ASSET_ID);
            order.verify(catalogApi).markUnderMaintenance(ASSET_ID);
            order.verify(incidentReportRepository).save(any(IncidentReport.class));
            ArgumentCaptor<AssetDamagedEvent> event = ArgumentCaptor.forClass(AssetDamagedEvent.class);
            order.verify(eventPublisher).publishEvent(event.capture());
            assertThat(event.getValue().incidentId())
                    .as("the event names the started incident")
                    .isEqualTo(1L);
            assertThat(event.getValue().assetId())
                    .as("the event names the asset the reassignment engine must empty")
                    .isEqualTo(ASSET_ID);
            // The event names the student who reported it, not the admin who started the repair.
            assertThat(event.getValue().reportedById())
                    .as("the event names the reporter, not the admin; see IncidentService.startRepair")
                    .isEqualTo(reporterId);
        }

        @ParameterizedTest(name = "asset {0}")
        @CsvSource({"UNDER_MAINTENANCE", "RETIRED"})
        void startRepair_onALowReport_leavesAnAssetThatIsNotAvailableAsItIs(AssetStatus status) {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.MEDIUM));
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(status));
            givenSaveReturnsItsArgument();

            assertThat(incidentService.startRepair(1L, adminId).status())
                    .as("start repair on a %s asset still moves the incident to IN_REPAIR", status)
                    .isEqualTo(IncidentStatus.IN_REPAIR);
            verify(catalogApi, never()).markUnderMaintenance(any());
            verifyNoInteractions(eventPublisher);
        }

        @Test
        void resolvingAnOpenLowReport_doesNotTouchTheAsset() {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.LOW));
            givenSaveReturnsItsArgument();

            assertThat(incidentService
                            .resolveIncident(1L, "Cleaned it", adminId)
                            .status())
                    .as("an OPEN LOW report can be resolved directly; see IncidentService.resolveIncident")
                    .isEqualTo(IncidentStatus.RESOLVED);
            verifyNoInteractions(catalogApi);
            verify(incidentReportRepository, never()).existsIncidentKeepingAssetOutOfUse(any());
        }

        @Test
        void rejectingAnOpenMediumReport_doesNotTouchTheAsset() {
            givenIncident(incident(1L, IncidentStatus.OPEN, IncidentSeverity.MEDIUM));
            givenSaveReturnsItsArgument();

            assertThat(incidentService.rejectIncident(1L, null, adminId).status())
                    .as("an OPEN MEDIUM report can be rejected; see IncidentService.rejectIncident")
                    .isEqualTo(IncidentStatus.REJECTED);
            verifyNoInteractions(catalogApi);
        }

        @Test
        void resolvingAStartedLowReport_releasesTheAsset() {
            givenIncident(incident(1L, IncidentStatus.IN_REPAIR, IncidentSeverity.LOW));
            givenSaveReturnsItsArgument();
            when(incidentReportRepository.existsIncidentKeepingAssetOutOfUse(ASSET_ID))
                    .thenReturn(false);
            when(catalogApi.getAsset(ASSET_ID)).thenReturn(asset(AssetStatus.UNDER_MAINTENANCE));

            incidentService.resolveIncident(1L, null, adminId);

            verify(catalogApi).lockForBooking(ASSET_ID);
            verify(catalogApi).markAvailable(ASSET_ID);
        }
    }

    // ---- photo (#171) ------------------------------------------------------------------------

    @Nested
    class Photo {

        private static final String OLD_KEY = "11111111-1111-1111-1111-111111111111.jpg";
        private static final String NEW_KEY = "22222222-2222-2222-2222-222222222222.png";

        private final InputStream content = new ByteArrayInputStream(new byte[] {1, 2, 3});

        // The real upload path (#467 P2-6): IncidentPhotoService checks, stores outside the transaction, then
        // calls IncidentService.attachStoredPhoto. Both are plain objects here, so the same rules are tested.
        private IncidentPhotoService photoService;

        @BeforeEach
        void setUpPhotoService() {
            photoService = new IncidentPhotoService(incidentService, storageService);
        }

        private IncidentReport withPhoto(Long id, IncidentStatus status, String key) {
            IncidentReport report = incident(id, status);
            ReflectionTestUtils.setField(report, "photoKey", key);
            return report;
        }

        private void givenStoreReturns(String key) {
            when(storageService.store(any(InputStream.class), anyLong(), any(), isNull()))
                    .thenReturn(key);
        }

        @Test
        void firstPhoto_isStored_saved_andAuditedAsAdded() {
            IncidentReport report = incident(1L, IncidentStatus.OPEN);
            givenIncident(report);
            givenStoreReturns(NEW_KEY);
            givenSaveReturnsItsArgument();

            IncidentResponse response = photoService.attachPhoto(1L, content, 3, "image/png", reporterId, false);

            // #269 point 5: the response only says a photo exists; the key stays on the entity.
            assertThat(response.hasPhoto()).isTrue();
            assertThat(report.getPhotoKey()).isEqualTo(NEW_KEY);
            // The client's file name is never passed on: the extension comes from the checked type.
            verify(storageService).store(content, 3, "image/png", null);
            verify(storageService, never()).delete(any());
            verify(auditService).record(reporterId, "INCIDENT_PHOTO_ADDED", "INCIDENT", 1L, "Asset 10");
        }

        // No transaction in a plain unit test, so the old file goes straight away (the outcomes inside a
        // transaction: insideATransaction_theCleanupFollowsTheOutcome).
        @Test
        void replacingAPhoto_deletesTheOldFile_andIsAuditedAsReplaced() {
            IncidentReport report = withPhoto(1L, IncidentStatus.IN_REPAIR, OLD_KEY);
            givenIncident(report);
            givenStoreReturns(NEW_KEY);
            givenSaveReturnsItsArgument();

            IncidentResponse response = photoService.attachPhoto(1L, content, 3, "image/png", adminId, true);

            assertThat(response.hasPhoto()).isTrue();
            assertThat(report.getPhotoKey()).isEqualTo(NEW_KEY);
            verify(storageService).delete(OLD_KEY);
            verify(storageService, never()).delete(NEW_KEY);
            verify(auditService).record(adminId, "INCIDENT_PHOTO_REPLACED", "INCIDENT", 1L, "Asset 10");
        }

        // #269 point 4: inside a real transaction the cleanup waits for its outcome. STATUS_UNKNOWN (connection
        // lost during commit) must delete neither file, because the row may or may not have been saved.
        @ParameterizedTest
        @CsvSource({
            "0, OLD", // STATUS_COMMITTED: the replaced photo goes
            "1, NEW", // STATUS_ROLLED_BACK: the file no row points to goes
            "2, NONE" // STATUS_UNKNOWN: keep both
        })
        void insideATransaction_theCleanupFollowsTheOutcome(int status, String deleted) {
            givenIncident(withPhoto(1L, IncidentStatus.OPEN, OLD_KEY));
            givenStoreReturns(NEW_KEY);
            givenSaveReturnsItsArgument();

            TransactionSynchronizationManager.initSynchronization();
            try {
                photoService.attachPhoto(1L, content, 3, "image/png", reporterId, false);
                verify(storageService, never()).delete(any());
                endTransaction(status);
            } finally {
                TransactionSynchronizationManager.clearSynchronization();
            }

            switch (deleted) {
                case "OLD" -> {
                    verify(storageService).delete(OLD_KEY);
                    verify(storageService, never()).delete(NEW_KEY);
                }
                case "NEW" -> {
                    verify(storageService).delete(NEW_KEY);
                    verify(storageService, never()).delete(OLD_KEY);
                }
                default -> verify(storageService, never()).delete(any());
            }
        }

        // #467 P2-6 + #493 review: the file is stored before the transaction, so anything that fails inside it
        // (the incident was closed meanwhile, it is someone else's or gone, or the very first query fails) must
        // still remove the new file once the transaction has rolled back.
        @ParameterizedTest(name = "{0}")
        @CsvSource({"CLOSED", "OTHER_STUDENT", "MISSING", "QUERY_FAILS"})
        void anyFailureInsideTheTransaction_deletesTheNewFileAfterTheRollback(String failure) {
            long requester = reporterId;
            // The exact error per case (#500 review): a 403 instead of the 404 for someone else's incident would
            // reveal which ids exist, and "any RuntimeException" would not notice.
            Class<? extends RuntimeException> expected;
            switch (failure) {
                case "CLOSED" -> {
                    givenIncident(incident(1L, IncidentStatus.RESOLVED));
                    expected = InvalidStateTransitionException.class;
                }
                case "OTHER_STUDENT" -> {
                    givenIncident(incident(1L, IncidentStatus.OPEN));
                    requester = 7L;
                    expected = NotFoundException.class;
                }
                case "MISSING" -> {
                    when(incidentReportRepository.findById(1L)).thenReturn(Optional.empty());
                    expected = NotFoundException.class;
                }
                case "QUERY_FAILS" -> {
                    when(incidentReportRepository.findById(1L))
                            .thenThrow(new DataAccessResourceFailureException("connection reset"));
                    expected = DataAccessResourceFailureException.class;
                }
                // A typo in @CsvSource must fail, not silently run another case (#500 review).
                default -> throw new IllegalArgumentException("Unknown failure case: " + failure);
            }
            long who = requester;

            TransactionSynchronizationManager.initSynchronization();
            try {
                Throwable thrown = catchThrowable(() -> incidentService.attachStoredPhoto(1L, NEW_KEY, who, false));
                assertThat(thrown)
                        .as(failure + " must fail inside the transaction with " + expected.getSimpleName()
                                + "; see IncidentService.attachStoredPhoto")
                        .isInstanceOf(expected);
                if (expected == NotFoundException.class) {
                    assertThat(thrown)
                            .as(failure + ": someone else's or a missing incident is the same 404, so ids stay hidden")
                            .extracting("code")
                            .isEqualTo("INCIDENT_NOT_FOUND");
                }
                verify(storageService, never().description("nothing is deleted before the transaction ends"))
                        .delete(any());
                endTransaction(TransactionSynchronization.STATUS_ROLLED_BACK);
            } finally {
                TransactionSynchronizationManager.clearSynchronization();
            }

            verify(
                            storageService,
                            description(failure + ": the new file must be deleted after the rollback (#493 review); "
                                    + "see IncidentService.deleteNewPhotoOnRollback"))
                    .delete(NEW_KEY);
            verify(incidentReportRepository, never()).save(any());
        }

        // What Spring does when a transaction ends: afterCommit only on a commit, then afterCompletion always.
        private void endTransaction(int status) {
            List<TransactionSynchronization> syncs = TransactionSynchronizationManager.getSynchronizations();
            if (status == TransactionSynchronization.STATUS_COMMITTED) {
                syncs.forEach(TransactionSynchronization::afterCommit);
            }
            syncs.forEach(sync -> sync.afterCompletion(status));
        }

        @Test
        void aFailedDeleteOfTheOldFile_doesNotFailTheUpload() {
            IncidentReport report = withPhoto(1L, IncidentStatus.OPEN, OLD_KEY);
            givenIncident(report);
            givenStoreReturns(NEW_KEY);
            givenSaveReturnsItsArgument();
            doThrow(new IllegalStateException("disk error"))
                    .when(storageService)
                    .delete(OLD_KEY);

            assertThat(photoService
                            .attachPhoto(1L, content, 3, "image/png", reporterId, false)
                            .hasPhoto())
                    .isTrue();
            assertThat(report.getPhotoKey()).isEqualTo(NEW_KEY);
        }

        @ParameterizedTest
        @CsvSource({"RESOLVED", "REJECTED"})
        void isRefused_onAClosedIncident_beforeAnyFileIsStored(IncidentStatus closed) {
            givenIncident(incident(1L, closed));

            assertThatThrownBy(() -> photoService.attachPhoto(1L, content, 3, "image/png", reporterId, false))
                    .isInstanceOf(InvalidStateTransitionException.class)
                    .extracting("code")
                    .isEqualTo("INVALID_INCIDENT_STATUS_TRANSITION");
            verifyNoInteractions(storageService, auditService);
            verify(incidentReportRepository, never()).save(any());
        }

        @Test
        void isA404_forAnotherStudent_andNothingIsStored() {
            givenIncident(incident(1L, IncidentStatus.OPEN));

            assertThatThrownBy(() -> photoService.attachPhoto(1L, content, 3, "image/png", 7L, false))
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("INCIDENT_NOT_FOUND");
            verifyNoInteractions(storageService, auditService);
        }

        @Test
        void aWrongFileType_isA400_andTheIncidentKeepsItsOldPhoto() {
            IncidentReport report = withPhoto(1L, IncidentStatus.OPEN, OLD_KEY);
            givenIncident(report);
            when(storageService.store(any(InputStream.class), anyLong(), any(), isNull()))
                    .thenThrow(new BadRequestException("INVALID_PHOTO_TYPE", "Only JPEG, PNG or WebP"));

            assertThatThrownBy(() -> photoService.attachPhoto(1L, content, 3, "text/html", reporterId, false))
                    .isInstanceOf(BadRequestException.class)
                    .extracting("code")
                    .isEqualTo("INVALID_PHOTO_TYPE");
            assertThat(report.getPhotoKey()).isEqualTo(OLD_KEY);
            verify(storageService, never()).delete(any());
            verify(incidentReportRepository, never()).save(any());
            verifyNoInteractions(auditService);
        }

        @Test
        void aFileOver5Mb_isA413() {
            givenIncident(incident(1L, IncidentStatus.OPEN));
            when(storageService.store(any(InputStream.class), anyLong(), any(), isNull()))
                    .thenThrow(new PayloadTooLargeException("PHOTO_TOO_LARGE", "Max 5 MB"));

            assertThatThrownBy(() -> photoService.attachPhoto(1L, content, 6_000_000, "image/jpeg", reporterId, false))
                    .isInstanceOf(PayloadTooLargeException.class)
                    .extracting("code")
                    .isEqualTo("PHOTO_TOO_LARGE");
            verifyNoInteractions(auditService);
        }

        @Test
        void load_returnsTheFile_withTheTypeFromItsKey() {
            givenIncident(withPhoto(1L, IncidentStatus.RESOLVED, NEW_KEY));
            Resource file = new ByteArrayResource(new byte[] {1});
            when(storageService.load(NEW_KEY)).thenReturn(file);

            IncidentPhoto photo = incidentService.loadPhoto(1L, reporterId, false);

            assertThat(photo.resource()).isSameAs(file);
            assertThat(photo.contentType()).isEqualTo("image/png");
        }

        @Test
        void load_isA404_whenThereIsNoPhotoYet() {
            givenIncident(incident(1L, IncidentStatus.OPEN));

            assertThatThrownBy(() -> incidentService.loadPhoto(1L, adminId, true))
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("PHOTO_NOT_FOUND");
            verifyNoInteractions(storageService);
        }

        @Test
        void load_isA404_forAnotherStudent() {
            givenIncident(withPhoto(1L, IncidentStatus.OPEN, NEW_KEY));

            assertThatThrownBy(() -> incidentService.loadPhoto(1L, 7L, false))
                    .isInstanceOf(NotFoundException.class)
                    .extracting("code")
                    .isEqualTo("INCIDENT_NOT_FOUND");
            verifyNoInteractions(storageService);
        }
    }

    @SuppressWarnings("unchecked")
    private static Specification<IncidentReport> anySpecification() {
        return any(Specification.class);
    }
}
