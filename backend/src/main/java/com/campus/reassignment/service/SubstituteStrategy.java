package com.campus.reassignment.service;

import com.campus.catalog.api.AssetSummary;
import com.campus.reservation.api.ReservationSummary;
import java.util.List;

/**
 * Strategy interface for selecting an alternative substitute asset to reassign bookings of a damaged asset.
 */
public interface SubstituteStrategy {

    String name();

    /**
     * Returns operational candidate substitutes ordered by strategy preference (e.g. same lab room first,
     * then lowest ID) without evaluating per-slot availability yet so callers can cache the pool and
     * short-circuit on the first free substitute.
     */
    default List<AssetSummary> orderedPool(AssetSummary damaged) {
        return List.of();
    }

    /**
     * Checks whether a single candidate from {@link #orderedPool} is free for {@code reservation}.
     */
    default boolean isCandidateFree(ReservationSummary reservation, AssetSummary candidate) {
        return true;
    }

    /**
     * Returns all free candidate substitutes ordered by strategy preference (e.g. same lab room first,
     * then lowest ID) so the reassignment processor can try the next candidate of the same strategy
     * if the first one becomes busy concurrently.
     */
    List<AssetSummary> findCandidates(ReservationSummary reservation, AssetSummary damaged);
}
