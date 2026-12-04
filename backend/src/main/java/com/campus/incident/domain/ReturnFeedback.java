package com.campus.incident.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A student's one-tap answer to "Was it working?" after returning a booking (#409). A thumbs down ({@code ok =
 * false}) counts as a complaint in the equipment reliability report, even when no incident was reported.
 * Written once and never changed. The booking and the asset are plain ids (Calin's and Liviu's tables).
 */
@Entity
@Table(name = "return_feedback")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ReturnFeedback {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "reservation_id", nullable = false, unique = true)
    private Long reservationId;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "asset_id", nullable = false)
    private Long assetId;

    @Column(nullable = false)
    private boolean ok;

    @Column(length = 500)
    private String note;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    public ReturnFeedback(
            Long reservationId, Long userId, Long assetId, boolean ok, String note, LocalDateTime createdAt) {
        this.reservationId = reservationId;
        this.userId = userId;
        this.assetId = assetId;
        this.ok = ok;
        this.note = note;
        this.createdAt = createdAt;
    }
}
