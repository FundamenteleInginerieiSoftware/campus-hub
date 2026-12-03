package com.campus.reservation.web;

/**
 * Aggregate counts and usage stats for a student's reservations, backing the overview and "My usage" cards.
 *
 * @param activeCount active booking sessions (CONFIRMED, CHECKED_OUT, OVERDUE), where multi-asset bundle bookings share
 *     one bundleId and count as 1 active slot towards the student limit (max 2)
 * @param completedCount completed bookings (RETURNED)
 * @param reassignedCount bookings where originalAssetId is not null (moved by engine)
 * @param bookingsThisMonth non-cancelled bookings starting in the current campus calendar month
 * @param usedMinutes total checked-out usage minutes across all sessions
 * @param noShowCount bookings marked NO_SHOW
 * @param topAssetId ID of the student's most-booked non-cancelled equipment unit, or {@code null} if none
 * @param topAssetName display name of {@code topAssetId}, or {@code null} if none
 * @param topAssetCount number of non-cancelled bookings for {@code topAssetId}
 */
public record ReservationSummaryResponse(
        long activeCount,
        long completedCount,
        long reassignedCount,
        long bookingsThisMonth,
        long usedMinutes,
        long noShowCount,
        Long topAssetId,
        String topAssetName,
        long topAssetCount) {}
