package com.campus.reassignment.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SubstituteStrategyTest {

    @Test
    @DisplayName("sameRoomFirst orders same-lab substitutes before other labs, breaking ties by lowest asset ID")
    void sameRoomFirstOrdersSameLabThenId() {
        AssetSummary otherLabLowId = new AssetSummary(2L, "Other Lab Low", "M1", 10L, 200L, AssetStatus.AVAILABLE);
        AssetSummary sameLabHighId = new AssetSummary(5L, "Same Lab High", "M1", 10L, 100L, AssetStatus.AVAILABLE);
        AssetSummary sameLabLowId = new AssetSummary(3L, "Same Lab Low", "M1", 10L, 100L, AssetStatus.AVAILABLE);

        List<AssetSummary> ordered = List.of(otherLabLowId, sameLabHighId, sameLabLowId).stream()
                .sorted(ReassignmentService.sameRoomFirst(100L))
                .toList();

        assertThat(ordered)
                .as(
                        "sameRoomFirst must place matching labRoomId units first ordered by ascending ID; see ReassignmentService.sameRoomFirst")
                .containsExactly(sameLabLowId, sameLabHighId, otherLabLowId);
    }

    @Test
    @DisplayName("SubstituteStrategy implementations expose name and findCandidates list")
    void contractExposesNameAndFindCandidates() {
        AssetSummary damaged = new AssetSummary(1L, "Asset 1", "M1", 10L, 100L, AssetStatus.UNDER_MAINTENANCE);
        AssetSummary candidate1 = new AssetSummary(2L, "Asset 2", "M1", 10L, 100L, AssetStatus.AVAILABLE);
        ReservationSummary booking = new ReservationSummary(
                10L,
                1L,
                1L,
                LocalDateTime.of(2026, 11, 2, 10, 0),
                LocalDateTime.of(2026, 11, 2, 12, 0),
                ReservationStatus.CONFIRMED);

        SubstituteStrategy strategy = new SubstituteStrategy() {
            @Override
            public String name() {
                return "TestStrategy";
            }

            @Override
            public boolean isCandidateFree(ReservationSummary reservation, AssetSummary candidate) {
                return true;
            }

            @Override
            public List<AssetSummary> findCandidates(ReservationSummary reservation, AssetSummary damagedAsset) {
                return List.of(candidate1);
            }
        };

        assertThat(strategy.name()).isEqualTo("TestStrategy");
        assertThat(strategy.findCandidates(booking, damaged)).containsExactly(candidate1);
        assertThat(strategy.supportsLazyPool())
                .as(
                        "default supportsLazyPool must return false so custom strategies fall back to findCandidates; see SubstituteStrategy.supportsLazyPool")
                .isFalse();
        assertThat(strategy.orderedPool(damaged))
                .as("default orderedPool must return an empty list; see SubstituteStrategy.orderedPool")
                .isEmpty();
    }
}
