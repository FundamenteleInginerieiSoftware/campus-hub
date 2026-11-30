package com.campus.incident.web;

import com.campus.incident.domain.IncidentReport.IncidentSeverity;
import com.campus.incident.domain.IncidentReport.IncidentStatus;
import java.time.LocalDateTime;

/**
 * What the API returns for an incident.
 *
 * <p>#269 point 5: {@code hasPhoto} replaces {@code photoKey}. The key is the internal storage name (an
 * S3 object name in prod); the client only needs to know whether a photo exists, and it always reads the
 * photo through {@code GET /api/v1/incidents/{id}/photo}, which runs the owner check.
 */
public record IncidentResponse(
        Long id,
        Long assetId,
        Long reservationId,
        Long reportedById,
        String description,
        IncidentSeverity severity,
        IncidentStatus status,
        boolean hasPhoto,
        LocalDateTime createdAt,
        LocalDateTime resolvedAt,
        Long resolvedById,
        String resolutionNotes) {}
