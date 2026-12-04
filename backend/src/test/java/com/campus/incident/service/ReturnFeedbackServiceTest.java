package com.campus.incident.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.campus.common.error.AppException;
import com.campus.incident.domain.ReturnFeedback;
import com.campus.incident.repository.ReturnFeedbackRepository;
import com.campus.incident.web.ReturnFeedbackRequest;
import com.campus.incident.web.ReturnFeedbackResponse;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;

@ExtendWith(MockitoExtension.class)
class ReturnFeedbackServiceTest {

    // 12:00:30.5 UTC = 14:00:30.5 campus time; the answer is stored in whole seconds.
    private static final Clock CLOCK =
            Clock.fixed(Instant.parse("2026-11-10T12:00:30.500Z"), ZoneId.of("Europe/Bucharest"));
    private static final LocalDateTime NOW = LocalDateTime.now(CLOCK);
    private static final long STUDENT = 5L;
    private static final long BOOKING = 40L;
    private static final long ASSET = 7L;

    @Mock
    private ReturnFeedbackRepository returnFeedbackRepository;

    @Mock
    private ReservationApi reservationApi;

    private ReturnFeedbackService service;

    @BeforeEach
    void setUp() {
        service = new ReturnFeedbackService(returnFeedbackRepository, reservationApi, CLOCK);
    }

    @Test
    void savesAThumbsDownWithTheBookingsAssetAndATrimmedNote() {
        givenBooking(STUDENT, ReservationStatus.RETURNED);
        when(returnFeedbackRepository.saveAndFlush(any())).thenAnswer(call -> call.getArgument(0));

        ReturnFeedbackResponse response =
                service.give(STUDENT, new ReturnFeedbackRequest(BOOKING, false, "  loose probe  "));

        ArgumentCaptor<ReturnFeedback> saved = ArgumentCaptor.forClass(ReturnFeedback.class);
        verify(returnFeedbackRepository).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getAssetId())
                .as("the asset comes from Calin's booking, not from the body; see ReturnFeedbackService.give")
                .isEqualTo(ASSET);
        assertThat(saved.getValue().getUserId())
                .as("the student from the token")
                .isEqualTo(STUDENT);
        assertThat(saved.getValue().isOk()).as("thumbs down = complaint").isFalse();
        assertThat(response.note()).as("the note is trimmed").isEqualTo("loose probe");
        assertThat(response.createdAt())
                .as("stored in whole seconds, from the Clock")
                .isEqualTo(NOW.withNano(0));
    }

    @Test
    void blankNoteIsSavedAsNoNote() {
        givenBooking(STUDENT, ReservationStatus.RETURNED);
        when(returnFeedbackRepository.saveAndFlush(any())).thenAnswer(call -> call.getArgument(0));

        ReturnFeedbackResponse response = service.give(STUDENT, new ReturnFeedbackRequest(BOOKING, true, "   "));

        assertThat(response.note())
                .as("a blank note becomes null; see ReturnFeedbackService.give")
                .isNull();
    }

    @Test
    void someoneElsesBookingIs404LikeAMissingOne() {
        givenBooking(99L, ReservationStatus.RETURNED);

        assertCode(
                () -> service.give(STUDENT, new ReturnFeedbackRequest(BOOKING, true, null)),
                "RESERVATION_NOT_FOUND",
                "another student's booking must look like a missing one (404, not 403)");
        verify(returnFeedbackRepository, never()).saveAndFlush(any());
    }

    @Test
    void missingBookingIs404() {
        when(reservationApi.findById(BOOKING)).thenReturn(Optional.empty());

        assertCode(
                () -> service.give(STUDENT, new ReturnFeedbackRequest(BOOKING, true, null)),
                "RESERVATION_NOT_FOUND",
                "an unknown booking id is 404");
    }

    @Test
    void bookingThatIsNotReturnedIs409() {
        givenBooking(STUDENT, ReservationStatus.CHECKED_OUT);

        assertCode(
                () -> service.give(STUDENT, new ReturnFeedbackRequest(BOOKING, true, null)),
                "FEEDBACK_NOT_ALLOWED",
                "only a RETURNED booking can be rated");
        verify(returnFeedbackRepository, never()).saveAndFlush(any());
    }

    @Test
    void secondAnswerIs409() {
        givenBooking(STUDENT, ReservationStatus.RETURNED);
        when(returnFeedbackRepository.existsByReservationId(BOOKING)).thenReturn(true);

        assertCode(
                () -> service.give(STUDENT, new ReturnFeedbackRequest(BOOKING, true, null)),
                "FEEDBACK_ALREADY_GIVEN",
                "one answer per booking");
        verify(returnFeedbackRepository, never()).saveAndFlush(any());
    }

    @Test
    void doubleClickRaceIs409NotA500() {
        givenBooking(STUDENT, ReservationStatus.RETURNED);
        when(returnFeedbackRepository.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("unique"));

        assertCode(
                () -> service.give(STUDENT, new ReturnFeedbackRequest(BOOKING, false, null)),
                "FEEDBACK_ALREADY_GIVEN",
                "the UNIQUE on reservation_id turns the losing click into the same 409");
    }

    private void givenBooking(long ownerId, ReservationStatus status) {
        when(reservationApi.findById(BOOKING))
                .thenReturn(Optional.of(
                        new ReservationSummary(BOOKING, ownerId, ASSET, NOW.minusHours(3), NOW.minusHours(1), status)));
    }

    private static void assertCode(Runnable call, String code, String rule) {
        assertThatThrownBy(call::run)
                .as(rule + "; see ReturnFeedbackService.give")
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getCode())
                .isEqualTo(code);
    }
}
