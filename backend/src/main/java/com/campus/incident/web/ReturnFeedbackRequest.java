package com.campus.incident.web;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Body of {@code POST /api/v1/incidents/return-feedback} (#409). There is no user id: the student always comes
 * from the token.
 *
 * @param ok {@code true} for "it worked", {@code false} for "something was wrong" (a complaint)
 * @param note optional, at most 500 characters; an empty or blank note is saved as no note
 */
public record ReturnFeedbackRequest(
        @NotNull Long reservationId,
        @NotNull Boolean ok,
        @Size(max = 500) String note) {}
