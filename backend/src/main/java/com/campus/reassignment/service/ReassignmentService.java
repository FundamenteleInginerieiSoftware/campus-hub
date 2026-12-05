package com.campus.reassignment.service;

import com.campus.catalog.api.AssetRetiredEvent;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.common.paging.PageRequests;
import com.campus.common.paging.PageResponse;
import com.campus.incident.api.AssetDamagedEvent;
import com.campus.notification.api.NotificationService;
import com.campus.reassignment.domain.ReassignmentLog;
import com.campus.reassignment.domain.ReassignmentOutcome;
import com.campus.reassignment.repository.ReassignmentLogRepository;
import com.campus.reassignment.web.ReassignmentLogResponse;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationSummary;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.BiFunction;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reassignment engine that reallocates future bookings of a damaged asset to substitute equipment
 * or force-cancels them when no substitute is free.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReassignmentService {

    private static final DateTimeFormatter SLOT_DAY_FORMATTER =
            DateTimeFormatter.ofPattern("EEE, d MMM", Locale.ENGLISH);
    private static final DateTimeFormatter SLOT_TIME_FORMATTER = DateTimeFormatter.ofPattern("HH:mm");

    private final CatalogApi catalogApi;
    private final ReservationApi reservationApi;
    private final NotificationService notificationService;
    private final ReassignmentBookingProcessor bookingProcessor;
    private final ReassignmentLogRepository reassignmentLogRepository;
    private final Clock clock;

    @FunctionalInterface
    private interface ReassignedMessageBuilder {
        String build(ReservationSummary booking, String sourceAssetName, String substituteName, String strategyLabel);
    }

    /**
     * Handles an {@link AssetDamagedEvent} by iterating over affected upcoming reservations.
     *
     * <p>Bug fixed (#112): each reservation state transition now runs in its own isolated {@code REQUIRES_NEW}
     * transaction via {@link ReassignmentBookingProcessor}. An optimistic-lock conflict or concurrent
     * cancellation on one booking skips that item without rolling back other moved bookings or previously
     * persisted log entries, and notifications are only dispatched after successful transaction commit.
     */
    public void handle(AssetDamagedEvent event) {
        processAssetUnavailable(
                event.assetId(),
                (booking, damaged) -> bookingProcessor.processSingleBooking(event, booking, damaged),
                (booking, sourceName, substituteName, strategyLabel) -> "Your reservation #" + booking.id() + " ("
                        + formatSlot(booking.start(), booking.end()) + ") has been moved from " + sourceName + " to "
                        + substituteName + " (" + strategyLabel + ") due to equipment maintenance.",
                (booking, sourceName) -> "Your reservation #" + booking.id() + " for " + sourceName + " ("
                        + formatSlot(booking.start(), booking.end())
                        + ") has been cancelled due to equipment failure (incident #" + event.incidentId()
                        + "); no substitute was available.",
                "reassignment");
    }

    /**
     * Handles an {@link AssetRetiredEvent} (#245) by reassigning all upcoming reservations of the
     * retired asset to a free substitute (Strategy pattern) or force-cancelling them if none exists.
     * Each reservation runs in its own isolated {@code REQUIRES_NEW} transaction with {@code incidentId = null}.
     */
    public void handle(AssetRetiredEvent event) {
        processAssetUnavailable(
                event.assetId(),
                (booking, retired) -> bookingProcessor.processSingleBooking(event, booking, retired),
                (booking, sourceName, substituteName, strategyLabel) -> "Your reservation #" + booking.id() + " ("
                        + formatSlot(booking.start(), booking.end()) + ") has been moved from " + sourceName + " to "
                        + substituteName + " (" + strategyLabel + ") because " + sourceName
                        + " was retired.",
                (booking, sourceName) -> "Your reservation #" + booking.id() + " for " + sourceName + " ("
                        + formatSlot(booking.start(), booking.end()) + ") has been cancelled because " + sourceName
                        + " was retired and no substitute was available.",
                "retirement reassignment");
    }

    private void processAssetUnavailable(
            Long assetId,
            BiFunction<
                            ReservationSummary,
                            AssetSummary,
                            Optional<ReassignmentBookingProcessor.ReassignmentExecutionResult>>
                    processor,
            ReassignedMessageBuilder reassignedMessage,
            BiFunction<ReservationSummary, String, String> cancelledMessage,
            String logContext) {
        AssetSummary sourceAsset = catalogApi.getAsset(assetId);
        LocalDateTime now = now();
        List<ReservationSummary> upcoming = reservationApi.findUpcomingActiveByAsset(assetId, now);

        List<ReservationSummary> sortedBookings = upcoming.stream()
                .sorted(Comparator.comparing(ReservationSummary::start))
                .toList();

        for (ReservationSummary booking : sortedBookings) {
            try {
                Optional<ReassignmentBookingProcessor.ReassignmentExecutionResult> resultOpt =
                        processor.apply(booking, sourceAsset);

                if (resultOpt.isPresent()) {
                    ReassignmentBookingProcessor.ReassignmentExecutionResult result = resultOpt.get();
                    // Notify the owner read under FOR UPDATE inside moveToAsset/forceCancel rather than the
                    // stale unlocked snapshot (handles concurrent P2P transfer acceptance, #362 §2.1).
                    Long ownerUserId = result.ownerUserId();
                    if (result.outcome() == ReassignmentOutcome.REASSIGNED) {
                        sendNotificationSafely(
                                ownerUserId,
                                "Reservation Reassigned",
                                reassignedMessage.build(
                                        booking,
                                        sourceAsset.name(),
                                        result.substituteAssetName(),
                                        formatStrategy(result.strategyName())));
                    } else {
                        // The only other outcome is FORCE_CANCELLED.
                        sendNotificationSafely(
                                ownerUserId,
                                "Reservation Cancelled",
                                cancelledMessage.apply(booking, sourceAsset.name()));
                    }
                }
            } catch (RuntimeException e) {
                log.warn(
                        "Skipping {} for booking #{} due to concurrent update or failure", logContext, booking.id(), e);
            }
        }
    }

    private static String formatSlot(LocalDateTime start, LocalDateTime end) {
        return start.format(SLOT_DAY_FORMATTER) + " " + start.format(SLOT_TIME_FORMATTER) + "–"
                + end.format(SLOT_TIME_FORMATTER);
    }

    private static String formatStrategy(String strategyName) {
        if ("SameModelStrategy".equals(strategyName)) {
            return "same model substitute";
        }
        if ("SameCategoryStrategy".equals(strategyName)) {
            return "same category substitute";
        }
        return strategyName != null && !strategyName.isBlank() ? strategyName + " substitute" : "automatic substitute";
    }

    // Bug fixed (#123): truncate to whole seconds to match PostgreSQL timestamps and the API contract format.
    static LocalDateTime truncatedNow(Clock clock) {
        return LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
    }

    static Comparator<AssetSummary> sameRoomFirst(Long preferredLabRoomId) {
        return Comparator.comparing((AssetSummary a) -> !Objects.equals(a.labRoomId(), preferredLabRoomId))
                .thenComparing(AssetSummary::id);
    }

    private LocalDateTime now() {
        return truncatedNow(clock);
    }

    private void sendNotificationSafely(Long userId, String subject, String body) {
        try {
            notificationService.notifyUser(userId, subject, body);
        } catch (Exception e) {
            log.error(
                    "Failed to deliver notification to user {} for subject '{}': {}", userId, subject, e.getMessage());
        }
    }

    /**
     * Retrieves a paginated history of reassignment logs for administrator review, newest first.
     */
    @Transactional(readOnly = true)
    public PageResponse<ReassignmentLogResponse> getLogs(int page, int size) {
        return getLogs(null, null, page, size);
    }

    /**
     * Retrieves a paginated, optionally filtered history of reassignment logs (F40/F41), newest first,
     * batch-resolving each reservation's {@code userId} in one cross-module query per page.
     */
    @Transactional(readOnly = true)
    public PageResponse<ReassignmentLogResponse> getLogs(
            Long incidentId, ReassignmentOutcome outcome, int page, int size) {
        PageRequests.validatePageBounds(page, size, PageRequests.DEFAULT_MAX_PAGE_SIZE);
        Specification<ReassignmentLog> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (incidentId != null) {
                predicates.add(cb.equal(root.get("incidentId"), incidentId));
            }
            if (outcome != null) {
                predicates.add(cb.equal(root.get("outcome"), outcome));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt", "id"));
        Page<ReassignmentLog> logPage = reassignmentLogRepository.findAll(spec, pageable);
        List<Long> reservationIds = logPage.getContent().stream()
                .map(ReassignmentLog::getReservationId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        Map<Long, Long> ownerIds =
                reservationIds.isEmpty() ? Map.of() : reservationApi.findOwnerIdsByReservationIds(reservationIds);
        return PageResponse.from(
                logPage, entry -> ReassignmentLogResponse.from(entry, ownerIds.get(entry.getReservationId())));
    }
}
