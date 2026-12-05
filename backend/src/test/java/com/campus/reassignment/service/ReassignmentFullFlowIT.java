package com.campus.reassignment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.http.MediaType.TEXT_EVENT_STREAM;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.notification.service.LiveStreams;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Full-flow HTTP + PostgreSQL 18 integration test covering the end-to-end M2 reservation,
 * next-free-slots recommender (#353), maintenance impact simulator (#351), incident-triggered
 * automatic reassignment (#37/#40), and FIFO waitlist auto-promotion (#349/#350) flows together.
 */
@SpringBootTest
@AutoConfigureMockMvc
class ReassignmentFullFlowIT {

    private static final DateTimeFormatter ISO_LOCAL = DateTimeFormatter.ISO_LOCAL_DATE_TIME;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private Clock clock;

    @Autowired
    private LiveStreams liveStreams;

    private Long student1Id;
    private Long student2Id;
    private Long adminId;
    private Long categoryId;
    private Long labRoomId;
    private Long primaryAssetId;
    private Long substituteAssetId;
    private String primaryAssetName;
    private String substituteAssetName;

    @BeforeEach
    void setUp() {
        // Keep raw-SQL column lists in sync with User, Category, LabRoom, and Asset entities.
        String tag = UUID.randomUUID().toString().substring(0, 8);
        String model = "FULLFLOW-DS1054Z-" + tag;
        primaryAssetName = "FullFlow Primary " + tag;
        substituteAssetName = "FullFlow Substitute " + tag;

        student1Id = jdbcTemplate.queryForObject("""
                INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)
                VALUES (?, '{bcrypt}hash', 'FullFlow Student 1', 'STUDENT', true, NOW())
                RETURNING id
                """, Long.class, "ff-s1-" + tag + "@test.local");

        student2Id = jdbcTemplate.queryForObject("""
                INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)
                VALUES (?, '{bcrypt}hash', 'FullFlow Student 2', 'STUDENT', true, NOW())
                RETURNING id
                """, Long.class, "ff-s2-" + tag + "@test.local");

        adminId = jdbcTemplate.queryForObject("""
                INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)
                VALUES (?, '{bcrypt}hash', 'FullFlow Admin', 'ADMIN', true, NOW())
                RETURNING id
                """, Long.class, "ff-admin-" + tag + "@test.local");

        categoryId = jdbcTemplate.queryForObject(
                "INSERT INTO categories (name) VALUES (?) RETURNING id", Long.class, "FullFlow Scopes " + tag);

        labRoomId = jdbcTemplate.queryForObject(
                "INSERT INTO lab_rooms (code, name) VALUES (?, ?) RETURNING id",
                Long.class,
                "FF-" + tag,
                "FullFlow Lab " + tag);

        primaryAssetId = jdbcTemplate.queryForObject(
                """
                INSERT INTO assets (name, model, serial_number, status, category_id, lab_room_id, created_at, updated_at)
                VALUES (?, ?, ?, 'AVAILABLE', ?, ?, NOW(), NOW())
                RETURNING id
                """, Long.class, primaryAssetName, model, "SN-FF-1-" + tag, categoryId, labRoomId);

        substituteAssetId = jdbcTemplate.queryForObject(
                """
                INSERT INTO assets (name, model, serial_number, status, category_id, lab_room_id, created_at, updated_at)
                VALUES (?, ?, ?, 'AVAILABLE', ?, ?, NOW(), NOW())
                RETURNING id
                """, Long.class, substituteAssetName, model, "SN-FF-2-" + tag, categoryId, labRoomId);
    }

    @AfterEach
    void tearDown() {
        if (student1Id != null) {
            liveStreams.completeAll(student1Id);
        }
        if (student2Id != null) {
            liveStreams.completeAll(student2Id);
        }
        jdbcTemplate.update(
                "DELETE FROM reassignment_log WHERE from_asset_id IN (?, ?) OR to_asset_id IN (?, ?)",
                primaryAssetId,
                substituteAssetId,
                primaryAssetId,
                substituteAssetId);
        // Delete audit_logs before waitlist_entries and reservations so subqueries match exact IDs (no LIKE prefix
        // ambiguity).
        jdbcTemplate.update(
                "DELETE FROM audit_logs WHERE actor_id IN (?, ?, ?) "
                        + "OR (entity_type = 'Reservation' AND entity_id IN "
                        + "(SELECT id FROM reservations WHERE asset_id IN (?, ?) OR original_asset_id IN (?, ?))) "
                        + "OR (entity_type = 'WaitlistEntry' AND entity_id IN "
                        + "(SELECT id FROM waitlist_entries WHERE asset_id IN (?, ?)))",
                student1Id,
                student2Id,
                adminId,
                primaryAssetId,
                substituteAssetId,
                primaryAssetId,
                substituteAssetId,
                primaryAssetId,
                substituteAssetId);
        jdbcTemplate.update("DELETE FROM waitlist_entries WHERE asset_id IN (?, ?)", primaryAssetId, substituteAssetId);
        jdbcTemplate.update("DELETE FROM incident_reports WHERE asset_id IN (?, ?)", primaryAssetId, substituteAssetId);
        jdbcTemplate.update(
                "DELETE FROM reservations WHERE asset_id IN (?, ?) OR original_asset_id IN (?, ?)",
                primaryAssetId,
                substituteAssetId,
                primaryAssetId,
                substituteAssetId);
        jdbcTemplate.update("DELETE FROM assets WHERE id IN (?, ?)", primaryAssetId, substituteAssetId);
        jdbcTemplate.update("DELETE FROM lab_rooms WHERE id = ?", labRoomId);
        jdbcTemplate.update("DELETE FROM categories WHERE id = ?", categoryId);
        jdbcTemplate.update("DELETE FROM users WHERE id IN (?, ?, ?)", student1Id, student2Id, adminId);
    }

    @Test
    @DisplayName(
            "full M2 flow: booking -> next-free-slots -> simulator dry-run -> incident reassignment -> cancel -> waitlist auto-promotion")
    void fullFlow_bookingRecommenderSimulatorIncidentReassignmentAndWaitlistPromotion() throws Exception {
        // Use the injected app Clock (like DemoFlowIT.pickBookingDay) instead of a @TestConfiguration fixed clock
        // so Spring reuses the cached @SpringBootTest context and avoids opening an extra HikariCP pool.
        LocalDateTime nextWeekday =
                LocalDateTime.now(clock).plusDays(1).withMinute(0).withSecond(0).withNano(0);
        while (nextWeekday.getDayOfWeek() == DayOfWeek.SATURDAY || nextWeekday.getDayOfWeek() == DayOfWeek.SUNDAY) {
            nextWeekday = nextWeekday.plusDays(1);
        }
        LocalDateTime slotStart = nextWeekday.withHour(10);
        LocalDateTime slotEnd = nextWeekday.withHour(12);
        LocalDateTime windowStart = nextWeekday.withHour(8);
        LocalDateTime windowEnd = nextWeekday.withHour(18);

        // Step 1 (Calin, ReservationService.createReservation): Student 1 books primaryAsset [10:00, 12:00]
        MvcResult bookResult = mockMvc.perform(post("/api/v1/reservations")
                        .with(studentJwt(student1Id))
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"assetId":%d,"startTime":"%s","endTime":"%s"}
                                """.formatted(primaryAssetId, ISO_LOCAL.format(slotStart), ISO_LOCAL.format(slotEnd))))
                .andExpect(status().isCreated())
                .andReturn();
        long reservationId = objectMapper
                .readTree(bookResult.getResponse().getContentAsString())
                .get("id")
                .asLong();

        // Step 2 (Calin, NextFreeSlotsService.getNextFreeSlots): recommender skips 10:00-12:00 and returns 12:00-14:00
        MvcResult nextSlotsResult = mockMvc.perform(get("/api/v1/reservations/next-free-slots")
                        .with(studentJwt(student2Id))
                        .param("assetId", String.valueOf(primaryAssetId))
                        .param("durationMinutes", "120")
                        .param("from", ISO_LOCAL.format(slotStart))
                        .param("limit", "2"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode nextSlotsJson =
                objectMapper.readTree(nextSlotsResult.getResponse().getContentAsString());
        assertThat(nextSlotsJson.get("bookable").asBoolean())
                .as("AVAILABLE asset must report bookable=true; see NextFreeSlotsService.getNextFreeSlots")
                .isTrue();
        assertThat(nextSlotsJson.get("slots").get(0).get("startTime").asText())
                .as("first free 2h slot must start at 12:00 right after Student 1's 10:00-12:00 booking; "
                        + "see NextFreeSlotsService.getNextFreeSlots")
                .isEqualTo(ISO_LOCAL.format(slotEnd));
        assertThat(nextSlotsJson.get("slots").get(0).get("endTime").asText())
                .as("first free 2h slot must end at 14:00; see NextFreeSlotsService.getNextFreeSlots")
                .isEqualTo(ISO_LOCAL.format(slotEnd.plusHours(2)));

        // Step 3 (Calin, MaintenanceImpactSimulator.simulate): dry run predicts 1 REASSIGNED to substituteAsset
        MvcResult simResult = mockMvc.perform(post("/api/v1/admin/reassignments/simulate")
                        .with(adminJwt(adminId))
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"assetId":%d,"windowStart":"%s","windowEnd":"%s"}
                                """.formatted(
                                        primaryAssetId, ISO_LOCAL.format(windowStart), ISO_LOCAL.format(windowEnd))))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode simJson = objectMapper.readTree(simResult.getResponse().getContentAsString());
        JsonNode simBooking = simJson.get("bookings").get(0);
        assertThat(simJson.get("reassignedCount").asInt())
                .as("simulator must predict 1 reassigned booking; see MaintenanceImpactSimulator.simulate")
                .isEqualTo(1);
        assertThat(simJson.get("forceCancelledCount").asInt())
                .as("simulator must predict 0 force-cancelled bookings when a same-model substitute is free; "
                        + "see MaintenanceImpactSimulator.simulate")
                .isZero();
        assertThat(simJson.get("disruptionScore").asInt())
                .as("weighted disruptionScore must be 1 (1*reassigned + 3*forceCancelled); "
                        + "see MaintenanceImpactSimulator.simulate")
                .isEqualTo(1);
        assertThat(simBooking.get("reservationId").asLong())
                .as("simulated booking must match Student 1's reservation id; see MaintenanceImpactSimulator.simulate")
                .isEqualTo(reservationId);
        assertThat(simBooking.get("outcome").asText())
                .as("simulated outcome must be REASSIGNED; see MaintenanceImpactSimulator.simulateSingleBooking")
                .isEqualTo("REASSIGNED");
        long predictedSubstituteId = simBooking.get("substituteAssetId").asLong();
        assertThat(predictedSubstituteId)
                .as("simulator must pick the free same-model substituteAsset; see SameModelStrategy.findCandidates")
                .isEqualTo(substituteAssetId);
        assertThat(simBooking.get("strategy").asText())
                .as(
                        "same-model substitute must be chosen by SameModelStrategy; see MaintenanceImpactSimulator.simulateSingleBooking")
                .isEqualTo("SameModelStrategy");

        Integer logsBeforeIncident = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM reassignment_log WHERE reservation_id = ?", Integer.class, reservationId);
        assertThat(logsBeforeIncident)
                .as("simulator dry-run must write zero reassignment_log rows; see MaintenanceImpactSimulator.simulate")
                .isZero();

        // Open Student 1's SSE stream before the incident so we verify real-time push of #449 texts (#290/#444).
        MvcResult student1Stream = mockMvc.perform(
                        get("/api/v1/live/stream").with(studentJwt(student1Id)).accept(TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andReturn();

        // Step 4 (Stefania IncidentService.reportIncident -> Calin ReassignmentService.handle): HIGH incident triggers
        // AFTER_COMMIT reassignment
        MvcResult incidentResult = mockMvc.perform(post("/api/v1/incidents")
                        .with(studentJwt(student1Id))
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"assetId":%d,"description":"Power supply burnt during lab","severity":"HIGH"}
                                """.formatted(primaryAssetId)))
                .andExpect(status().isCreated())
                .andReturn();
        long incidentId = objectMapper
                .readTree(incidentResult.getResponse().getContentAsString())
                .get("id")
                .asLong();

        Long actualAssetAfterMove = jdbcTemplate.queryForObject(
                "SELECT asset_id FROM reservations WHERE id = ?", Long.class, reservationId);
        Long originalAssetAfterMove = jdbcTemplate.queryForObject(
                "SELECT original_asset_id FROM reservations WHERE id = ?", Long.class, reservationId);
        assertThat(actualAssetAfterMove)
                .as(
                        "real reassignment must move booking to the exact substitute predicted by MaintenanceImpactSimulator; "
                                + "see ReassignmentService.handle")
                .isEqualTo(predictedSubstituteId);
        assertThat(originalAssetAfterMove)
                .as(
                        "reassigned booking must record original_asset_id = primaryAssetId; see ReservationService.moveToAsset")
                .isEqualTo(primaryAssetId);

        // Verify Student 1's live SSE notification carries slot, both asset names, and strategy label (#449).
        String student1Sse = student1Stream.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(student1Sse)
                .as("reassignment must push an SSE notification naming slot, both assets, and strategy; "
                        + "see ReassignmentService.handle and LoggingNotificationService.notifyUser")
                .contains("event:notification")
                .contains("Reservation Reassigned")
                .contains("10:00\u201312:00")
                .contains(primaryAssetName)
                .contains(substituteAssetName)
                .contains("same model substitute");
        liveStreams.completeAll(student1Id);
        mockMvc.perform(asyncDispatch(student1Stream)).andExpect(status().isOk());

        // Verify My reservations + My usage HTTP views reflect the reassigned booking (#444/#448).
        mockMvc.perform(get("/api/v1/reservations/me").with(studentJwt(student1Id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[?(@.id == %d)].assetId", reservationId)
                        .value(org.hamcrest.Matchers.contains(substituteAssetId.intValue())))
                .andExpect(jsonPath("$.content[?(@.id == %d)].originalAssetId", reservationId)
                        .value(org.hamcrest.Matchers.contains(primaryAssetId.intValue())))
                .andExpect(jsonPath("$.content[?(@.id == %d)].status", reservationId)
                        .value(org.hamcrest.Matchers.contains("CONFIRMED")));

        int expectedSameMonthBookings =
                slotStart.getMonth() == LocalDateTime.now(clock).getMonth() ? 1 : 0;
        mockMvc.perform(get("/api/v1/reservations/me/summary").with(studentJwt(student1Id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeCount").value(1))
                .andExpect(jsonPath("$.reassignedCount").value(1))
                .andExpect(jsonPath("$.bookingsThisMonth").value(expectedSameMonthBookings))
                .andExpect(jsonPath("$.topAssetId").value(substituteAssetId))
                .andExpect(jsonPath("$.topAssetCount").value(1));

        // Verify reassignment log is exposed via GET /api/v1/admin/reassignments with userId and optional filters
        mockMvc.perform(get("/api/v1/admin/reassignments")
                        .with(adminJwt(adminId))
                        .param("incidentId", String.valueOf(incidentId))
                        .param("outcome", "REASSIGNED")
                        .param("page", "0")
                        .param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[?(@.reservationId == %d)].incidentId", reservationId)
                        .value(org.hamcrest.Matchers.contains((int) incidentId)))
                .andExpect(jsonPath("$.content[?(@.reservationId == %d)].userId", reservationId)
                        .value(org.hamcrest.Matchers.contains(student1Id.intValue())))
                .andExpect(jsonPath("$.content[?(@.reservationId == %d)].outcome", reservationId)
                        .value(org.hamcrest.Matchers.contains("REASSIGNED")));

        mockMvc.perform(get("/api/v1/admin/reassignments")
                        .with(adminJwt(adminId))
                        .param("incidentId", String.valueOf(incidentId))
                        .param("outcome", "FORCE_CANCELLED")
                        .param("page", "0")
                        .param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isEmpty());

        // 5. Student 2 joins FIFO waitlist for the now-occupied substituteAsset [10:00, 12:00]
        MvcResult wlResult = mockMvc.perform(post("/api/v1/reservations/waitlist")
                        .with(studentJwt(student2Id))
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"assetId":%d,"startTime":"%s","endTime":"%s"}
                                """.formatted(
                                        substituteAssetId, ISO_LOCAL.format(slotStart), ISO_LOCAL.format(slotEnd))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("WAITING"))
                .andReturn();
        long waitlistId = objectMapper
                .readTree(wlResult.getResponse().getContentAsString())
                .get("id")
                .asLong();

        // Open Student 2's SSE stream before cancel so we verify live push of waitlist promotion (#350/#290).
        MvcResult student2Stream = mockMvc.perform(
                        get("/api/v1/live/stream").with(studentJwt(student2Id)).accept(TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andReturn();

        // 6. Student 1 cancels the moved booking -> SlotFreedEvent AFTER_COMMIT automatically promotes Student 2
        mockMvc.perform(post("/api/v1/reservations/{id}/cancel", reservationId).with(studentJwt(student1Id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        String promotedWaitlistStatus = jdbcTemplate.queryForObject(
                "SELECT status FROM waitlist_entries WHERE id = ?", String.class, waitlistId);
        Long promotedReservationId = jdbcTemplate.queryForObject(
                "SELECT promoted_reservation_id FROM waitlist_entries WHERE id = ?", Long.class, waitlistId);
        assertThat(promotedWaitlistStatus)
                .as(
                        "cancelling the reassigned booking must auto-promote Student 2's waitlist entry via SlotFreedEvent; "
                                + "see WaitlistPromotionListener.onSlotFreed")
                .isEqualTo("PROMOTED");
        assertThat(promotedReservationId)
                .as("promoted waitlist entry must link to the newly created CONFIRMED reservation; "
                        + "see WaitlistService.processNextPromotionStep")
                .isNotNull();

        String promotedBookingStatus = jdbcTemplate.queryForObject(
                "SELECT status FROM reservations WHERE id = ?", String.class, promotedReservationId);
        assertThat(promotedBookingStatus)
                .as("auto-promoted reservation must be CONFIRMED; see WaitlistService.processNextPromotionStep")
                .isEqualTo("CONFIRMED");

        String student2Sse = student2Stream.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(student2Sse)
                .as("waitlist auto-promotion must push an SSE notification to Student 2; "
                        + "see WaitlistService.processNextPromotionStep and LoggingNotificationService.notifyUser")
                .contains("event:notification")
                .contains("Waitlist Spot Confirmed")
                .contains("#" + waitlistId)
                .contains("#" + promotedReservationId);
        liveStreams.completeAll(student2Id);
        mockMvc.perform(asyncDispatch(student2Stream)).andExpect(status().isOk());

        // Verify Student 2's HTTP reservations & usage summary reflect the promoted booking (#448).
        mockMvc.perform(get("/api/v1/reservations/me").with(studentJwt(student2Id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[?(@.id == %d)].assetId", promotedReservationId)
                        .value(org.hamcrest.Matchers.contains(substituteAssetId.intValue())))
                .andExpect(jsonPath("$.content[?(@.id == %d)].status", promotedReservationId)
                        .value(org.hamcrest.Matchers.contains("CONFIRMED")));

        mockMvc.perform(get("/api/v1/reservations/me/summary").with(studentJwt(student2Id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeCount").value(1))
                .andExpect(jsonPath("$.reassignedCount").value(0))
                .andExpect(jsonPath("$.bookingsThisMonth").value(expectedSameMonthBookings))
                .andExpect(jsonPath("$.topAssetId").value(substituteAssetId))
                .andExpect(jsonPath("$.topAssetCount").value(1));
    }

    private static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
                    .JwtRequestPostProcessor
            studentJwt(Long userId) {
        return jwt().jwt(j -> j.subject(String.valueOf(userId)))
                .authorities(new SimpleGrantedAuthority("ROLE_STUDENT"));
    }

    private static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
                    .JwtRequestPostProcessor
            adminJwt(Long userId) {
        return jwt().jwt(j -> j.subject(String.valueOf(userId))).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }
}
