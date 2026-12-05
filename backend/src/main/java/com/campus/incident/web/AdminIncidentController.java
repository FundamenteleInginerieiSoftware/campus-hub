package com.campus.incident.web;

import com.campus.common.paging.PageResponse;
import com.campus.common.security.CurrentUser;
import com.campus.incident.domain.IncidentReport.IncidentStatus;
import com.campus.incident.service.IncidentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// 401 (and 403 under /admin) are added to every endpoint by OpenApiConfig (#184); only the
// incident-specific errors are listed here. The codes are the ones in api-contract §5 (#189).
@RestController
@RequestMapping("/api/v1/admin/incidents")
@Tag(name = "Admin Incidents", description = "Endpoints for managing and resolving incidents")
public class AdminIncidentController {

    private final IncidentService incidentService;
    private final CurrentUser currentUser;

    public AdminIncidentController(IncidentService incidentService, CurrentUser currentUser) {
        this.incidentService = incidentService;
        this.currentUser = currentUser;
    }

    // page and size are plain numbers (not a Spring Pageable), so Swagger shows them as normal fields
    // and the server picks the order: the client cannot sort by a column that does not exist.
    @GetMapping
    @Operation(
            summary = "List incidents, optionally filtered by status and reporter",
            description = "OPEN and IN_REPAIR: most urgent first (CRITICAL, HIGH, MEDIUM, LOW, then the oldest "
                    + "report first). Other statuses and no status: newest first.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Page of incidents"),
        @ApiResponse(
                responseCode = "400",
                description = "INVALID_PARAMETER: unknown status, reporterId < 1, page < 0, size outside 1-100, "
                        + "page * size too big")
    })
    public PageResponse<IncidentResponse> getAllIncidents(
            @RequestParam(value = "status", required = false) IncidentStatus status,
            @Parameter(description = "Only the reports of this user (Users page link)")
                    @RequestParam(value = "reporterId", required = false)
                    Long reporterId,
            @Parameter(description = "Page index, from 0") @RequestParam(value = "page", defaultValue = "0") int page,
            @Parameter(description = "Page size, 1 to 100") @RequestParam(value = "size", defaultValue = "20")
                    int size) {
        return incidentService.getAllIncidents(status, reporterId, page, size);
    }

    // No body: starting a repair only changes the status.
    @PostMapping("/{id}/start-repair")
    @Operation(summary = "Start the repair of an OPEN incident (OPEN to IN_REPAIR); the asset stays UNDER_MAINTENANCE")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Now IN_REPAIR (already IN_REPAIR: returned unchanged)"),
        @ApiResponse(responseCode = "400", description = "INVALID_PARAMETER: the id is not a number"),
        @ApiResponse(responseCode = "404", description = "INCIDENT_NOT_FOUND"),
        @ApiResponse(responseCode = "409", description = "INVALID_INCIDENT_STATUS_TRANSITION: RESOLVED or REJECTED")
    })
    public IncidentResponse startRepair(@PathVariable("id") Long id) {
        return incidentService.startRepair(id, currentUser.id());
    }

    // The body is optional: resolutionNotes may be left out, so an empty request is valid too.
    @PostMapping("/{id}/resolve")
    @Operation(
            summary = "Resolve an incident report (OPEN or IN_REPAIR); the asset is available again once no "
                    + "other incident on it is still open")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Now RESOLVED (already RESOLVED: returned unchanged)"),
        @ApiResponse(
                responseCode = "400",
                description = "VALIDATION_FAILED (resolutionNotes over 2000 chars), MALFORMED_REQUEST or "
                        + "INVALID_PARAMETER (id not a number)"),
        @ApiResponse(responseCode = "404", description = "INCIDENT_NOT_FOUND"),
        @ApiResponse(responseCode = "409", description = "INVALID_INCIDENT_STATUS_TRANSITION: from REJECTED")
    })
    public IncidentResponse resolveIncident(
            @PathVariable("id") Long id, @Valid @RequestBody(required = false) ResolveIncidentRequest request) {
        String notes = request != null ? request.resolutionNotes() : null;
        return incidentService.resolveIncident(id, notes, currentUser.id());
    }

    // Same optional body as resolve: resolutionNotes says why the report was rejected.
    @PostMapping("/{id}/reject")
    @Operation(
            summary = "Reject an incident report (OPEN or IN_REPAIR), e.g. the item works; the asset is available "
                    + "again once no other incident on it is still open")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Now REJECTED (already REJECTED: returned unchanged)"),
        @ApiResponse(
                responseCode = "400",
                description = "VALIDATION_FAILED (resolutionNotes over 2000 chars), MALFORMED_REQUEST or "
                        + "INVALID_PARAMETER (id not a number)"),
        @ApiResponse(responseCode = "404", description = "INCIDENT_NOT_FOUND"),
        @ApiResponse(responseCode = "409", description = "INVALID_INCIDENT_STATUS_TRANSITION: from RESOLVED")
    })
    public IncidentResponse rejectIncident(
            @PathVariable("id") Long id, @Valid @RequestBody(required = false) ResolveIncidentRequest request) {
        String notes = request != null ? request.resolutionNotes() : null;
        return incidentService.rejectIncident(id, notes, currentUser.id());
    }
}
