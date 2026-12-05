package com.campus.reassignment.service;

import com.campus.catalog.api.AssetRetiredEvent;
import com.campus.catalog.api.AssetSummary;
import com.campus.incident.api.AssetDamagedEvent;
import com.campus.reassignment.domain.ReassignmentLog;
import com.campus.reassignment.domain.ReassignmentOutcome;
import com.campus.reassignment.domain.ReassignmentTrigger;
import com.campus.reassignment.repository.ReassignmentLogRepository;
import com.campus.reservation.api.ReservationApi;
import com.campus.reservation.api.ReservationSummary;
import com.campus.reservation.api.SubstituteNoLongerFreeException;
import java.sql.SQLException;
import java.time.Clock;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Executes automated disaster-recovery reassignment or force-cancellation for a single
 * reservation inside isolated {@code REQUIRES_NEW} transactions.
 *
 * <p>Bug fixed (#112, #149): sharing one transaction across the whole reassignment batch rolled back moved bookings
 * and notification logs when a later booking hit an optimistic lock conflict. Fix: run candidate search
 * outside write transactions via {@link SubstituteStrategy#findCandidates}, and execute each candidate
 * move or force-cancel inside its own {@code REQUIRES_NEW} transaction so {@code lockForBooking} is
 * always first-touch on the substitute row and failed candidates continue cleanly.
 */
@Slf4j
@Service
class ReassignmentBookingProcessor {

    private final ReservationApi reservationApi;
    private final ReassignmentLogRepository reassignmentLogRepository;
    private final List<SubstituteStrategy> strategies;
    private final Clock clock;
    private final TransactionTemplate requiresNewTx;

    @Autowired
    ReassignmentBookingProcessor(
            ReservationApi reservationApi,
            ReassignmentLogRepository reassignmentLogRepository,
            List<SubstituteStrategy> strategies,
            Clock clock,
            PlatformTransactionManager transactionManager) {
        this.reservationApi = reservationApi;
        this.reassignmentLogRepository = reassignmentLogRepository;
        this.strategies = strategies;
        this.clock = clock;
        TransactionTemplate tt = new TransactionTemplate(transactionManager);
        tt.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.requiresNewTx = tt;
    }

    static final int MAX_TRANSIENT_CONCURRENCY_RETRIES = 2;
    private static final long RETRY_BACKOFF_BASE_MS = 25L;

    record ReassignmentExecutionResult(
            ReassignmentOutcome outcome, String substituteAssetName, Long ownerUserId, String strategyName) {}

    /**
     * Processes a single reservation on a damaged asset, trying all candidates of each strategy
     * in order before falling back to force-cancellation.
     *
     * @return {@link Optional} containing execution details if moved or force-cancelled, or empty if skipped.
     */
    public Optional<ReassignmentExecutionResult> processSingleBooking(
            AssetDamagedEvent event, ReservationSummary booking, AssetSummary damaged) {
        return processSingleBooking(
                event.incidentId(),
                ReassignmentTrigger.INCIDENT,
                event.assetId(),
                "Incident #" + event.incidentId(),
                "Equipment failure, incident #" + event.incidentId(),
                booking,
                damaged);
    }

    /**
     * Processes a single reservation on a retired asset (#245), trying all candidates of each strategy
     * in order before falling back to force-cancellation. Logs {@code incidentId = null} and
     * {@code trigger = RETIRED}.
     *
     * @return {@link Optional} containing execution details if moved or force-cancelled, or empty if skipped.
     */
    public Optional<ReassignmentExecutionResult> processSingleBooking(
            AssetRetiredEvent event, ReservationSummary booking, AssetSummary retired) {
        return processSingleBooking(
                null,
                ReassignmentTrigger.RETIRED,
                event.assetId(),
                "Asset retired #" + event.assetId(),
                "Equipment retired (asset #" + event.assetId() + ")",
                booking,
                retired);
    }

    private Optional<ReassignmentExecutionResult> processSingleBooking(
            Long incidentId,
            ReassignmentTrigger trigger,
            Long sourceAssetId,
            String moveReason,
            String cancelReason,
            ReservationSummary booking,
            AssetSummary sourceAsset) {
        Set<Long> attemptedCandidateIds = new HashSet<>();
        for (SubstituteStrategy strategy : strategies) {
            List<AssetSummary> pool = strategy.orderedPool(sourceAsset);
            boolean useLazyPool = !pool.isEmpty();
            List<AssetSummary> candidates = useLazyPool ? pool : strategy.findCandidates(booking, sourceAsset);
            for (AssetSummary candidate : candidates) {
                // Bug fixed (#149): remember tried candidate IDs across strategies so a busy unit isn't retried twice,
                // and check availability lazily so remaining units aren't queried once one substitute succeeds.
                if (!attemptedCandidateIds.add(candidate.id())) {
                    continue;
                }
                if (useLazyPool && !strategy.isCandidateFree(booking, candidate)) {
                    continue;
                }
                Optional<Optional<ReassignmentExecutionResult>> terminalOutcome =
                        tryMoveWithRetry(incidentId, trigger, sourceAssetId, moveReason, booking, candidate, strategy);
                if (terminalOutcome.isPresent()) {
                    return terminalOutcome.get();
                }
            }
        }

        return forceCancel(incidentId, trigger, sourceAssetId, cancelReason, booking);
    }

    // Returns Optional.empty() when candidate became busy (try next candidate); returns Optional.of(result)
    // when moveToAsset reached a terminal outcome (moved OR reservation already handled elsewhere).
    private Optional<Optional<ReassignmentExecutionResult>> tryMoveWithRetry(
            Long incidentId,
            ReassignmentTrigger trigger,
            Long sourceAssetId,
            String moveReason,
            ReservationSummary booking,
            AssetSummary candidate,
            SubstituteStrategy strategy) {
        for (int attempt = 0; ; attempt++) {
            try {
                return Optional.of(
                        tryMove(incidentId, trigger, sourceAssetId, moveReason, booking, candidate, strategy));
            } catch (RuntimeException e) {
                if (e instanceof SubstituteNoLongerFreeException || isWrappedSubstituteNoLongerFree(e)) {
                    log.warn(
                            "Candidate asset {} was no longer free when moving reservation #{}, trying next candidate",
                            candidate.id(),
                            booking.id(),
                            e);
                    return Optional.empty();
                }
                // Bug fixed (#362): catching transient lock/deadlock errors fell through to permanent forceCancel
                // when no other candidates existed. Fix: retry briefly, then rethrow so the batch skips it.
                if (isTransientConcurrencyError(e) && attempt < MAX_TRANSIENT_CONCURRENCY_RETRIES) {
                    log.warn(
                            "Transient concurrency error moving reservation #{} to candidate asset {} (attempt {}/{}), retrying",
                            booking.id(),
                            candidate.id(),
                            attempt + 1,
                            MAX_TRANSIENT_CONCURRENCY_RETRIES + 1,
                            e);
                    if (!backoffBeforeRetry(attempt)) {
                        throw e;
                    }
                    continue;
                }
                throw e;
            }
        }
    }

    private Optional<ReassignmentExecutionResult> tryMove(
            Long incidentId,
            ReassignmentTrigger trigger,
            Long sourceAssetId,
            String moveReason,
            ReservationSummary booking,
            AssetSummary candidate,
            SubstituteStrategy strategy) {
        return inRequiresNewTransaction(() -> {
            Optional<Long> movedOwnerId =
                    reservationApi.moveToAsset(booking.id(), sourceAssetId, candidate.id(), moveReason);

            if (movedOwnerId.isEmpty()) {
                // Reservation was no longer CONFIRMED or already moved off sourceAssetId (#319); skip cleanly.
                return Optional.empty();
            }

            ReassignmentLog logEntry = new ReassignmentLog(
                    incidentId,
                    trigger,
                    booking.id(),
                    sourceAssetId,
                    candidate.id(),
                    ReassignmentOutcome.REASSIGNED,
                    strategy.name(),
                    ReassignmentService.truncatedNow(clock));
            reassignmentLogRepository.save(logEntry);

            return Optional.of(new ReassignmentExecutionResult(
                    ReassignmentOutcome.REASSIGNED, candidate.name(), movedOwnerId.get(), strategy.name()));
        });
    }

    private Optional<ReassignmentExecutionResult> forceCancel(
            Long incidentId,
            ReassignmentTrigger trigger,
            Long sourceAssetId,
            String cancelReason,
            ReservationSummary booking) {
        return inRequiresNewTransaction(() -> {
            Optional<Long> cancelledOwnerId = reservationApi.forceCancel(booking.id(), sourceAssetId, cancelReason);

            if (cancelledOwnerId.isEmpty()) {
                return Optional.empty();
            }

            ReassignmentLog logEntry = new ReassignmentLog(
                    incidentId,
                    trigger,
                    booking.id(),
                    sourceAssetId,
                    null,
                    ReassignmentOutcome.FORCE_CANCELLED,
                    null,
                    ReassignmentService.truncatedNow(clock));
            reassignmentLogRepository.save(logEntry);

            return Optional.of(new ReassignmentExecutionResult(
                    ReassignmentOutcome.FORCE_CANCELLED, null, cancelledOwnerId.get(), null));
        });
    }

    private <T> T inRequiresNewTransaction(Supplier<T> action) {
        return requiresNewTx.execute(status -> action.get());
    }

    private static boolean backoffBeforeRetry(int attempt) {
        try {
            Thread.sleep(RETRY_BACKOFF_BASE_MS * (attempt + 1L));
            return true;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static boolean isWrappedSubstituteNoLongerFree(Throwable t) {
        Throwable cause = t.getCause();
        while (cause != null) {
            if (cause instanceof SubstituteNoLongerFreeException) {
                return true;
            }
            cause = cause.getCause();
        }
        return false;
    }

    private static boolean isTransientConcurrencyError(Throwable t) {
        Throwable current = t;
        while (current != null) {
            if (current instanceof ConcurrencyFailureException) {
                return true;
            }
            if (current instanceof SQLException sqlEx) {
                String sqlState = sqlEx.getSQLState();
                // PostgreSQL transient concurrency SQLStates: 40P01 deadlock, 55P03 lock_not_available, 40001
                // serialization_failure.
                if ("40P01".equals(sqlState) || "55P03".equals(sqlState) || "40001".equals(sqlState)) {
                    return true;
                }
            }
            current = current.getCause();
        }
        return false;
    }
}
