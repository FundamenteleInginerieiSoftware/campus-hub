package com.campus.project;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.jayway.jsonpath.JsonPath;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * End-to-end HTTP + PostgreSQL integration test for the bilingual project guide and bundle booking:
 * {@code GET /api/v1/projects}, {@code GET /api/v1/projects/{slug}} with live availability, and
 * {@code POST /api/v1/projects/{slug}/reserve}. Shares the default {@code @SpringBootTest} context
 * with {@code AuthFlowIT} (no extra Hikari pool).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ProjectFlowIT {

    private static final String SLUG = "multimeter-basics";

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Autowired
    Clock clock;

    @Autowired
    JsonMapper jsonMapper;

    private String studentToken;
    private String secondStudentToken;
    private long flukeAssetId;
    private long breadboardAssetId;
    private LocalDateTime slotStart;
    private LocalDateTime slotEnd;

    @BeforeEach
    void setUp() throws Exception {
        String adminEmail = "proj-admin-" + UUID.randomUUID() + "@campus.test";
        jdbcTemplate.update("""
                INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)
                VALUES (?, ?, 'Project Admin', 'ADMIN', true, NOW())
                """, adminEmail, passwordEncoder.encode("secret123"));
        String adminToken = login(adminEmail);
        studentToken = registerAndLogin("proj-student-a-" + UUID.randomUUID() + "@campus.test");
        secondStudentToken = registerAndLogin("proj-student-b-" + UUID.randomUUID() + "@campus.test");

        long categoryId = createdId(adminToken, "/api/v1/admin/categories", "{\"name\": \"Project Flow Gear\"}");
        long labRoomId =
                createdId(adminToken, "/api/v1/admin/lab-rooms", "{\"code\": \"PF-1\", \"name\": \"Project Lab\"}");

        // multimeter-basics requires 1x "Fluke 115" and 1x "Breadboard + jumper wire kit".
        flukeAssetId = createdId(adminToken, "/api/v1/admin/assets", """
                {"name": "Fluke 115 #1", "model": "Fluke 115", "serialNumber": "SN-PF-FLUKE-1",
                 "categoryId": %d, "labRoomId": %d}
                """.formatted(categoryId, labRoomId));
        breadboardAssetId = createdId(adminToken, "/api/v1/admin/assets", """
                {"name": "Breadboard Kit #1", "model": "Breadboard + jumper wire kit", "serialNumber": "SN-PF-BB-1",
                 "categoryId": %d, "labRoomId": %d}
                """.formatted(categoryId, labRoomId));

        LocalDate bookingDay = LocalDateTime.now(clock).toLocalDate().plusDays(1);
        while (bookingDay.getDayOfWeek() == DayOfWeek.SATURDAY || bookingDay.getDayOfWeek() == DayOfWeek.SUNDAY) {
            bookingDay = bookingDay.plusDays(1);
        }
        slotStart = bookingDay.atTime(10, 0);
        slotEnd = bookingDay.atTime(12, 0);
    }

    @Test
    void searchReturnsLocalizedProjectsAndRequiresLogin() throws Exception {
        MockHttpServletResponse unauthenticated =
                mockMvc.perform(get("/api/v1/projects")).andReturn().getResponse();
        assertThat(unauthenticated.getStatus())
                .as(
                        "GET /api/v1/projects without a JWT must return 401 (body: %s); see SecurityConfig.apiChain",
                        unauthenticated.getContentAsString())
                .isEqualTo(401);

        MockHttpServletResponse roResponse = mockMvc.perform(get("/api/v1/projects")
                        .header("Authorization", studentToken)
                        .param("q", "multimetru")
                        .param("lang", "ro"))
                .andReturn()
                .getResponse();
        assertThat(roResponse.getStatus())
                .as(
                        "GET /api/v1/projects?q=multimetru&lang=ro must return 200 (body: %s); see ProjectController.search",
                        roResponse.getContentAsString())
                .isEqualTo(200);
        JsonNode roBody = jsonMapper.readTree(roResponse.getContentAsString());
        assertThat(roBody.path("items").path(0).path("slug").asString())
                .as("Romanian keyword 'multimetru' must rank multimeter-basics first; see ProjectSearch.search")
                .isEqualTo(SLUG);
        assertThat(roBody.path("items").path(0).path("title").asString())
                .as("lang=ro must return the Romanian title; see ProjectService.search")
                .containsIgnoringCase("multimetrul");

        MockHttpServletResponse enResponse = mockMvc.perform(get("/api/v1/projects")
                        .header("Authorization", studentToken)
                        .param("q", "multimeter")
                        .param("lang", "en"))
                .andReturn()
                .getResponse();
        assertThat(enResponse.getStatus())
                .as(
                        "GET /api/v1/projects?q=multimeter&lang=en must return 200 (body: %s); see ProjectController.search",
                        enResponse.getContentAsString())
                .isEqualTo(200);
        assertThat(jsonMapper
                        .readTree(enResponse.getContentAsString())
                        .path("items")
                        .path(0)
                        .path("title")
                        .asString())
                .as("lang=en must return the English title; see ProjectService.search")
                .containsIgnoringCase("multimeter");
    }

    @Test
    void detailsShowsLiveSlotAvailabilityAndReserveCreatesRealBundle() throws Exception {
        MockHttpServletResponse beforeDetails = mockMvc.perform(get("/api/v1/projects/{slug}", SLUG)
                        .header("Authorization", studentToken)
                        .param("lang", "en")
                        .param("start", slotStart.toString())
                        .param("end", slotEnd.toString()))
                .andReturn()
                .getResponse();
        assertThat(beforeDetails.getStatus())
                .as(
                        "GET /api/v1/projects/{slug} with slot must return 200 (body: %s); see ProjectController.details",
                        beforeDetails.getContentAsString())
                .isEqualTo(200);
        JsonNode beforeJson = jsonMapper.readTree(beforeDetails.getContentAsString());
        assertThat(beforeJson.path("slotChecked").asBoolean())
                .as("passing start and end checks live slot availability; see ProjectService.details")
                .isTrue();
        assertThat(beforeJson.path("reservable").asBoolean())
                .as("both required models have 1 free unit in the slot; see ProjectService.details")
                .isTrue();
        assertThat(beforeJson.path("components").path(0).path("available").asInt())
                .as("Fluke 115 has 1 free unit before booking; see ProjectService.details")
                .isEqualTo(1);
        assertThat(beforeJson.path("components").path(1).path("available").asInt())
                .as("Breadboard + jumper wire kit has 1 free unit before booking; see ProjectService.details")
                .isEqualTo(1);

        String reserveBody = """
                {"start": "%s", "end": "%s"}
                """.formatted(slotStart, slotEnd);
        MockHttpServletResponse reserveResponse = mockMvc.perform(post("/api/v1/projects/{slug}/reserve", SLUG)
                        .header("Authorization", studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reserveBody))
                .andReturn()
                .getResponse();
        assertThat(reserveResponse.getStatus())
                .as(
                        "POST /api/v1/projects/{slug}/reserve must return 201 (body: %s); see ProjectController.reserve",
                        reserveResponse.getContentAsString())
                .isEqualTo(201);
        JsonNode reserveJson = jsonMapper.readTree(reserveResponse.getContentAsString());
        String bundleId = reserveJson.path("bundleId").asString();
        assertThat(bundleId)
                .as("reserve must return a non-empty bundleId created by ReservationApi.bookBundle")
                .isNotBlank();
        List<Long> reservedAssetIds = List.of(
                reserveJson.path("items").path(0).path("assetId").asLong(),
                reserveJson.path("items").path(1).path("assetId").asLong());
        assertThat(reservedAssetIds)
                .as("reserve must pick both seeded kit assets; see ProjectReservationService.reserve")
                .containsExactlyInAnyOrder(flukeAssetId, breadboardAssetId);

        // Verify real reservations persisted in ReservationApi with the same bundleId.
        MockHttpServletResponse myReservations = mockMvc.perform(
                        get("/api/v1/reservations/me").header("Authorization", studentToken))
                .andReturn()
                .getResponse();
        assertThat(myReservations.getStatus())
                .as(
                        "GET /api/v1/reservations/me must return 200 (body: %s); see ReservationController",
                        myReservations.getContentAsString())
                .isEqualTo(200);
        JsonNode myResJson = jsonMapper.readTree(myReservations.getContentAsString());
        assertThat(myResJson.path("totalElements").asInt())
                .as("booking the 2-item project kit creates 2 real reservations; see ProjectReservationService.reserve")
                .isEqualTo(2);
        assertThat(myResJson.path("content").path(0).path("bundleId").asString())
                .as("first reservation carries the returned bundleId; see ReservationApi.bookBundle")
                .isEqualTo(bundleId);
        assertThat(myResJson.path("content").path(1).path("bundleId").asString())
                .as("second reservation shares the same bundleId; see ReservationApi.bookBundle")
                .isEqualTo(bundleId);

        // Live availability for the same slot is now 0 and reservable=false.
        MockHttpServletResponse afterDetails = mockMvc.perform(get("/api/v1/projects/{slug}", SLUG)
                        .header("Authorization", secondStudentToken)
                        .param("lang", "en")
                        .param("start", slotStart.toString())
                        .param("end", slotEnd.toString()))
                .andReturn()
                .getResponse();
        JsonNode afterJson = jsonMapper.readTree(afterDetails.getContentAsString());
        assertThat(afterJson.path("reservable").asBoolean())
                .as("slot is no longer reservable after all units are booked; see ProjectService.details")
                .isFalse();
        assertThat(afterJson.path("components").path(0).path("available").asInt())
                .as("Fluke 115 has 0 free units in the booked slot; see ProjectService.details")
                .isZero();
    }

    @Test
    void reserveRejectsWhenUnavailableOrUnauthenticated() throws Exception {
        String reserveBody = """
                {"start": "%s", "end": "%s"}
                """.formatted(slotStart, slotEnd);

        MockHttpServletResponse unauthenticated = mockMvc.perform(post("/api/v1/projects/{slug}/reserve", SLUG)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reserveBody))
                .andReturn()
                .getResponse();
        assertThat(unauthenticated.getStatus())
                .as(
                        "POST /api/v1/projects/{slug}/reserve without a JWT must return 401 (body: %s); see SecurityConfig.apiChain",
                        unauthenticated.getContentAsString())
                .isEqualTo(401);

        // First student books the only units available in this slot.
        MockHttpServletResponse first = mockMvc.perform(post("/api/v1/projects/{slug}/reserve", SLUG)
                        .header("Authorization", studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reserveBody))
                .andReturn()
                .getResponse();
        assertThat(first.getStatus())
                .as("setup: first student books the kit (body: %s)", first.getContentAsString())
                .isEqualTo(201);

        // Second student tries to reserve the same slot: no free units remain -> 409 PROJECT_COMPONENT_UNAVAILABLE.
        MockHttpServletResponse second = mockMvc.perform(post("/api/v1/projects/{slug}/reserve", SLUG)
                        .header("Authorization", secondStudentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reserveBody))
                .andReturn()
                .getResponse();
        assertThat(second.getStatus())
                .as(
                        "second student reserving an already-taken kit must return 409 (body: %s); see ProjectReservationService.pickUnits",
                        second.getContentAsString())
                .isEqualTo(409);
        assertThat(jsonMapper.readTree(second.getContentAsString()).path("code").asString())
                .as(
                        "unavailable project kit must return PROJECT_COMPONENT_UNAVAILABLE; see ProjectReservationService.pickUnits")
                .isEqualTo("PROJECT_COMPONENT_UNAVAILABLE");
    }

    private long createdId(String token, String path, String json) throws Exception {
        MockHttpServletResponse response = mockMvc.perform(post(path)
                        .header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andReturn()
                .getResponse();
        assertThat(response.getStatus())
                .as("setup POST %s failed (body: %s)", path, response.getContentAsString())
                .isEqualTo(201);
        return ((Number) JsonPath.read(response.getContentAsString(), "$.id")).longValue();
    }

    private String registerAndLogin(String email) throws Exception {
        MockHttpServletResponse reg = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \"" + email
                                + "\", \"password\": \"secret123\", \"fullName\": \"Proj Student\"}"))
                .andReturn()
                .getResponse();
        assertThat(reg.getStatus())
                .as("setup register failed (body: %s)", reg.getContentAsString())
                .isEqualTo(201);
        return login(email);
    }

    private String login(String email) throws Exception {
        MockHttpServletResponse response = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\": \"" + email + "\", \"password\": \"secret123\"}"))
                .andReturn()
                .getResponse();
        assertThat(response.getStatus())
                .as("setup login failed (body: %s)", response.getContentAsString())
                .isEqualTo(200);
        return "Bearer " + JsonPath.read(response.getContentAsString(), "$.accessToken");
    }
}
