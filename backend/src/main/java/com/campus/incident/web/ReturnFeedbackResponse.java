package com.campus.incident.web;

import com.campus.incident.domain.ReturnFeedback;
import java.time.LocalDateTime;

public record ReturnFeedbackResponse(
        Long id, Long reservationId, Long assetId, boolean ok, String note, LocalDateTime createdAt) {

    public static ReturnFeedbackResponse from(ReturnFeedback f) {
        return new ReturnFeedbackResponse(
                f.getId(), f.getReservationId(), f.getAssetId(), f.isOk(), f.getNote(), f.getCreatedAt());
    }
}
