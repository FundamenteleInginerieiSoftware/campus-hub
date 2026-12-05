package com.campus.reassignment.web;

import com.campus.reassignment.domain.ReassignmentLog;
import com.campus.reassignment.domain.ReassignmentOutcome;
import com.campus.reassignment.domain.ReassignmentTrigger;
import java.time.LocalDateTime;

public record ReassignmentLogResponse(
        Long id,
        Long incidentId,
        ReassignmentTrigger trigger,
        Long reservationId,
        Long userId,
        Long fromAssetId,
        Long toAssetId,
        ReassignmentOutcome outcome,
        String strategy,
        LocalDateTime createdAt) {

    public static ReassignmentLogResponse from(ReassignmentLog log, Long userId) {
        return new ReassignmentLogResponse(
                log.getId(),
                log.getIncidentId(),
                log.getTrigger(),
                log.getReservationId(),
                userId,
                log.getFromAssetId(),
                log.getToAssetId(),
                log.getOutcome(),
                log.getStrategy(),
                log.getCreatedAt());
    }
}
