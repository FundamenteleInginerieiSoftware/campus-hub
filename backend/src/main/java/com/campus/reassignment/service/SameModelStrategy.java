package com.campus.reassignment.service;

import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationSummary;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * Reassignment strategy that selects an identical model substitute, prioritizing equipment located
 * in the same lab room, strictly excluding non-operational (RETIRED or UNDER_MAINTENANCE) assets.
 */
@Component
@Order(1)
@RequiredArgsConstructor
class SameModelStrategy implements SubstituteStrategy {

    private final CatalogApi catalogApi;
    private final ReservationApi reservationApi;

    @Override
    public String name() {
        return "SameModelStrategy";
    }

    @Override
    public boolean supportsLazyPool() {
        return true;
    }

    @Override
    public List<AssetSummary> orderedPool(AssetSummary damaged) {
        return catalogApi.findAvailableByModel(damaged.model(), damaged.id()).stream()
                .filter(candidate -> candidate.status() == AssetStatus.AVAILABLE)
                .sorted(ReassignmentService.sameRoomFirst(damaged.labRoomId()))
                .toList();
    }

    @Override
    public boolean isCandidateFree(ReservationSummary reservation, AssetSummary candidate) {
        return reservationApi.isAssetFree(candidate.id(), reservation.start(), reservation.end(), reservation.id());
    }

    @Override
    public List<AssetSummary> findCandidates(ReservationSummary reservation, AssetSummary damaged) {
        return orderedPool(damaged).stream()
                .filter(candidate -> isCandidateFree(reservation, candidate))
                .toList();
    }
}
