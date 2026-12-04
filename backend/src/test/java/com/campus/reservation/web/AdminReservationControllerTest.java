package com.campus.reservation.web;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.GlobalExceptionHandler;
import com.campus.common.error.InvalidStateTransitionException;
import com.campus.common.error.NotFoundException;
import com.campus.common.paging.PageResponse;
import com.campus.config.SecurityConfig;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.service.ReservationDeskService;
import com.campus.reservation.service.ReservationQueryService;
import com.campus.reservation.service.ReservationService;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AdminReservationController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class AdminReservationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ReservationService reservationService;

    @MockitoBean
    private ReservationQueryService reservationQueryService;

    @MockitoBean
    private ReservationDeskService reservationDeskService;

    private final ReservationResponse checkedOutResponse = new ReservationResponse(
            1L,
            42L,
            10L,
            null,
            LocalDateTime.of(2026, 11, 2, 10, 0),
            LocalDateTime.of(2026, 11, 2, 12, 0),
            ReservationStatus.CHECKED_OUT,
            LocalDateTime.of(2026, 10, 30, 10, 0),
            LocalDateTime.of(2026, 11, 2, 10, 5),
            null,
            null,
            null);

    private final ReservationResponse returnedResponse = new ReservationResponse(
            1L,
            42L,
            10L,
            null,
            LocalDateTime.of(2026, 11, 2, 10, 0),
            LocalDateTime.of(2026, 11, 2, 12, 0),
            ReservationStatus.RETURNED,
            LocalDateTime.of(2026, 10, 30, 10, 0),
            LocalDateTime.of(2026, 11, 2, 10, 5),
            LocalDateTime.of(2026, 11, 2, 11, 55),
            null,
            null);

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("Non-admin user gets 403 FORBIDDEN on search endpoint")
    void studentGets403OnSearch() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reservations"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verifyNoInteractions(reservationService, reservationQueryService, reservationDeskService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("Non-admin user gets 403 FORBIDDEN on check-out endpoint")
    void studentGets403OnCheckOut() throws Exception {
        mockMvc.perform(post("/api/v1/admin/reservations/1/check-out"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verifyNoInteractions(reservationService, reservationQueryService, reservationDeskService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("Non-admin user gets 403 FORBIDDEN on return endpoint")
    void studentGets403OnReturn() throws Exception {
        mockMvc.perform(post("/api/v1/admin/reservations/1/return"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        verifyNoInteractions(reservationService, reservationQueryService, reservationDeskService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reservations returns 200 with PageResponse for ADMIN")
    void searchReturns200() throws Exception {
        PageResponse<ReservationResponse> page = new PageResponse<>(List.of(checkedOutResponse), 0, 20, 1L, 1);
        when(reservationQueryService.getAdminReservations(any(), any(), any(), any(), anyInt(), anyInt(), any()))
                .thenReturn(page);

        mockMvc.perform(get("/api/v1/admin/reservations")
                        .param("status", "CHECKED_OUT")
                        .param("page", "0")
                        .param("size", "20")
                        .param("sortDir", "asc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(1L))
                .andExpect(jsonPath("$.content[0].status").value("CHECKED_OUT"))
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reservations returns 400 when page is negative")
    void searchInvalidPageReturns400() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reservations").param("page", "-1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reservations returns 400 when size exceeds max 100")
    void searchInvalidSizeReturns400() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reservations").param("size", "101"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("GET /api/v1/admin/reservations returns 400 when date parameter contains timezone offset")
    void searchRejectsTimezoneOffsetDate() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reservations").param("date", "2026-11-10Z"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));

        mockMvc.perform(get("/api/v1/admin/reservations").param("date", "2026-11-10+02:00"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reservations/{id}/check-out returns 200 when successful")
    void checkOutReturns200() throws Exception {
        when(reservationDeskService.checkOutReservation(1L)).thenReturn(checkedOutResponse);

        mockMvc.perform(post("/api/v1/admin/reservations/1/check-out"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1L))
                .andExpect(jsonPath("$.status").value("CHECKED_OUT"))
                .andExpect(jsonPath("$.checkedOutAt").isNotEmpty());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reservations/{id}/check-out returns 409 when window is closed")
    void checkOutReturns409WhenWindowClosed() throws Exception {
        when(reservationDeskService.checkOutReservation(1L))
                .thenThrow(
                        new BusinessRuleException(
                                "CHECKOUT_WINDOW_CLOSED",
                                "Check-out is only allowed between 15 minutes before slot start and 30 minutes after slot start"));

        mockMvc.perform(post("/api/v1/admin/reservations/1/check-out"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHECKOUT_WINDOW_CLOSED"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reservations/{id}/check-out returns 404 when reservation not found")
    void checkOutReturns404WhenNotFound() throws Exception {
        when(reservationDeskService.checkOutReservation(999L))
                .thenThrow(new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: 999"));

        mockMvc.perform(post("/api/v1/admin/reservations/999/check-out"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESERVATION_NOT_FOUND"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reservations/{id}/return returns 200 when successful")
    void returnItemReturns200() throws Exception {
        when(reservationDeskService.returnReservation(1L)).thenReturn(returnedResponse);

        mockMvc.perform(post("/api/v1/admin/reservations/1/return"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1L))
                .andExpect(jsonPath("$.status").value("RETURNED"))
                .andExpect(jsonPath("$.returnedAt").isNotEmpty());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reservations/{id}/return returns 404 when reservation not found")
    void returnItemReturns404WhenNotFound() throws Exception {
        when(reservationDeskService.returnReservation(999L))
                .thenThrow(new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found: 999"));

        mockMvc.perform(post("/api/v1/admin/reservations/999/return"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESERVATION_NOT_FOUND"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reservations/{id}/return returns 409 when invalid transition")
    void returnItemReturns409WhenInvalidTransition() throws Exception {
        when(reservationDeskService.returnReservation(1L))
                .thenThrow(new InvalidStateTransitionException(
                        "INVALID_RESERVATION_STATUS_TRANSITION",
                        "Cannot return reservation in status CANCELLED; expected CHECKED_OUT or OVERDUE"));

        mockMvc.perform(post("/api/v1/admin/reservations/1/return"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_RESERVATION_STATUS_TRANSITION"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming returns 200 with batch cancel summary")
    void cancelUpcomingForUserReturns200WithCount() throws Exception {
        when(reservationService.cancelUpcomingReservationsForUser(42L, "Disciplinary suspension"))
                .thenReturn(3);

        mockMvc.perform(post("/api/v1/admin/reservations/users/42/cancel-upcoming")
                        .param("reason", "Disciplinary suspension"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(3))
                .andExpect(jsonPath("$.message").value("Successfully cancelled 3 upcoming reservation(s)"));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming returns 403 for student")
    void cancelUpcomingForUserForbiddenForStudent() throws Exception {
        mockMvc.perform(post("/api/v1/admin/reservations/users/42/cancel-upcoming"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(reservationService, reservationQueryService, reservationDeskService);
    }

    @Test
    @DisplayName("POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming returns 401 when unauthenticated")
    void cancelUpcomingForUserUnauthorizedWithoutAuth() throws Exception {
        mockMvc.perform(post("/api/v1/admin/reservations/users/42/cancel-upcoming"))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(reservationService, reservationQueryService, reservationDeskService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName(
            "POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming returns 400 VALIDATION_FAILED when reason exceeds 255 chars")
    void cancelUpcomingForUserReturns400WhenReasonTooLong() throws Exception {
        String overlongReason = "a".repeat(256);

        mockMvc.perform(post("/api/v1/admin/reservations/users/42/cancel-upcoming")
                        .param("reason", overlongReason))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        verifyNoInteractions(reservationService, reservationQueryService, reservationDeskService);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName(
            "POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming returns 404 USER_NOT_FOUND when user does not exist")
    void cancelUpcomingForUserReturns404WhenUserNotFound() throws Exception {
        when(reservationService.cancelUpcomingReservationsForUser(eq(999L), any()))
                .thenThrow(new NotFoundException("USER_NOT_FOUND", "User not found: 999"));

        mockMvc.perform(post("/api/v1/admin/reservations/users/999/cancel-upcoming"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("USER_NOT_FOUND"));
    }
}
