package com.campus.reassignment.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.common.error.GlobalExceptionHandler;
import com.campus.common.paging.PageResponse;
import com.campus.config.SecurityConfig;
import com.campus.reassignment.domain.ReassignmentOutcome;
import com.campus.reassignment.domain.ReassignmentTrigger;
import com.campus.reassignment.service.MaintenanceImpactSimulator;
import com.campus.reassignment.service.ReassignmentService;
import com.jayway.jsonpath.JsonPath;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@WebMvcTest(AdminReassignmentController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class AdminReassignmentControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ReassignmentService reassignmentService;

    @MockitoBean
    private MaintenanceImpactSimulator maintenanceImpactSimulator;

    private final ReassignmentLogResponse sampleLog = new ReassignmentLogResponse(
            1L,
            100L,
            ReassignmentTrigger.INCIDENT,
            10L,
            42L,
            501L,
            502L,
            ReassignmentOutcome.REASSIGNED,
            "SameModelStrategy",
            LocalDateTime.of(2026, 11, 2, 10, 0));

    @Test
    @DisplayName("GET /api/v1/admin/reassignments returns 401 when anonymous")
    void getLogsUnauthenticatedReturns401() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reassignments")).andExpect(status().isUnauthorized());

        verifyNoInteractions(reassignmentService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("GET /api/v1/admin/reassignments returns 403 when user is student")
    void getLogsForbiddenForStudent() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reassignments")).andExpect(status().isForbidden());

        verifyNoInteractions(reassignmentService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reassignments returns 200 with PageResponse when admin")
    void getLogsSuccessForAdmin() throws Exception {
        PageResponse<ReassignmentLogResponse> page = new PageResponse<>(List.of(sampleLog), 0, 20, 1, 1);

        when(reassignmentService.getLogs(isNull(), isNull(), anyInt(), anyInt()))
                .thenReturn(page);

        mockMvc.perform(get("/api/v1/admin/reassignments").param("page", "0").param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(20))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.totalPages").value(1))
                .andExpect(jsonPath("$.content[0].id").value(1))
                .andExpect(jsonPath("$.content[0].incidentId").value(100))
                .andExpect(jsonPath("$.content[0].trigger").value("INCIDENT"))
                .andExpect(jsonPath("$.content[0].reservationId").value(10))
                .andExpect(jsonPath("$.content[0].userId").value(42))
                .andExpect(jsonPath("$.content[0].fromAssetId").value(501))
                .andExpect(jsonPath("$.content[0].toAssetId").value(502))
                .andExpect(jsonPath("$.content[0].outcome").value("REASSIGNED"))
                .andExpect(jsonPath("$.content[0].strategy").value("SameModelStrategy"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reassignments forwards optional incidentId and outcome filters")
    void getLogsForwardsOptionalFilters() throws Exception {
        PageResponse<ReassignmentLogResponse> page = new PageResponse<>(List.of(sampleLog), 0, 20, 1, 1);
        when(reassignmentService.getLogs(100L, ReassignmentOutcome.REASSIGNED, 0, 20))
                .thenReturn(page);

        mockMvc.perform(get("/api/v1/admin/reassignments")
                        .param("incidentId", "100")
                        .param("outcome", "REASSIGNED")
                        .param("page", "0")
                        .param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].userId").value(42));

        verify(reassignmentService).getLogs(eq(100L), eq(ReassignmentOutcome.REASSIGNED), eq(0), eq(20));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reassignments returns 400 when incidentId is less than 1")
    void getLogsRejectsNonPositiveIncidentId() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reassignments").param("incidentId", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        verifyNoInteractions(reassignmentService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reassignments returns 400 when outcome is invalid")
    void getLogsRejectsInvalidOutcome() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reassignments").param("outcome", "INVALID"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));

        verifyNoInteractions(reassignmentService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reassignments returns 400 when page is negative")
    void getLogsInvalidPageReturns400() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reassignments").param("page", "-1")).andExpect(status().isBadRequest());

        verifyNoInteractions(reassignmentService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reassignments returns 400 when size is zero or exceeds 100")
    void getLogsInvalidSizeReturns400() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reassignments").param("size", "0")).andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/v1/admin/reassignments").param("size", "101")).andExpect(status().isBadRequest());

        verifyNoInteractions(reassignmentService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("POST /api/v1/admin/reassignments/simulate returns 403 when user is student")
    void simulateForbiddenForStudent() throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/admin/reassignments/simulate")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"assetId\":1,\"windowStart\":\"2026-11-10T09:00:00\",\"windowEnd\":\"2026-11-10T17:00:00\"}"))
                .andReturn();
        String body = result.getResponse().getContentAsString();
        assertThat(result.getResponse().getStatus())
                .as("students must be denied access to admin simulator endpoint; body=%s", body)
                .isEqualTo(403);

        verifyNoInteractions(maintenanceImpactSimulator);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reassignments/simulate returns 200 with dry-run result for admin")
    void simulateSuccessForAdmin() throws Exception {
        MaintenanceImpactResponse response = new MaintenanceImpactResponse(
                1L,
                "Scope 1",
                LocalDateTime.of(2026, 11, 10, 9, 0),
                LocalDateTime.of(2026, 11, 10, 17, 0),
                1,
                1,
                0,
                1,
                List.of());
        when(maintenanceImpactSimulator.simulate(any())).thenReturn(response);

        MvcResult result = mockMvc.perform(
                        post("/api/v1/admin/reassignments/simulate")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"assetId\":1,\"windowStart\":\"2026-11-10T09:00:00\",\"windowEnd\":\"2026-11-10T17:00:00\"}"))
                .andReturn();
        String body = result.getResponse().getContentAsString();

        assertThat(result.getResponse().getStatus())
                .as("admin simulator request must return 200; see AdminReassignmentController.simulate; body=%s", body)
                .isEqualTo(200);
        assertThat(JsonPath.<Integer>read(body, "$.assetId"))
                .as("response assetId must match simulated asset; body=%s", body)
                .isEqualTo(1);
        assertThat(JsonPath.<Integer>read(body, "$.reassignedCount"))
                .as("response reassignedCount must match simulator output; body=%s", body)
                .isEqualTo(1);
        assertThat(JsonPath.<Integer>read(body, "$.disruptionScore"))
                .as("response disruptionScore must match simulator output; body=%s", body)
                .isEqualTo(1);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reassignments/simulate returns 400 MALFORMED_REQUEST when Z offset is sent")
    void simulateWithZOffsetReturns400() throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/admin/reassignments/simulate")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"assetId\":1,\"windowStart\":\"2026-11-10T09:00:00Z\",\"windowEnd\":\"2026-11-10T17:00:00Z\"}"))
                .andReturn();
        String body = result.getResponse().getContentAsString();

        assertThat(result.getResponse().getStatus())
                .as("timezone offsets must be rejected with 400; see SimulateMaintenanceRequest; body=%s", body)
                .isEqualTo(400);
        assertThat(JsonPath.<String>read(body, "$.code"))
                .as("timezone offset rejection must use MALFORMED_REQUEST code; body=%s", body)
                .isEqualTo("MALFORMED_REQUEST");
        verifyNoInteractions(maintenanceImpactSimulator);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName(
            "POST /api/v1/admin/reassignments/simulate returns 400 VALIDATION_FAILED when required field is missing")
    void simulateWithMissingFieldReturns400() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/reassignments/simulate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assetId\":1,\"windowStart\":\"2026-11-10T09:00:00\"}"))
                .andReturn();
        String body = result.getResponse().getContentAsString();

        assertThat(result.getResponse().getStatus())
                .as(
                        "missing windowEnd must fail Bean Validation with 400; see SimulateMaintenanceRequest; body=%s",
                        body)
                .isEqualTo(400);
        assertThat(JsonPath.<String>read(body, "$.code"))
                .as("missing required field must return VALIDATION_FAILED code; body=%s", body)
                .isEqualTo("VALIDATION_FAILED");
        verifyNoInteractions(maintenanceImpactSimulator);
    }
}
