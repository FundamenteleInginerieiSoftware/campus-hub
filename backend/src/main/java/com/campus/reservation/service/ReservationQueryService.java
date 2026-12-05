package com.campus.reservation.service;

import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.InvalidParameterException;
import com.campus.common.error.NotFoundException;
import com.campus.common.paging.PageResponse;
import com.campus.common.security.CurrentUser;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.api.ReservationSummary;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.repository.ReservationHoldRepository;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.reservation.web.AvailabilityResponse;
import com.campus.reservation.web.MultiAssetReservationResponse;
import com.campus.reservation.web.ReservationResponse;
import com.campus.reservation.web.ReservationSummaryResponse;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read-only query service for student reservations, availability checks, admin searches,
 * and cross-module usage metrics.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ReservationQueryService {

    private final ReservationRepository reservationRepository;
    private final ReservationHoldRepository reservationHoldRepository;
    private final CatalogApi catalogApi;
    private final CurrentUser currentUser;
    private final Clock clock;

    /**
     * Retrieves all items in a multi-asset reservation bundle (owner or admin).
     */
    public MultiAssetReservationResponse getBundle(UUID bundleId) {
        List<Reservation> items =
                ReservationServiceSupport.loadOwnedOrAdminBundle(reservationRepository, currentUser, bundleId, false);
        List<ReservationResponse> responses =
                items.stream().map(ReservationResponse::from).toList();
        Reservation first = items.get(0);
        return new MultiAssetReservationResponse(
                bundleId, first.getStartTime(), first.getEndTime(), responses.size(), responses);
    }

    /**
     * Retrieves a paginated list of reservations for the current authenticated user.
     */
    public PageResponse<ReservationResponse> getMyReservations(ReservationStatus status, int page, int size) {
        return getMyReservations(status != null ? List.of(status) : null, page, size);
    }

    /**
     * Retrieves a paginated list of reservations for the current authenticated user filtered by statuses.
     */
    public PageResponse<ReservationResponse> getMyReservations(List<ReservationStatus> statuses, int page, int size) {
        ReservationServiceSupport.validatePagination(page, size);
        Long userId = currentUser.id();
        Pageable pageable = PageRequest.of(page, size);

        Page<Reservation> reservationPage;
        if (statuses == null || statuses.isEmpty()) {
            reservationPage = reservationRepository.findByUserIdOrderByStartTimeAscIdAsc(userId, pageable);
        } else if (statuses.size() == 1) {
            reservationPage = reservationRepository.findByUserIdAndStatusOrderByStartTimeAscIdAsc(
                    userId, statuses.getFirst(), pageable);
        } else {
            reservationPage =
                    reservationRepository.findByUserIdAndStatusInOrderByStartTimeAscIdAsc(userId, statuses, pageable);
        }

        return PageResponse.from(reservationPage, ReservationResponse::from);
    }

    /**
     * Retrieves aggregate counts and "My usage" stats for the current student's reservations.
     */
    public ReservationSummaryResponse getMySummary() {
        Long userId = currentUser.id();
        long active = reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                userId, ReservationStatus.ACTIVE_STATUSES);
        long completed = reservationRepository.countByUserIdAndStatusIn(userId, List.of(ReservationStatus.RETURNED));
        long reassigned = reservationRepository.countByUserIdAndOriginalAssetIdIsNotNull(userId);
        long noShowCount = reservationRepository.countByUserIdAndStatusIn(userId, List.of(ReservationStatus.NO_SHOW));

        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        LocalDateTime monthStart = now.toLocalDate().withDayOfMonth(1).atStartOfDay();
        LocalDateTime nextMonthStart = monthStart.plusMonths(1);
        long bookingsThisMonth = reservationRepository.countMonthlyBookingsByUserId(userId, monthStart, nextMonthStart);

        long usedMinutes = reservationRepository.sumUsedMinutesByUserId(userId, now);

        Long topAssetId = null;
        String topAssetName = null;
        long topAssetCount = 0L;
        List<Object[]> topRows = reservationRepository.findMostBookedAssetsByUserId(userId, PageRequest.of(0, 1));
        if (!topRows.isEmpty()) {
            Object[] row = topRows.get(0);
            topAssetId = ((Number) row[0]).longValue();
            topAssetCount = ((Number) row[1]).longValue();
            AssetSummary asset = catalogApi.findAssetsByIds(List.of(topAssetId)).get(topAssetId);
            topAssetName = asset != null ? asset.name() : "Asset #" + topAssetId;
        }

        return new ReservationSummaryResponse(
                active,
                completed,
                reassigned,
                bookingsThisMonth,
                usedMinutes,
                noShowCount,
                topAssetId,
                topAssetName,
                topAssetCount);
    }

    /**
     * Retrieves a reservation by ID ensuring ownership or admin privileges (404 on foreign IDs).
     */
    public ReservationResponse getById(Long id) {
        return ReservationResponse.from(
                ReservationServiceSupport.loadOwnedOrAdmin(reservationRepository, currentUser, id));
    }

    /**
     * Checks whether a specific asset is available, or lists available assets in a category.
     */
    public AvailabilityResponse checkAvailability(
            Long assetId, Long categoryId, LocalDateTime start, LocalDateTime end) {
        if (assetId == null && categoryId == null) {
            throw new BusinessRuleException(
                    "MISSING_PARAMETER", "Either assetId or categoryId must be provided to check availability");
        }
        if (assetId != null && categoryId != null) {
            throw new BusinessRuleException("CONFLICTING_PARAMETERS", "Provide either assetId or categoryId, not both");
        }

        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        ReservationSlotValidator.validateSlotRules(start, end, now);

        if (assetId != null) {
            AssetSummary asset = catalogApi.getAsset(assetId);
            if (asset.status() == AssetStatus.RETIRED && !currentUser.isAdmin()) {
                throw new NotFoundException("ASSET_NOT_FOUND", "Asset " + assetId + " was not found");
            }
            String conflictReason = null;
            if (asset.status() != AssetStatus.AVAILABLE) {
                conflictReason = "ASSET_NOT_BOOKABLE";
            } else if (reservationRepository.existsOverlap(assetId, start, end, ReservationService.NO_RESERVATION_ID)
                    || reservationHoldRepository.existsActiveOverlap(
                            assetId,
                            start,
                            end,
                            now,
                            null,
                            ReservationServiceSupport.currentUserIdOrNull(currentUser))) {
                conflictReason = "RESERVATION_CONFLICT";
            }
            if (conflictReason != null) {
                return AvailabilityResponse.forAsset(
                        assetId, start, end, false, conflictReason, findFreeSameModelSubstitutes(asset, start, end));
            }
            return AvailabilityResponse.forAsset(assetId, start, end, true, null);
        }

        List<AssetSummary> candidateAssets = catalogApi.findAvailableByCategory(categoryId, -1L);
        Set<Long> busyAssetIds = new HashSet<>(findBusyAssetIds(start, end));

        List<Long> availableAssetIds = candidateAssets.stream()
                .map(AssetSummary::id)
                .filter(id -> !busyAssetIds.contains(id))
                .toList();

        return AvailabilityResponse.forCategory(categoryId, start, end, availableAssetIds);
    }

    List<Long> findFreeSameModelSubstitutes(AssetSummary asset, LocalDateTime start, LocalDateTime end) {
        if (asset.model() == null || asset.model().isBlank()) {
            return List.of();
        }
        List<AssetSummary> candidates = catalogApi.findAvailableByModel(asset.model(), asset.id());
        if (candidates == null || candidates.isEmpty()) {
            return List.of();
        }
        Set<Long> busyIds = new HashSet<>(findBusyAssetIds(start, end));
        return candidates.stream()
                .filter(candidate -> !busyIds.contains(candidate.id()))
                .sorted(ReservationServiceSupport.sameRoomFirst(asset.labRoomId()))
                .map(AssetSummary::id)
                .toList();
    }

    public List<ReservationSummary> findUpcomingActiveByAsset(Long assetId, LocalDateTime from) {
        return reservationRepository.findUpcomingConfirmedByAsset(assetId, from).stream()
                .map(ReservationQueryService::toSummary)
                .toList();
    }

    public boolean isAssetFree(Long assetId, LocalDateTime start, LocalDateTime end, Long ignoreReservationId) {
        if (hasReservationOverlap(assetId, start, end, ignoreReservationId)) {
            return false;
        }
        // Reassignment strategies pass ignoreReservationId so we exclude the booking owner's own hold.
        Long holdOwnerId = ignoreReservationId != null
                ? reservationRepository
                        .findById(ignoreReservationId)
                        .map(Reservation::getUserId)
                        .orElse(null)
                : ReservationServiceSupport.currentUserIdOrNull(currentUser);
        return !hasActiveHoldOverlap(assetId, start, end, holdOwnerId);
    }

    public boolean isAssetFreeExceptHoldsOf(
            Long assetId, LocalDateTime start, LocalDateTime end, Long ignoreReservationId, Long holdOwnerId) {
        return !hasReservationOverlap(assetId, start, end, ignoreReservationId)
                && !hasActiveHoldOverlap(assetId, start, end, holdOwnerId);
    }

    private boolean hasReservationOverlap(
            Long assetId, LocalDateTime start, LocalDateTime end, Long ignoreReservationId) {
        long ignore = ignoreReservationId == null ? ReservationService.NO_RESERVATION_ID : ignoreReservationId;
        return reservationRepository.existsOverlap(assetId, start, end, ignore);
    }

    private boolean hasActiveHoldOverlap(Long assetId, LocalDateTime start, LocalDateTime end, Long holdOwnerId) {
        return reservationHoldRepository.existsActiveOverlap(
                assetId, start, end, ReservationServiceSupport.truncatedNow(clock), null, holdOwnerId);
    }

    public List<Long> findBusyAssetIds(LocalDateTime start, LocalDateTime end) {
        Set<Long> busy = new LinkedHashSet<>(reservationRepository.findBusyAssetIds(start, end));
        busy.addAll(reservationHoldRepository.findHeldAssetIds(
                start,
                end,
                ReservationServiceSupport.truncatedNow(clock),
                ReservationServiceSupport.currentUserIdOrNull(currentUser)));
        return new ArrayList<>(busy);
    }

    public Optional<ReservationSummary> findCurrentCheckout(Long assetId) {
        return reservationRepository
                .findFirstByAssetIdAndStatusInOrderByStartTimeDesc(
                        assetId, EnumSet.of(ReservationStatus.CHECKED_OUT, ReservationStatus.OVERDUE))
                .map(ReservationQueryService::toSummary);
    }

    @Transactional(readOnly = true)
    public Optional<ReservationSummary> findById(Long reservationId) {
        return reservationRepository.findById(reservationId).map(ReservationQueryService::toSummary);
    }

    private static ReservationSummary toSummary(Reservation r) {
        return new ReservationSummary(
                r.getId(), r.getUserId(), r.getAssetId(), r.getStartTime(), r.getEndTime(), r.getStatus());
    }

    public Map<Long, Long> usedMinutesByAsset(LocalDateTime from, LocalDateTime to) {
        if (from == null || to == null) {
            throw new InvalidParameterException("'from' and 'to' must not be null");
        }
        if (!to.isAfter(from)) {
            return Map.of();
        }

        List<Reservation> checkedOut = reservationRepository.findCheckedOutOverlapping(from, to);
        LocalDateTime now = ReservationServiceSupport.truncatedNow(clock);
        Map<Long, Long> totals = new HashMap<>();

        for (Reservation r : checkedOut) {
            LocalDateTime rawEnd = r.getReturnedAt() != null ? r.getReturnedAt() : now;
            LocalDateTime effectiveStart = r.getCheckedOutAt().isAfter(from) ? r.getCheckedOutAt() : from;
            LocalDateTime effectiveEnd = rawEnd.isBefore(to) ? rawEnd : to;
            if (effectiveEnd.isAfter(effectiveStart)) {
                long minutes = Duration.between(effectiveStart, effectiveEnd).toMinutes();
                if (minutes > 0) {
                    totals.merge(r.getAssetId(), minutes, Long::sum);
                }
            }
        }
        return totals;
    }

    public PageResponse<ReservationResponse> getAdminReservations(
            ReservationStatus status, Long userId, Long assetId, LocalDate date, int page, int size) {
        return getAdminReservations(status, userId, assetId, date, page, size, "desc");
    }

    /**
     * Retrieves a paginated and dynamically filtered list of reservations for administrators.
     */
    public PageResponse<ReservationResponse> getAdminReservations(
            ReservationStatus status, Long userId, Long assetId, LocalDate date, int page, int size, String sortDir) {
        ReservationServiceSupport.validatePagination(page, size);
        Sort.Direction direction;
        if (sortDir == null || sortDir.equalsIgnoreCase("desc")) {
            direction = Sort.Direction.DESC;
        } else if (sortDir.equalsIgnoreCase("asc")) {
            direction = Sort.Direction.ASC;
        } else {
            throw new InvalidParameterException("sortDir must be 'asc' or 'desc'");
        }
        Specification<Reservation> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (userId != null) {
                predicates.add(cb.equal(root.get("userId"), userId));
            }
            if (assetId != null) {
                predicates.add(cb.equal(root.get("assetId"), assetId));
            }
            if (date != null) {
                LocalDateTime dayStart = date.atStartOfDay();
                LocalDateTime nextDayStart = date.plusDays(1).atStartOfDay();
                predicates.add(cb.lessThan(root.get("startTime"), nextDayStart));
                predicates.add(cb.greaterThan(root.get("endTime"), dayStart));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Pageable pageable =
                PageRequest.of(page, size, Sort.by(direction, "startTime").and(Sort.by(direction, "id")));
        Page<Reservation> reservationPage = reservationRepository.findAll(spec, pageable);
        return PageResponse.from(reservationPage, ReservationResponse::from);
    }

    /**
     * Batch-loads owner user IDs for the given reservation IDs in one scalar query.
     */
    public Map<Long, Long> findOwnerIdsByReservationIds(Collection<Long> reservationIds) {
        if (reservationIds == null || reservationIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, Long> owners = new HashMap<>();
        for (ReservationRepository.ReservationOwnerProjection row :
                reservationRepository.findOwnerIdsByReservationIds(reservationIds)) {
            owners.put(row.getId(), row.getUserId());
        }
        return owners;
    }
}
