package com.campus.incident.service;

import com.campus.common.error.ConflictException;
import com.campus.common.error.NotFoundException;
import com.campus.incident.domain.ReturnFeedback;
import com.campus.incident.repository.ReturnFeedbackRepository;
import com.campus.incident.web.ReturnFeedbackRequest;
import com.campus.incident.web.ReturnFeedbackResponse;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "Was it working?" after a return (#409): a student answers once per returned booking, and every thumbs down
 * becomes a complaint in the equipment reliability report ({@link ReliabilityService}). So the report also sees
 * the "it was a bit broken" cases nobody reported as an incident.
 */
@Service
@RequiredArgsConstructor
public class ReturnFeedbackService {

    private final ReturnFeedbackRepository returnFeedbackRepository;
    private final ReservationApi reservationApi;
    private final Clock clock;

    @Transactional
    public ReturnFeedbackResponse give(Long userId, ReturnFeedbackRequest request) {
        // Calin's read (#475). It does not check the owner, so we do: someone else's booking gets the same 404
        // as a booking that does not exist, so a student can't find out which booking ids exist.
        ReservationSummary booking = reservationApi
                .findById(request.reservationId())
                .filter(r -> r.userId().equals(userId))
                .orElseThrow(() -> new NotFoundException("RESERVATION_NOT_FOUND", "Reservation not found"));
        if (booking.status() != ReservationStatus.RETURNED) {
            throw new ConflictException(
                    "FEEDBACK_NOT_ALLOWED", "You can say whether it worked only after the booking is returned");
        }
        if (returnFeedbackRepository.existsByReservationId(booking.id())) {
            throw alreadyGiven();
        }
        String note = request.note() == null || request.note().isBlank()
                ? null
                : request.note().strip();
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        try {
            ReturnFeedback saved = returnFeedbackRepository.saveAndFlush(
                    new ReturnFeedback(booking.id(), userId, booking.assetId(), request.ok(), note, now));
            return ReturnFeedbackResponse.from(saved);
        } catch (DataIntegrityViolationException e) {
            // Two clicks at the same moment both pass the check above; the UNIQUE on reservation_id lets only
            // one row in, and the second answer gets the same 409 instead of a 500.
            throw alreadyGiven();
        }
    }

    /** Ids of the current student's bookings that already have an answer, so the prompt hides for them. */
    @Transactional(readOnly = true)
    public List<Long> answeredReservationIds(Long userId) {
        return returnFeedbackRepository.findReservationIdsByUserId(userId);
    }

    private static ConflictException alreadyGiven() {
        return new ConflictException("FEEDBACK_ALREADY_GIVEN", "You already answered for this booking");
    }
}
