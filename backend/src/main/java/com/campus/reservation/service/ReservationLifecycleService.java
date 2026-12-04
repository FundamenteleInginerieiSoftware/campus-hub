package com.campus.reservation.service;

import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.notification.api.NotificationService;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.SubstituteNoLongerFreeException;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.reservation.web.LifecycleSweepSummary;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Runs autonomous background jobs (`@Scheduled`) and on-demand admin sweeps for:
 * <ul>
 *   <li><b>Auto-No-Show Release:</b> releases unclaimed bookings 30 minutes after start time;</li>
 *   <li><b>Overdue Detection & Preventive Cascade Reassignment:</b> marks unreturned bookings as
 *       {@code OVERDUE} and proactively moves the next student's imminent reservation (starting within
 *       60 minutes) to a free substitute asset before they arrive at the lab.</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReservationLifecycleService {

    private static final int PREVENTIVE_CASCADE_HORIZON_MINUTES = 60;
    static final int PICKUP_REMINDER_HORIZON_MINUTES = 30;
    static final int RETURN_REMINDER_HORIZON_MINUTES = 15;
    private static final DateTimeFormatter REMINDER_TIME_FORMATTER = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter SLOT_DAY_FORMATTER =
            DateTimeFormatter.ofPattern("EEE, d MMM", Locale.ENGLISH);

    private final ReservationRepository reservationRepository;
    private final ReservationService reservationService;
    private final ReservationQueryService reservationQueryService;
    private final ReservationLifecycleTransitionService transitionService;
    private final HoldService holdService;
    private final WaitlistService waitlistService;
    private final CatalogApi catalogApi;
    private final NotificationService notificationService;
    private final Clock clock;

    /**
     * Autonomous lifecycle job running every 5 minutes (also callable on demand by admins) to release
     * no-shows and trigger preventive cascade reassignment for overdue equipment.
     *
     * <p>Bug fixed: previously annotated with a single {@code @Transactional} on the whole sweep, which meant an
     * optimistic-lock conflict on one concurrently edited reservation rolled back the entire batch after emails
     * had already been sent. Fix: each reservation state change now runs in its own transaction via
     * {@link ReservationService}, and notification emails are only sent after that reservation's commit succeeds.
     */
    @Scheduled(
            fixedDelayString = "${app.reservation.lifecycle-sweep-ms:300000}",
            initialDelayString = "${app.reservation.lifecycle-initial-delay-ms:60000}")
    public LifecycleSweepSummary runLifecycleSweep() {
        LocalDateTime now = now();
        try {
            waitlistService.expireStaleEntries();
        } catch (RuntimeException e) {
            log.warn("Waitlist stale entry expiration failed during lifecycle sweep: {}", e.getMessage());
        }
        promoteWaitingAssets();
        int noShowCount = processNoShows(now);
        List<Long> cascadedIds = new ArrayList<>();
        int overdueCount = processOverdueAndCascade(now, cascadedIds);
        // Expired holds are swept by the dedicated 1-minute sweepExpiredHolds() job below.

        return new LifecycleSweepSummary(now, noShowCount, overdueCount, cascadedIds.size(), cascadedIds);
    }

    // Promotes waiters on assets repaired back to AVAILABLE (markAvailable publishes no cross-module event)
    // and recovers any promotion missed by a transient listener error (#350).
    private void promoteWaitingAssets() {
        List<Long> waitingAssetIds;
        try {
            waitingAssetIds = waitlistService.findAssetIdsWithWaitingEntries();
        } catch (RuntimeException e) {
            log.warn("Failed to query waiting waitlist assets during lifecycle sweep: {}", e.getMessage());
            return;
        }
        for (Long assetId : waitingAssetIds) {
            try {
                waitlistService.processPromotionsForAsset(assetId);
            } catch (RuntimeException e) {
                log.warn("Waitlist sweep promotion failed for asset #{}: {}", assetId, e.getMessage());
            }
        }
    }

    /**
     * Autonomous background job running every minute to release expired reservation holds.
     */
    @Scheduled(
            fixedDelayString = "${app.reservation.hold-sweep-ms:60000}",
            initialDelayString = "${app.reservation.hold-initial-delay-ms:30000}")
    public int sweepExpiredHolds() {
        LocalDateTime now = now();
        return holdService.sweepExpiredHolds(now);
    }

    /**
     * Autonomous background job running every minute to send one-time pickup (~30 min before start)
     * and return (~15 min before end) reminders (#406).
     * Each reservation's reminded timestamp is recorded in its own transaction before sending the
     * notification, so retries or concurrent state transitions never send duplicate emails.
     */
    @Scheduled(
            fixedDelayString = "${app.reservation.reminder-sweep-ms:60000}",
            initialDelayString = "${app.reservation.reminder-initial-delay-ms:45000}")
    public int sendUpcomingReminders() {
        LocalDateTime now = now();
        List<Reservation> duePickup = reservationRepository.findConfirmedDueForPickupReminder(
                now, now.plusMinutes(PICKUP_REMINDER_HORIZON_MINUTES));
        List<Reservation> dueReturn = reservationRepository.findCheckedOutDueForReturnReminder(
                now, now.plusMinutes(RETURN_REMINDER_HORIZON_MINUTES));

        if (duePickup.isEmpty() && dueReturn.isEmpty()) {
            return 0;
        }

        Set<Long> assetIds = new HashSet<>();
        duePickup.forEach(r -> assetIds.add(r.getAssetId()));
        dueReturn.forEach(r -> assetIds.add(r.getAssetId()));
        Map<Long, AssetSummary> assetsById = new HashMap<>(loadAssetSummariesSafely(assetIds));

        int sentCount = 0;
        for (Reservation r : duePickup) {
            try {
                Optional<ReservationLifecycleTransitionService.ReminderTarget> targetOpt =
                        transitionService.markPickupReminded(r.getId(), PICKUP_REMINDER_HORIZON_MINUTES);
                if (targetOpt.isPresent()) {
                    ReservationLifecycleTransitionService.ReminderTarget target = targetOpt.get();
                    sentCount++;
                    String assetName = resolveAssetName(assetsById, target.assetId());
                    notifySafely(
                            target.userId(),
                            "Upcoming Equipment Pickup",
                            "Reminder: pick up " + assetName + " at "
                                    + target.startTime().format(REMINDER_TIME_FORMATTER)
                                    + " (reservation #" + r.getId()
                                    + "). Open Pickup pass in the app to show your desk code.");
                }
            } catch (RuntimeException e) {
                log.warn(
                        "Skipping pickup reminder for reservation #{} due to concurrent update: {}",
                        r.getId(),
                        e.getMessage());
            }
        }

        for (Reservation r : dueReturn) {
            try {
                Optional<ReservationLifecycleTransitionService.ReminderTarget> targetOpt =
                        transitionService.markReturnReminded(r.getId(), RETURN_REMINDER_HORIZON_MINUTES);
                if (targetOpt.isPresent()) {
                    ReservationLifecycleTransitionService.ReminderTarget target = targetOpt.get();
                    sentCount++;
                    String assetName = resolveAssetName(assetsById, target.assetId());
                    notifySafely(
                            target.userId(),
                            "Equipment Return Due Soon",
                            "Reminder: please return " + assetName + " by "
                                    + target.endTime().format(REMINDER_TIME_FORMATTER)
                                    + " (reservation #" + r.getId() + ").");
                }
            } catch (RuntimeException e) {
                log.warn(
                        "Skipping return reminder for reservation #{} due to concurrent update: {}",
                        r.getId(),
                        e.getMessage());
            }
        }

        return sentCount;
    }

    private Map<Long, AssetSummary> loadAssetSummariesSafely(Set<Long> assetIds) {
        try {
            Map<Long, AssetSummary> result = catalogApi.findAssetsByIds(assetIds);
            // Copy into a mutable map so resolveAssetName can cache fallback lookups across reminders.
            return result != null ? new HashMap<>(result) : new HashMap<>();
        } catch (RuntimeException e) {
            log.warn("Failed to batch-load asset summaries for reminders: {}", e.getMessage());
            return new HashMap<>();
        }
    }

    private String resolveAssetName(Map<Long, AssetSummary> assetsById, Long assetId) {
        AssetSummary asset = assetsById.get(assetId);
        if (asset == null) {
            // Re-fetch once if a concurrent reassignment moved this reservation after the initial query.
            try {
                asset = catalogApi.getAsset(assetId);
                if (asset != null) {
                    assetsById.put(assetId, asset);
                }
            } catch (RuntimeException e) {
                log.warn("Failed to fallback-load asset #{} for reminder: {}", assetId, e.getMessage());
            }
        }
        return asset != null ? asset.name() : "Asset #" + assetId;
    }

    private LocalDateTime now() {
        return ReservationServiceSupport.truncatedNow(clock);
    }

    private int processNoShows(LocalDateTime now) {
        LocalDateTime cutoff = now.minusMinutes(ReservationSlotValidator.CHECKOUT_GRACE_MINUTES);
        List<Reservation> unclaimed = reservationRepository.findConfirmedBeforeCutoff(cutoff);
        int releasedCount = 0;

        for (Reservation r : unclaimed) {
            try {
                // Safety net: use the userId returned under the FOR UPDATE row lock rather than the unlocked
                // list read (in practice acceptTransfer rejects once startTime has passed, while no-show runs +30m
                // later).
                Optional<Long> markedUserId = transitionService.markNoShow(r.getId());
                if (markedUserId.isPresent()) {
                    releasedCount++;
                    notifySafely(
                            markedUserId.get(),
                            "Reservation Marked as No-Show",
                            "Your reservation #" + r.getId()
                                    + " was automatically released because it was not checked out within 30 minutes of start time.");
                }
            } catch (RuntimeException e) {
                log.warn(
                        "Skipping no-show transition for reservation #{} due to concurrent update: {}",
                        r.getId(),
                        e.getMessage());
            }
        }

        return releasedCount;
    }

    private int processOverdueAndCascade(LocalDateTime now, List<Long> cascadedReservationIds) {
        List<Reservation> expiredCheckouts = reservationRepository.findCheckedOutPastEnd(now);
        int overdueCount = 0;

        for (Reservation overdue : expiredCheckouts) {
            boolean marked;
            try {
                marked = transitionService.markOverdue(overdue.getId());
            } catch (RuntimeException e) {
                log.warn(
                        "Skipping overdue transition for reservation #{} due to concurrent update: {}",
                        overdue.getId(),
                        e.getMessage());
                continue;
            }
            if (!marked) {
                continue;
            }

            overdueCount++;
            notifySafely(
                    overdue.getUserId(),
                    "Equipment Overdue",
                    "Your reservation #" + overdue.getId()
                            + " is past its end time. Please return the equipment to the lab desk immediately.");
        }

        // Bug fixed: previously, the preventive cascade check was only executed once inside the
        // transition block above. If an asset was still missing 1 hour later, upcoming bookings starting
        // then were never moved because findCheckedOutPastEnd only returns CHECKED_OUT rows.
        // Fix: run the preventive check for EVERY asset currently unreturned (status OVERDUE) on every sweep.
        // Since moveToAsset returns Optional.empty() when nothing changes, re-evaluating active OVERDUE assets is safe.
        List<Reservation> currentOverdue = reservationRepository.findByStatus(ReservationStatus.OVERDUE);
        LocalDateTime cascadeHorizon = now.plusMinutes(PREVENTIVE_CASCADE_HORIZON_MINUTES);
        Set<Long> overdueAssetIds = new HashSet<>();
        for (Reservation r : currentOverdue) {
            overdueAssetIds.add(r.getAssetId());
        }

        for (Long overdueAssetId : overdueAssetIds) {
            try {
                List<Reservation> upcomingOnSameAsset =
                        reservationRepository.findUpcomingConfirmedByAsset(overdueAssetId, now);

                List<Reservation> threatenedBookings = new ArrayList<>();
                for (Reservation upcoming : upcomingOnSameAsset) {
                    if (upcoming.getStartTime().isAfter(cascadeHorizon)) {
                        break;
                    }
                    threatenedBookings.add(upcoming);
                }
                if (threatenedBookings.isEmpty()) {
                    continue;
                }

                // Bug fixed (#155): load the overdue asset and ordered same-model substitutes once per asset instead of
                // inside the inner loop, keeping same-lab substitutes first and filtering for AVAILABLE status.
                AssetSummary currentAsset = catalogApi.getAsset(overdueAssetId);
                List<AssetSummary> orderedSubstitutes =
                        catalogApi.findAvailableByModel(currentAsset.model(), overdueAssetId).stream()
                                .filter(sub -> sub.status() == AssetStatus.AVAILABLE)
                                .sorted(ReservationServiceSupport.sameRoomFirst(currentAsset.labRoomId()))
                                .toList();

                for (Reservation threatened : threatenedBookings) {
                    if (tryPreventiveMove(threatened, currentAsset, orderedSubstitutes)) {
                        cascadedReservationIds.add(threatened.getId());
                    }
                }
            } catch (RuntimeException e) {
                // Bug fixed (#267): keep per-asset cascade isolated so one failing asset does not abort the rest.
                log.warn("Preventive cascade failed for overdue asset #{}", overdueAssetId, e);
            }
        }

        return overdueCount;
    }

    private boolean tryPreventiveMove(
            Reservation threatened, AssetSummary overdueAsset, List<AssetSummary> orderedSubstitutes) {
        String slot = threatened.getStartTime().format(SLOT_DAY_FORMATTER) + " "
                + threatened.getStartTime().format(REMINDER_TIME_FORMATTER) + "–"
                + threatened.getEndTime().format(REMINDER_TIME_FORMATTER);
        for (AssetSummary sub : orderedSubstitutes) {
            if (!reservationQueryService.isAssetFree(
                    sub.id(), threatened.getStartTime(), threatened.getEndTime(), threatened.getId())) {
                continue;
            }
            try {
                // Notify owner read under FOR UPDATE inside moveToAsset (handles concurrent transfer before cascade,
                // #362 §2.1).
                Optional<Long> movedOwnerId = reservationService.moveToAsset(
                        threatened.getId(),
                        overdueAsset.id(),
                        sub.id(),
                        "Preventive cascade reassignment: previous holder on " + overdueAsset.name() + " is OVERDUE");
                if (movedOwnerId.isPresent()) {
                    notifySafely(
                            movedOwnerId.get(),
                            "Proactive Reservation Reassignment",
                            "Because the previous holder has not yet returned " + overdueAsset.name()
                                    + ", your upcoming reservation #" + threatened.getId()
                                    + " (" + slot + ") has been proactively moved from " + overdueAsset.name()
                                    + " to " + sub.name() + " (same model substitute).");
                    return true;
                }
                return false;
            } catch (SubstituteNoLongerFreeException e) {
                log.warn(
                        "Substitute {} became busy during preventive cascade for reservation #{}",
                        sub.id(),
                        threatened.getId());
            } catch (RuntimeException e) {
                log.warn(
                        "Skipping preventive move for reservation #{} due to concurrent update: {}",
                        threatened.getId(),
                        e.getMessage());
                return false;
            }
        }
        return false;
    }

    private void notifySafely(Long userId, String subject, String body) {
        try {
            notificationService.notifyUser(userId, subject, body);
        } catch (Exception e) {
            log.warn("Failed to notify user {}: {}", userId, e.getMessage());
        }
    }
}
