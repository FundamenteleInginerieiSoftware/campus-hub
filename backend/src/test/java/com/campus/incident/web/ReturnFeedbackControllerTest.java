package com.campus.incident.web;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.common.error.ConflictException;
import com.campus.common.error.GlobalExceptionHandler;
import com.campus.common.error.NotFoundException;
import com.campus.common.security.CurrentUser;
import com.campus.config.SecurityConfig;
import com.campus.incident.service.ReturnFeedbackService;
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

@WebMvcTest(ReturnFeedbackController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class ReturnFeedbackControllerTest {

    private static final String URL = "/api/v1/incidents/return-feedback";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ReturnFeedbackService returnFeedbackService;

    // CurrentUser reads a real JWT, which @WithMockUser does not have, so the test decides who is logged in.
    @MockitoBean
    private CurrentUser currentUser;

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("POST return-feedback returns 201 with the answer, for the logged-in student")
    void giveReturns201() throws Exception {
        when(currentUser.id()).thenReturn(5L);
        when(returnFeedbackService.give(eq(5L), eq(new ReturnFeedbackRequest(40L, false, "loose probe"))))
                .thenReturn(new ReturnFeedbackResponse(
                        1L, 40L, 7L, false, "loose probe", LocalDateTime.of(2026, 11, 10, 14, 0)));

        mockMvc.perform(post(URL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reservationId\": 40, \"ok\": false, \"note\": \"loose probe\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.reservationId").value(40))
                .andExpect(jsonPath("$.assetId").value(7))
                .andExpect(jsonPath("$.ok").value(false));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("POST return-feedback returns 400 VALIDATION_FAILED without reservationId and ok")
    void missingFieldsAre400() throws Exception {
        mockMvc.perform(post(URL).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        verifyNoInteractions(returnFeedbackService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("POST return-feedback returns 400 VALIDATION_FAILED for a note over 500 characters")
    void longNoteIs400() throws Exception {
        String note = "x".repeat(501);
        mockMvc.perform(post(URL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reservationId\": 40, \"ok\": true, \"note\": \"" + note + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("POST return-feedback returns 404 RESERVATION_NOT_FOUND for someone else's booking")
    void othersBookingIs404() throws Exception {
        when(currentUser.id()).thenReturn(5L);
        when(returnFeedbackService.give(eq(5L), any()))
                .thenThrow(new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found"));

        mockMvc.perform(post(URL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reservationId\": 41, \"ok\": true}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESERVATION_NOT_FOUND"));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("POST return-feedback returns 409 FEEDBACK_ALREADY_GIVEN for a second answer")
    void secondAnswerIs409() throws Exception {
        when(currentUser.id()).thenReturn(5L);
        when(returnFeedbackService.give(eq(5L), any()))
                .thenThrow(new ConflictException("FEEDBACK_ALREADY_GIVEN", "You already answered for this booking"));

        mockMvc.perform(post(URL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reservationId\": 40, \"ok\": true}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("FEEDBACK_ALREADY_GIVEN"));
    }

    @Test
    @DisplayName("POST return-feedback without a token returns 401")
    void anonymousIs401() throws Exception {
        mockMvc.perform(post(URL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reservationId\": 40, \"ok\": true}"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(returnFeedbackService);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    @DisplayName("GET return-feedback/me returns the ids of the bookings I already answered")
    void answeredIds() throws Exception {
        when(currentUser.id()).thenReturn(5L);
        when(returnFeedbackService.answeredReservationIds(5L)).thenReturn(List.of(40L, 42L));

        mockMvc.perform(get(URL + "/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value(40))
                .andExpect(jsonPath("$[1]").value(42));
    }
}
