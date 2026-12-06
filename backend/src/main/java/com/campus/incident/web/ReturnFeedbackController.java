package com.campus.incident.web;

import com.campus.common.security.CurrentUser;
import com.campus.incident.service.ReturnFeedbackService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

// Its own controller next to IncidentController, so the incident endpoints and their tests stay as they are.
// 401 is added to every endpoint by OpenApiConfig (#184).
@RestController
@RequestMapping("/api/v1/incidents/return-feedback")
@Tag(name = "Incidents", description = "Endpoints for reporting equipment incidents")
public class ReturnFeedbackController {

    private final ReturnFeedbackService returnFeedbackService;
    private final CurrentUser currentUser;

    public ReturnFeedbackController(ReturnFeedbackService returnFeedbackService, CurrentUser currentUser) {
        this.returnFeedbackService = returnFeedbackService;
        this.currentUser = currentUser;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "\"Was it working?\" for one of my returned bookings; a thumbs down counts as a complaint")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Answer saved"),
        @ApiResponse(
                responseCode = "400",
                description = "VALIDATION_FAILED (reservationId and ok required, note at most 500 characters) "
                        + "or MALFORMED_REQUEST (body is not valid JSON)"),
        @ApiResponse(
                responseCode = "404",
                description = "RESERVATION_NOT_FOUND: no such booking, or it belongs to someone else"),
        @ApiResponse(
                responseCode = "409",
                description = "FEEDBACK_NOT_ALLOWED (the booking is not RETURNED) or FEEDBACK_ALREADY_GIVEN")
    })
    public ReturnFeedbackResponse give(@Valid @RequestBody ReturnFeedbackRequest request) {
        return returnFeedbackService.give(currentUser.id(), request);
    }

    @GetMapping("/me")
    @Operation(summary = "Ids of my bookings that already have an answer")
    @ApiResponse(responseCode = "200", description = "List of reservation ids, possibly empty")
    public List<Long> answered() {
        return returnFeedbackService.answeredReservationIds(currentUser.id());
    }
}
