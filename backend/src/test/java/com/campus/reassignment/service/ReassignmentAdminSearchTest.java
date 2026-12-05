package com.campus.reassignment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.campus.catalog.api.CatalogApi;
import com.campus.common.paging.PageResponse;
import com.campus.notification.api.NotificationService;
import com.campus.reassignment.domain.ReassignmentLog;
import com.campus.reassignment.domain.ReassignmentOutcome;
import com.campus.reassignment.domain.ReassignmentTrigger;
import com.campus.reassignment.repository.ReassignmentLogRepository;
import com.campus.reassignment.web.ReassignmentLogResponse;
import com.campus.reservation.api.ReservationApi;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Verifies the JPA {@code Specification} and newest-first ordering built by
 * {@link ReassignmentService#getLogs(Long, ReassignmentOutcome, int, int)} directly against
 * PostgreSQL 18 across multiple incidents, outcomes, and retirement rows.
 */
@DataJpaTest
class ReassignmentAdminSearchTest {

    @Autowired
    private ReassignmentLogRepository reassignmentLogRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private ReassignmentService reassignmentService;

    private Long student1Id;
    private Long student2Id;
    private Long incidentAId;
    private Long incidentBId;

    private ReassignmentLog row1IncAReassigned;
    private ReassignmentLog row2IncAForceCancelled;
    private ReassignmentLog row3IncBReassignedSameTs;
    private ReassignmentLog row4IncBForceCancelled;
    private ReassignmentLog row5RetiredReassigned;

    @BeforeEach
    void setUp() {
        String tag = UUID.randomUUID().toString().substring(0, 8);
        student1Id = jdbcTemplate.queryForObject("""
            INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)
            VALUES (?, '{bcrypt}hash', 'Reassign Search 1', 'STUDENT', true, NOW())
            RETURNING id
            """, Long.class, "rs1-" + tag + "@campus.test");
        student2Id = jdbcTemplate.queryForObject("""
            INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)
            VALUES (?, '{bcrypt}hash', 'Reassign Search 2', 'STUDENT', true, NOW())
            RETURNING id
            """, Long.class, "rs2-" + tag + "@campus.test");

        Long categoryId = jdbcTemplate.queryForObject(
                "INSERT INTO categories (name) VALUES (?) RETURNING id", Long.class, "Reassign Cat " + tag);
        Long roomId = jdbcTemplate.queryForObject(
                "INSERT INTO lab_rooms (code, name) VALUES (?, ?) RETURNING id",
                Long.class,
                "RS-" + tag,
                "Reassign Lab " + tag);
        Long asset1Id =
                jdbcTemplate.queryForObject("""
            INSERT INTO assets (name, model, serial_number, status, category_id, lab_room_id, created_at, updated_at)
            VALUES (?, 'M1', ?, 'AVAILABLE', ?, ?, NOW(), NOW())
            RETURNING id
            """, Long.class, "Asset 1 " + tag, "SN-RS1-" + tag, categoryId, roomId);
        Long asset2Id =
                jdbcTemplate.queryForObject("""
            INSERT INTO assets (name, model, serial_number, status, category_id, lab_room_id, created_at, updated_at)
            VALUES (?, 'M1', ?, 'AVAILABLE', ?, ?, NOW(), NOW())
            RETURNING id
            """, Long.class, "Asset 2 " + tag, "SN-RS2-" + tag, categoryId, roomId);

        Long reservation1Id = jdbcTemplate.queryForObject("""
            INSERT INTO reservations (user_id, asset_id, start_time, end_time, status, created_at)
            VALUES (?, ?, '2026-11-03 10:00:00', '2026-11-03 12:00:00', 'CONFIRMED', '2026-11-01 09:00:00')
            RETURNING id
            """, Long.class, student1Id, asset1Id);
        Long reservation2Id = jdbcTemplate.queryForObject("""
            INSERT INTO reservations (user_id, asset_id, start_time, end_time, status, created_at)
            VALUES (?, ?, '2026-11-03 14:00:00', '2026-11-03 16:00:00', 'CONFIRMED', '2026-11-01 09:00:00')
            RETURNING id
            """, Long.class, student2Id, asset1Id);

        incidentAId = jdbcTemplate.queryForObject("""
            INSERT INTO incident_reports (asset_id, reported_by_id, description, severity, status, created_at)
            VALUES (?, ?, 'Incident A', 'HIGH', 'OPEN', NOW())
            RETURNING id
            """, Long.class, asset1Id, student1Id);
        incidentBId = jdbcTemplate.queryForObject("""
            INSERT INTO incident_reports (asset_id, reported_by_id, description, severity, status, created_at)
            VALUES (?, ?, 'Incident B', 'HIGH', 'OPEN', NOW())
            RETURNING id
            """, Long.class, asset1Id, student2Id);

        LocalDateTime base = LocalDateTime.of(2026, 11, 2, 10, 0);
        row1IncAReassigned = reassignmentLogRepository.saveAndFlush(new ReassignmentLog(
                incidentAId,
                ReassignmentTrigger.INCIDENT,
                reservation1Id,
                asset1Id,
                asset2Id,
                ReassignmentOutcome.REASSIGNED,
                "SameModelStrategy",
                base.plusMinutes(1)));
        row2IncAForceCancelled = reassignmentLogRepository.saveAndFlush(new ReassignmentLog(
                incidentAId,
                ReassignmentTrigger.INCIDENT,
                reservation2Id,
                asset1Id,
                null,
                ReassignmentOutcome.FORCE_CANCELLED,
                null,
                base.plusMinutes(2)));
        // Same timestamp as row2IncAForceCancelled with higher id to verify id DESC tie-breaker
        row3IncBReassignedSameTs = reassignmentLogRepository.saveAndFlush(new ReassignmentLog(
                incidentBId,
                ReassignmentTrigger.INCIDENT,
                reservation1Id,
                asset1Id,
                asset2Id,
                ReassignmentOutcome.REASSIGNED,
                "SameModelStrategy",
                base.plusMinutes(2)));
        row4IncBForceCancelled = reassignmentLogRepository.saveAndFlush(new ReassignmentLog(
                incidentBId,
                ReassignmentTrigger.INCIDENT,
                reservation2Id,
                asset1Id,
                null,
                ReassignmentOutcome.FORCE_CANCELLED,
                null,
                base.plusMinutes(3)));
        row5RetiredReassigned = reassignmentLogRepository.saveAndFlush(new ReassignmentLog(
                null,
                ReassignmentTrigger.RETIRED,
                reservation1Id,
                asset1Id,
                asset2Id,
                ReassignmentOutcome.REASSIGNED,
                "SameModelStrategy",
                base.plusMinutes(4)));

        ReservationApi reservationApi = mock(ReservationApi.class);
        Map<Long, Long> owners = Map.of(reservation1Id, student1Id, reservation2Id, student2Id);
        when(reservationApi.findOwnerIdsByReservationIds(anyCollection())).thenAnswer(invocation -> {
            Collection<Long> ids = invocation.getArgument(0);
            return ids.stream().filter(owners::containsKey).collect(Collectors.toMap(id -> id, owners::get));
        });

        Clock clock = Clock.fixed(Instant.parse("2026-11-02T08:00:00Z"), ZoneId.of("Europe/Bucharest"));
        reassignmentService = new ReassignmentService(
                mock(CatalogApi.class),
                reservationApi,
                mock(NotificationService.class),
                mock(ReassignmentBookingProcessor.class),
                reassignmentLogRepository,
                clock);
    }

    @Test
    @DisplayName("without filters returns all seeded logs ordered by createdAt DESC, id DESC with userIds")
    void withoutFilters_returnsAllRowsNewestFirstWithIdDescTieBreaker() {
        PageResponse<ReassignmentLogResponse> page = reassignmentService.getLogs(null, null, 0, 20);

        assertThat(page.content())
                .as("unfiltered getLogs must preserve createdAt DESC, id DESC order; see ReassignmentService.getLogs")
                .filteredOn(item -> item.id() >= row1IncAReassigned.getId())
                .extracting(ReassignmentLogResponse::id)
                .containsSubsequence(
                        row5RetiredReassigned.getId(),
                        row4IncBForceCancelled.getId(),
                        row3IncBReassignedSameTs.getId(),
                        row2IncAForceCancelled.getId(),
                        row1IncAReassigned.getId());
    }

    @Test
    @DisplayName("incidentId filter alone returns only rows of that incident newest-first")
    void filtersByIncidentIdOnly_excludesOtherIncidentAndRetiredRows() {
        PageResponse<ReassignmentLogResponse> page = reassignmentService.getLogs(incidentAId, null, 0, 20);

        assertThat(page.content())
                .as(
                        "incidentId filter must exclude other incidents and RETIRED (null incidentId) rows; see ReassignmentService.getLogs")
                .extracting(ReassignmentLogResponse::id)
                .containsExactly(row2IncAForceCancelled.getId(), row1IncAReassigned.getId());
        assertThat(page.content())
                .as("filtered rows must carry each booking owner's userId; see ReassignmentService.getLogs")
                .extracting(ReassignmentLogResponse::userId)
                .containsExactly(student2Id, student1Id);
    }

    @Test
    @DisplayName("outcome filter alone returns matching rows across all incidents newest-first")
    void filtersByOutcomeOnly_returnsMatchingRowsAcrossIncidents() {
        PageResponse<ReassignmentLogResponse> page =
                reassignmentService.getLogs(null, ReassignmentOutcome.FORCE_CANCELLED, 0, 20);

        assertThat(page.content())
                .as(
                        "outcome filter alone must match FORCE_CANCELLED rows across incidents in createdAt DESC, id DESC order; see ReassignmentService.getLogs")
                .extracting(ReassignmentLogResponse::id)
                .filteredOn(id -> id >= row1IncAReassigned.getId())
                .containsExactly(row4IncBForceCancelled.getId(), row2IncAForceCancelled.getId());
    }

    @Test
    @DisplayName("incidentId and outcome together narrow to rows matching both predicates")
    void combinesIncidentIdAndOutcomeFilters() {
        PageResponse<ReassignmentLogResponse> pageA =
                reassignmentService.getLogs(incidentAId, ReassignmentOutcome.REASSIGNED, 0, 20);
        PageResponse<ReassignmentLogResponse> pageB =
                reassignmentService.getLogs(incidentBId, ReassignmentOutcome.REASSIGNED, 0, 20);

        assertThat(pageA.content())
                .as("incidentA + REASSIGNED must match only row1; see ReassignmentService.getLogs")
                .extracting(ReassignmentLogResponse::id)
                .containsExactly(row1IncAReassigned.getId());
        assertThat(pageB.content())
                .as("incidentB + REASSIGNED must match only row3; see ReassignmentService.getLogs")
                .extracting(ReassignmentLogResponse::id)
                .containsExactly(row3IncBReassignedSameTs.getId());
    }
}
