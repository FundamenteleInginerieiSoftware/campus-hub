package com.campus.reservation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.campus.catalog.api.AssetStatus;
import com.campus.catalog.api.AssetSummary;
import com.campus.catalog.api.CatalogApi;
import com.campus.common.audit.AuditService;
import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.ConflictException;
import com.campus.common.error.InvalidParameterException;
import com.campus.common.error.InvalidStateTransitionException;
import com.campus.common.error.NotFoundException;
import com.campus.common.paging.PageResponse;
import com.campus.common.security.CurrentUser;
import com.campus.notification.api.NotificationService;
import com.campus.reservation.api.ReservationStatus;
import com.campus.reservation.domain.HoldStatus;
import com.campus.reservation.domain.Reservation;
import com.campus.reservation.domain.ReservationHold;
import com.campus.reservation.domain.WaitlistEntry;
import com.campus.reservation.domain.WaitlistStatus;
import com.campus.reservation.repository.ReservationHoldRepository;
import com.campus.reservation.repository.ReservationRepository;
import com.campus.reservation.repository.WaitlistEntryRepository;
import com.campus.reservation.web.JoinWaitlistRequest;
import com.campus.reservation.web.WaitlistEntryResponse;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;

@ExtendWith(MockitoExtension.class)
class WaitlistServiceTest {

    private static final Long ASSET_ID = 10L;
    private static final Long USER_1_ID = 101L;
    private static final Long USER_2_ID = 102L;
    private static final Long USER_3_ID = 103L;

    // 2026-11-02 10:00 Europe/Bucharest (Monday)
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-02T08:00:00Z"), ZoneId.of("Europe/Bucharest"));

    @Mock
    private WaitlistEntryRepository waitlistEntryRepository;

    @Mock
    private ReservationRepository reservationRepository;

    @Mock
    private ReservationHoldRepository reservationHoldRepository;

    @Mock
    private CatalogApi catalogApi;

    @Mock
    private UserApi userApi;

    @Mock
    private CurrentUser currentUser;

    @Mock
    private AuditService auditService;

    @Mock
    private NotificationService notificationService;

    @Mock
    private PlatformTransactionManager transactionManager;

    private WaitlistService waitlistService;
    private LocalDateTime slotStart;
    private LocalDateTime slotEnd;

    @BeforeEach
    void setUp() {
        TransactionStatus txStatus = mock(TransactionStatus.class);
        lenient().when(transactionManager.getTransaction(any())).thenReturn(txStatus);
        waitlistService = new WaitlistService(
                waitlistEntryRepository,
                reservationRepository,
                reservationHoldRepository,
                catalogApi,
                userApi,
                currentUser,
                auditService,
                notificationService,
                clock,
                transactionManager);
        LocalDateTime now = LocalDateTime.now(clock);
        slotStart = now.plusHours(4);
        slotEnd = slotStart.plusHours(2);
        lenient().when(currentUser.id()).thenReturn(USER_1_ID);
        lenient().when(currentUser.isAdmin()).thenReturn(false);
        lenient().when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.of(Role.STUDENT));
        lenient()
                .when(catalogApi.getAsset(ASSET_ID))
                .thenReturn(new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.AVAILABLE));
    }

    @Test
    @DisplayName("joinWaitlist queues a WAITING entry when the requested slot is occupied")
    void joinWaitlist_succeedsWhenSlotOccupied() {
        when(reservationRepository.existsOverlap(ASSET_ID, slotStart, slotEnd, ReservationService.NO_RESERVATION_ID))
                .thenReturn(true);
        when(waitlistEntryRepository.save(any(WaitlistEntry.class))).thenAnswer(inv -> {
            WaitlistEntry e = inv.getArgument(0);
            ReflectionTestUtils.setField(e, "id", 55L);
            return e;
        });

        WaitlistEntryResponse res = waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd));

        assertThat(res.id())
                .as("joinWaitlist must persist and return entry id; see WaitlistService.joinWaitlist")
                .isEqualTo(55L);
        assertThat(res.status())
                .as("new waitlist entry must start in WAITING status; see WaitlistService.joinWaitlist")
                .isEqualTo(WaitlistStatus.WAITING);
        InOrder lockOrder = inOrder(reservationRepository, userApi, catalogApi);
        lockOrder.verify(reservationRepository).lockUserQuota(USER_1_ID);
        lockOrder.verify(userApi).findActiveRole(USER_1_ID);
        lockOrder.verify(catalogApi).lockForBooking(ASSET_ID);
        verify(auditService).record(eq(USER_1_ID), eq("JOIN_WAITLIST"), eq("WaitlistEntry"), eq(55L), any());
    }

    @Test
    @DisplayName(
            "joinWaitlist hides RETIRED asset from students with 404 ASSET_NOT_FOUND matching AssetService (#278, #349, #362)")
    void joinWaitlist_retiredAssetThrowsNotFoundForStudent() {
        when(catalogApi.getAsset(ASSET_ID))
                .thenReturn(new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.RETIRED));

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as("retired asset must throw 404 ASSET_NOT_FOUND with exact AssetService detail message; "
                        + "see WaitlistService.joinWaitlist")
                .isInstanceOf(NotFoundException.class)
                .hasMessage("Asset " + ASSET_ID + " was not found")
                .extracting(ex -> ((NotFoundException) ex).getCode())
                .isEqualTo("ASSET_NOT_FOUND");
    }

    @Test
    @DisplayName(
            "joinWaitlist returns 409 ASSET_NOT_BOOKABLE for admins on RETIRED asset or students on UNDER_MAINTENANCE")
    void joinWaitlist_nonBookableAssetReturnsConflict() {
        when(catalogApi.getAsset(ASSET_ID))
                .thenReturn(new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.UNDER_MAINTENANCE));

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as("UNDER_MAINTENANCE asset must throw 409 ASSET_NOT_BOOKABLE; see WaitlistService.joinWaitlist")
                .isInstanceOf(ConflictException.class)
                .extracting(ex -> ((ConflictException) ex).getCode())
                .isEqualTo("ASSET_NOT_BOOKABLE");

        when(catalogApi.getAsset(ASSET_ID))
                .thenReturn(new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.RETIRED));
        when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.of(Role.ADMIN));

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as("RETIRED asset for admin must throw 409 ASSET_NOT_BOOKABLE; see WaitlistService.joinWaitlist")
                .isInstanceOf(ConflictException.class)
                .extracting(ex -> ((ConflictException) ex).getCode())
                .isEqualTo("ASSET_NOT_BOOKABLE");
    }

    @Test
    @DisplayName("joinWaitlist rejects with SLOT_ALREADY_FREE when no booking or hold overlaps")
    void joinWaitlist_rejectsWhenSlotIsFree() {
        when(reservationRepository.existsOverlap(ASSET_ID, slotStart, slotEnd, ReservationService.NO_RESERVATION_ID))
                .thenReturn(false);
        when(reservationHoldRepository.existsActiveOverlap(
                        eq(ASSET_ID), eq(slotStart), eq(slotEnd), any(), eq(null), eq(USER_1_ID)))
                .thenReturn(false);

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as("free slot must reject waitlist join with SLOT_ALREADY_FREE; see WaitlistService.joinWaitlist")
                .isInstanceOf(ConflictException.class)
                .extracting(ex -> ((ConflictException) ex).getCode())
                .isEqualTo("SLOT_ALREADY_FREE");
    }

    @Test
    @DisplayName("joinWaitlist rejects duplicate WAITING entry with WAITLIST_ALREADY_JOINED")
    void joinWaitlist_rejectsDuplicateWaitingEntry() {
        when(waitlistEntryRepository.existsByAssetIdAndUserIdAndStartTimeAndEndTimeAndStatus(
                        ASSET_ID, USER_1_ID, slotStart, slotEnd, WaitlistStatus.WAITING))
                .thenReturn(true);

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as("duplicate waiting entry must throw WAITLIST_ALREADY_JOINED; see WaitlistService.joinWaitlist")
                .isInstanceOf(ConflictException.class)
                .extracting(ex -> ((ConflictException) ex).getCode())
                .isEqualTo("WAITLIST_ALREADY_JOINED");
    }

    @Test
    @DisplayName("joinWaitlist checks WAITLIST_ALREADY_JOINED before WAITLIST_LIMIT_REACHED when at cap")
    void joinWaitlist_alreadyJoinedAtCapReturnsAlreadyJoinedInsteadOfLimitReached() {
        when(waitlistEntryRepository.existsByAssetIdAndUserIdAndStartTimeAndEndTimeAndStatus(
                        ASSET_ID, USER_1_ID, slotStart, slotEnd, WaitlistStatus.WAITING))
                .thenReturn(true);
        lenient()
                .when(waitlistEntryRepository.countByUserIdAndStatus(USER_1_ID, WaitlistStatus.WAITING))
                .thenReturn((long) WaitlistService.MAX_WAITING_ENTRIES);

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as("duplicate join while at 5-entry cap must report WAITLIST_ALREADY_JOINED; "
                        + "see WaitlistService.joinWaitlist")
                .isInstanceOf(ConflictException.class)
                .extracting(ex -> ((ConflictException) ex).getCode())
                .isEqualTo("WAITLIST_ALREADY_JOINED");
    }

    @Test
    @DisplayName("joinWaitlist rejects own-reservation overlap under Quota -> Asset locks (#349)")
    void joinWaitlist_rejectsOwnReservationOverlap() {
        when(reservationRepository.existsUserOverlapOnAsset(ASSET_ID, USER_1_ID, slotStart, slotEnd))
                .thenReturn(true);

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as(
                        "caller owning overlapping booking must get OWN_RESERVATION_CONFLICT; see WaitlistService.joinWaitlist")
                .isInstanceOf(ConflictException.class)
                .extracting(ex -> ((ConflictException) ex).getCode())
                .isEqualTo("OWN_RESERVATION_CONFLICT");

        InOrder order = inOrder(reservationRepository, userApi, catalogApi);
        order.verify(reservationRepository).lockUserQuota(USER_1_ID);
        order.verify(userApi).findActiveRole(USER_1_ID);
        order.verify(catalogApi).lockForBooking(ASSET_ID);
        order.verify(reservationRepository).existsUserOverlapOnAsset(ASSET_ID, USER_1_ID, slotStart, slotEnd);
    }

    @Test
    @DisplayName("joinWaitlist rejects when student reaches active waitlist entry cap (5)")
    void joinWaitlist_rejectsWhenWaitlistLimitReached() {
        when(waitlistEntryRepository.countByUserIdAndStatus(USER_1_ID, WaitlistStatus.WAITING))
                .thenReturn((long) WaitlistService.MAX_WAITING_ENTRIES);

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, slotStart, slotEnd)))
                .as("student at waitlist limit (5) must get WAITLIST_LIMIT_REACHED; see WaitlistService.joinWaitlist")
                .isInstanceOf(ConflictException.class)
                .extracting(ex -> ((ConflictException) ex).getCode())
                .isEqualTo("WAITLIST_LIMIT_REACHED");
    }

    @Test
    @DisplayName(
            "cancelWaitingEntriesForUser locks userQuota first (Quota -> Waitlist DAG) and cancels disabled user's entries")
    void cancelWaitingEntriesForUser_locksUserQuotaFirstAndCancelsEntries() {
        LocalDateTime now = LocalDateTime.now(clock);
        when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.empty());
        WaitlistEntry entry = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(entry, "id", 72L);
        when(waitlistEntryRepository.findByUserIdAndStatusForUpdate(USER_1_ID, WaitlistStatus.WAITING))
                .thenReturn(List.of(entry));

        int cancelled = waitlistService.cancelWaitingEntriesForUser(USER_1_ID);

        assertThat(cancelled)
                .as("cancelWaitingEntriesForUser must return cancelled count; "
                        + "see WaitlistService.cancelWaitingEntriesForUser")
                .isEqualTo(1);
        assertThat(entry.getStatus())
                .as("disabled user's waiting entry must transition to CANCELLED; "
                        + "see WaitlistService.cancelWaitingEntriesForUser")
                .isEqualTo(WaitlistStatus.CANCELLED);
        InOrder order = inOrder(reservationRepository, userApi, waitlistEntryRepository);
        order.verify(reservationRepository).lockUserQuota(USER_1_ID);
        order.verify(userApi).findActiveRole(USER_1_ID);
        order.verify(waitlistEntryRepository).findByUserIdAndStatusForUpdate(USER_1_ID, WaitlistStatus.WAITING);
        verify(auditService)
                .record(
                        eq(USER_1_ID),
                        eq("CANCEL_WAITLIST"),
                        eq("WaitlistEntry"),
                        eq(72L),
                        eq("Cancelled due to account disable"));
    }

    @Test
    @DisplayName("cancelWaitingEntriesForUser skips cancellation if user was already re-enabled (#349)")
    void cancelWaitingEntriesForUser_skipsWhenUserReEnabled() {
        when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.of(Role.STUDENT));

        int cancelled = waitlistService.cancelWaitingEntriesForUser(USER_1_ID);

        assertThat(cancelled)
                .as(
                        "re-enabled user's waitlist entries must not be cancelled; see WaitlistService.cancelWaitingEntriesForUser")
                .isZero();
        verify(waitlistEntryRepository, never()).findByUserIdAndStatusForUpdate(any(), any());
    }

    @Test
    @DisplayName("cancelWaitlistEntry hides other students' entries with 404")
    void cancelWaitlistEntry_hidesForeignEntryWithNotFound() {
        WaitlistEntry foreign = new WaitlistEntry(ASSET_ID, USER_2_ID, slotStart, slotEnd, LocalDateTime.now(clock));
        ReflectionTestUtils.setField(foreign, "id", 70L);
        when(waitlistEntryRepository.findByIdForUpdate(70L)).thenReturn(Optional.of(foreign));

        assertThatThrownBy(() -> waitlistService.cancelWaitlistEntry(70L))
                .as("non-owner cancel must throw 404 WAITLIST_ENTRY_NOT_FOUND; see WaitlistService.cancelWaitlistEntry")
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    @DisplayName("cancelWaitlistEntry rejects non-WAITING entry with INVALID_WAITLIST_STATUS_TRANSITION")
    void cancelWaitlistEntry_rejectsNonWaitingEntry() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry promoted = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(promoted, "id", 71L);
        promoted.markPromoted(888L, now);
        when(waitlistEntryRepository.findByIdForUpdate(71L)).thenReturn(Optional.of(promoted));

        assertThatThrownBy(() -> waitlistService.cancelWaitlistEntry(71L))
                .as(
                        "cancelling non-WAITING entry must throw INVALID_WAITLIST_STATUS_TRANSITION; see WaitlistEntry.cancel")
                .isInstanceOf(InvalidStateTransitionException.class)
                .extracting(ex -> ((InvalidStateTransitionException) ex).getCode())
                .isEqualTo("INVALID_WAITLIST_STATUS_TRANSITION");
    }

    @Test
    @DisplayName(
            "processPromotionsForAsset skips quota-full and disabled waiters, promotes next FIFO waiter and confirms overlapping hold")
    void processPromotionsForAsset_skipsQuotaFullDisabledAndPromotesWithHoldConfirmation() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry firstQuotaFull = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(15));
        ReflectionTestUtils.setField(firstQuotaFull, "id", 1L);
        WaitlistEntry secondDisabled = new WaitlistEntry(ASSET_ID, USER_3_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(secondDisabled, "id", 2L);
        WaitlistEntry thirdEligible = new WaitlistEntry(ASSET_ID, USER_2_ID, slotStart, slotEnd, now.minusMinutes(5));
        ReflectionTestUtils.setField(thirdEligible, "id", 3L);

        // Partial overlapping hold (first hour of the 2-hour promoted slot) must also be locked & confirmed (#349,
        // #362).
        ReservationHold ownedHold =
                new ReservationHold(ASSET_ID, USER_2_ID, slotStart, slotStart.plusHours(1), now.plusMinutes(1), now);

        List<WaitlistEntry> queue = List.of(firstQuotaFull, secondDisabled, thirdEligible);
        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(reservationRepository.existsOverlap(ASSET_ID, slotStart, slotEnd, ReservationService.NO_RESERVATION_ID))
                .thenReturn(false);
        when(reservationHoldRepository.existsActiveOverlap(
                        eq(ASSET_ID), eq(slotStart), eq(slotEnd), any(), eq(null), any()))
                .thenReturn(false);
        when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.of(Role.STUDENT));
        when(userApi.findActiveRole(USER_3_ID)).thenReturn(Optional.empty());
        when(userApi.findActiveRole(USER_2_ID)).thenReturn(Optional.of(Role.STUDENT));
        when(reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                        USER_1_ID, ReservationStatus.ACTIVE_STATUSES))
                .thenReturn(2L);
        when(reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                        USER_2_ID, ReservationStatus.ACTIVE_STATUSES))
                .thenReturn(1L);
        when(reservationHoldRepository.findActiveOverlappingForUserAndAssetsForUpdate(
                        eq(USER_2_ID), eq(List.of(ASSET_ID)), eq(slotStart), eq(slotEnd), eq(now)))
                .thenReturn(List.of(ownedHold));
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            ReflectionTestUtils.setField(r, "id", 900L);
            return r;
        });

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted)
                .as("exactly 1 eligible waiter must be promoted; see WaitlistService.processPromotionsForAsset")
                .isEqualTo(1);
        assertThat(firstQuotaFull.getStatus())
                .as("first waiter at 2-booking limit must be marked SKIPPED_QUOTA_FULL")
                .isEqualTo(WaitlistStatus.SKIPPED_QUOTA_FULL);
        assertThat(secondDisabled.getStatus())
                .as("disabled waiter must be marked EXPIRED during promotion")
                .isEqualTo(WaitlistStatus.EXPIRED);
        assertThat(thirdEligible.getStatus())
                .as("third eligible FIFO waiter must be marked PROMOTED")
                .isEqualTo(WaitlistStatus.PROMOTED);
        assertThat(ownedHold.getStatus())
                .as("promoted waiter's overlapping active hold must transition to CONFIRMED")
                .isEqualTo(HoldStatus.CONFIRMED);
        InOrder dagOrder = inOrder(reservationRepository, catalogApi, waitlistEntryRepository);
        dagOrder.verify(reservationRepository).lockUserQuota(USER_1_ID);
        dagOrder.verify(catalogApi).lockForBooking(ASSET_ID);
        dagOrder.verify(waitlistEntryRepository).findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING);
        verify(auditService).record(isNull(), eq("SKIP_WAITLIST_QUOTA_FULL"), eq("WaitlistEntry"), eq(1L), any());
        verify(auditService).record(isNull(), eq("PROMOTE_WAITLIST"), eq("Reservation"), eq(900L), any());
        verify(notificationService).notifyUser(eq(USER_2_ID), eq("Waitlist Spot Confirmed"), any());
    }

    @Test
    @DisplayName(
            "processPromotionsForAsset promotes earlier entry in strict FIFO order when its slot frees mid-promotion (#349)")
    void processPromotionsForAsset_preservesStrictFifoWhenEarlierSlotFreesMidPromotion() {
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime s1Start = slotStart;
        LocalDateTime s1End = slotEnd;
        LocalDateTime s2Start = slotEnd;
        LocalDateTime s2End = slotEnd.plusHours(2);

        WaitlistEntry e1 = new WaitlistEntry(ASSET_ID, USER_1_ID, s1Start, s1End, now.minusMinutes(15));
        ReflectionTestUtils.setField(e1, "id", 1L);
        WaitlistEntry e2 = new WaitlistEntry(ASSET_ID, USER_2_ID, s2Start, s2End, now.minusMinutes(10));
        ReflectionTestUtils.setField(e2, "id", 2L);
        WaitlistEntry e3 = new WaitlistEntry(ASSET_ID, USER_3_ID, s1Start, s1End, now.minusMinutes(5));
        ReflectionTestUtils.setField(e3, "id", 3L);
        List<WaitlistEntry> queue = List.of(e1, e2, e3);

        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.of(Role.STUDENT));
        when(userApi.findActiveRole(USER_2_ID)).thenReturn(Optional.of(Role.STUDENT));
        when(reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                        any(), eq(ReservationStatus.ACTIVE_STATUSES)))
                .thenReturn(0L);
        when(reservationHoldRepository.existsActiveOverlap(eq(ASSET_ID), any(), any(), any(), eq(null), any()))
                .thenReturn(false);

        // S1 starts occupied while S2 is free; after e2 is promoted, S1 frees and then becomes occupied once e1 wins.
        boolean[] s1Occupied = {true};
        boolean[] s2Occupied = {false};
        when(reservationRepository.existsOverlap(ASSET_ID, s1Start, s1End, ReservationService.NO_RESERVATION_ID))
                .thenAnswer(inv -> s1Occupied[0]);
        when(reservationRepository.existsOverlap(ASSET_ID, s2Start, s2End, ReservationService.NO_RESERVATION_ID))
                .thenAnswer(inv -> s2Occupied[0]);

        long[] nextReservationId = {1000L};
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            ReflectionTestUtils.setField(r, "id", nextReservationId[0]++);
            if (r.getStartTime().equals(s2Start)) {
                s2Occupied[0] = true;
                // Simulate S1 becoming free right after e2 commits!
                s1Occupied[0] = false;
            } else if (r.getStartTime().equals(s1Start)) {
                s1Occupied[0] = true;
            }
            return r;
        });

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted)
                .as(
                        "both e2 (S2) and e1 (S1, after S1 freed) must be promoted; see WaitlistService.processPromotionsForAsset")
                .isEqualTo(2);
        assertThat(e2.getStatus())
                .as("e2 on initially free S2 must be promoted first; see WaitlistService.processPromotionsForAsset")
                .isEqualTo(WaitlistStatus.PROMOTED);
        assertThat(e1.getStatus())
                .as(
                        "e1 must beat e3 in strict FIFO order once S1 frees mid-promotion; see WaitlistService.processPromotionsForAsset")
                .isEqualTo(WaitlistStatus.PROMOTED);
        assertThat(e3.getStatus())
                .as(
                        "later waiter e3 on S1 must stay WAITING instead of jumping ahead of e1; see WaitlistService.processPromotionsForAsset")
                .isEqualTo(WaitlistStatus.WAITING);
    }

    @Test
    @DisplayName(
            "processPromotionsForAsset re-peeks instead of promoting out of FIFO order when an earlier slot frees between peek and lock (#349)")
    void processPromotionsForAsset_retriesWhenEarlierHeadFreesBetweenPeekAndLock() {
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime s1Start = slotStart;
        LocalDateTime s1End = slotEnd;
        LocalDateTime s2Start = slotEnd;
        LocalDateTime s2End = slotEnd.plusHours(2);

        WaitlistEntry e1 = new WaitlistEntry(ASSET_ID, USER_1_ID, s1Start, s1End, now.minusMinutes(15));
        ReflectionTestUtils.setField(e1, "id", 1L);
        WaitlistEntry e2 = new WaitlistEntry(ASSET_ID, USER_2_ID, s2Start, s2End, now.minusMinutes(10));
        ReflectionTestUtils.setField(e2, "id", 2L);
        List<WaitlistEntry> queue = List.of(e1, e2);

        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.of(Role.STUDENT));
        when(userApi.findActiveRole(USER_2_ID)).thenReturn(Optional.of(Role.STUDENT));
        when(reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                        any(), eq(ReservationStatus.ACTIVE_STATUSES)))
                .thenReturn(0L);
        when(reservationHoldRepository.existsActiveOverlap(eq(ASSET_ID), any(), any(), any(), eq(null), any()))
                .thenReturn(false);

        // First peek sees S1 occupied (picks USER_2); before lock step checks S1, S1 frees!
        boolean[] s1Occupied = {true};
        boolean[] s2Occupied = {false};
        int[] s1Checks = {0};
        when(reservationRepository.existsOverlap(ASSET_ID, s1Start, s1End, ReservationService.NO_RESERVATION_ID))
                .thenAnswer(inv -> {
                    s1Checks[0]++;
                    if (s1Checks[0] == 1) {
                        // First check (peek): occupied, then frees right away before the write transaction checks it
                        s1Occupied[0] = false;
                        return true;
                    }
                    return s1Occupied[0];
                });
        when(reservationRepository.existsOverlap(ASSET_ID, s2Start, s2End, ReservationService.NO_RESERVATION_ID))
                .thenAnswer(inv -> s2Occupied[0]);

        List<Long> promotedUserOrder = new java.util.ArrayList<>();
        long[] nextReservationId = {2000L};
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            ReflectionTestUtils.setField(r, "id", nextReservationId[0]++);
            promotedUserOrder.add(r.getUserId());
            if (r.getStartTime().equals(s1Start)) {
                s1Occupied[0] = true;
            } else {
                s2Occupied[0] = true;
            }
            return r;
        });

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted).isEqualTo(2);
        assertThat(promotedUserOrder)
                .as(
                        "when e1 frees between peek and lock, step must retry and promote USER_1 before USER_2 in strict FIFO order; "
                                + "see WaitlistService.processNextPromotionStep")
                .containsExactly(USER_1_ID, USER_2_ID);
    }

    @Test
    @DisplayName("processPromotionsForAsset expires remaining WAITING entries when asset is permanently RETIRED (#350)")
    void processPromotionsForAsset_expiresWaitingEntriesOnRetiredAsset() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry entry = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(entry, "id", 81L);

        when(catalogApi.getAsset(ASSET_ID))
                .thenReturn(new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.RETIRED));
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(List.of(entry));

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted)
                .as("retired asset must promote 0 waiters; see WaitlistService.processPromotionsForAsset")
                .isZero();
        assertThat(entry.getStatus())
                .as("WAITING entries on a permanently RETIRED asset must transition to EXPIRED; "
                        + "see WaitlistService.processPromotionsForAsset")
                .isEqualTo(WaitlistStatus.EXPIRED);
        verify(catalogApi).lockForBooking(ASSET_ID);
    }

    @Test
    @DisplayName("processPromotionsForAsset keeps WAITING entries active while asset is UNDER_MAINTENANCE (#350)")
    void processPromotionsForAsset_keepsWaitingEntriesDuringMaintenance() {
        when(catalogApi.getAsset(ASSET_ID))
                .thenReturn(new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.UNDER_MAINTENANCE));

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted)
                .as("asset UNDER_MAINTENANCE must promote 0 waiters until repaired; "
                        + "see WaitlistService.processPromotionsForAsset")
                .isZero();
        verify(waitlistEntryRepository, never()).findByAssetIdAndStatusForUpdate(any(), any());
    }

    @Test
    @DisplayName("joinWaitlist rejects slots violating booking rules before taking locks")
    void joinWaitlist_rejectsInvalidSlotRules() {
        LocalDateTime pastStart = LocalDateTime.now(clock).minusHours(1);
        LocalDateTime pastEnd = pastStart.plusHours(1);

        assertThatThrownBy(() -> waitlistService.joinWaitlist(new JoinWaitlistRequest(ASSET_ID, pastStart, pastEnd)))
                .as("past slot must be rejected by ReservationSlotValidator; see WaitlistService.joinWaitlist")
                .isInstanceOf(BusinessRuleException.class);
        verify(reservationRepository, never()).lockUserQuota(any());
    }

    @Test
    @DisplayName("getMyWaitlist returns paginated entries and rejects invalid pagination offsets")
    void getMyWaitlist_returnsPageAndValidatesPagination() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry entry = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(5));
        ReflectionTestUtils.setField(entry, "id", 99L);
        when(waitlistEntryRepository.findByUserIdOrderByCreatedAtDescIdDesc(USER_1_ID, PageRequest.of(0, 10)))
                .thenReturn(new PageImpl<>(List.of(entry), PageRequest.of(0, 10), 1));

        PageResponse<WaitlistEntryResponse> page = waitlistService.getMyWaitlist(0, 10);

        assertThat(page.content())
                .as("getMyWaitlist must return mapped waitlist entries; see WaitlistService.getMyWaitlist")
                .hasSize(1);
        assertThat(page.content().get(0).id())
                .as("mapped response must preserve entry id; see WaitlistService.getMyWaitlist")
                .isEqualTo(99L);

        assertThatThrownBy(() -> waitlistService.getMyWaitlist(Integer.MAX_VALUE, 2))
                .as("oversized page offset must be rejected by validatePagination; see WaitlistService.getMyWaitlist")
                .isInstanceOf(InvalidParameterException.class);
    }

    @Test
    @DisplayName("cancelWaitlistEntry cancels owner's WAITING entry and records audit")
    void cancelWaitlistEntry_cancelsOwnEntryAndAudits() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry own = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(5));
        ReflectionTestUtils.setField(own, "id", 75L);
        when(waitlistEntryRepository.findByIdForUpdate(75L)).thenReturn(Optional.of(own));

        waitlistService.cancelWaitlistEntry(75L);

        assertThat(own.getStatus())
                .as("owner's entry must transition to CANCELLED; see WaitlistService.cancelWaitlistEntry")
                .isEqualTo(WaitlistStatus.CANCELLED);
        verify(auditService)
                .record(
                        eq(USER_1_ID),
                        eq("CANCEL_WAITLIST"),
                        eq("WaitlistEntry"),
                        eq(75L),
                        eq("Cancelled waitlist entry"));
    }

    @Test
    @DisplayName("cancelWaitlistEntry throws 404 WAITLIST_ENTRY_NOT_FOUND when entry does not exist")
    void cancelWaitlistEntry_missingEntryThrowsNotFound() {
        when(waitlistEntryRepository.findByIdForUpdate(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> waitlistService.cancelWaitlistEntry(404L))
                .as(
                        "missing waitlist entry must throw 404 WAITLIST_ENTRY_NOT_FOUND; see WaitlistService.cancelWaitlistEntry")
                .isInstanceOf(NotFoundException.class)
                .extracting(ex -> ((NotFoundException) ex).getCode())
                .isEqualTo("WAITLIST_ENTRY_NOT_FOUND");
    }

    @Test
    @DisplayName("WaitlistEntry rejects markPromoted, markExpired and markSkippedQuotaFull once not WAITING")
    void waitlistEntry_rejectsStateTransitionsFromNonWaitingStatus() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry cancelled = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(10));
        cancelled.cancel(now);

        assertThatThrownBy(() -> cancelled.markPromoted(100L, now))
                .as("markPromoted on non-WAITING entry must fail; see WaitlistEntry.markPromoted")
                .isInstanceOf(InvalidStateTransitionException.class);
        assertThatThrownBy(() -> cancelled.markExpired(now))
                .as("markExpired on non-WAITING entry must fail; see WaitlistEntry.markExpired")
                .isInstanceOf(InvalidStateTransitionException.class);
        assertThatThrownBy(() -> cancelled.markSkippedQuotaFull(now))
                .as("markSkippedQuotaFull on non-WAITING entry must fail; see WaitlistEntry.markSkippedQuotaFull")
                .isInstanceOf(InvalidStateTransitionException.class);
    }

    @Test
    @DisplayName("processPromotionsForAsset uses REQUIRES_NEW read-only peek and REQUIRES_NEW write transactions")
    void processPromotionsForAsset_configuresRequiresNewAndReadOnlyTransactions() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry entry = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(5));
        ReflectionTestUtils.setField(entry, "id", 10L);
        List<WaitlistEntry> queue = List.of(entry);

        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(reservationRepository.existsOverlap(ASSET_ID, slotStart, slotEnd, ReservationService.NO_RESERVATION_ID))
                .thenReturn(false);
        when(reservationHoldRepository.existsActiveOverlap(
                        eq(ASSET_ID), eq(slotStart), eq(slotEnd), any(), eq(null), any()))
                .thenReturn(false);
        when(reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                        USER_1_ID, ReservationStatus.ACTIVE_STATUSES))
                .thenReturn(0L);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            ReflectionTestUtils.setField(r, "id", 901L);
            return r;
        });

        waitlistService.processPromotionsForAsset(ASSET_ID);

        ArgumentCaptor<TransactionDefinition> defCaptor = ArgumentCaptor.forClass(TransactionDefinition.class);
        verify(transactionManager, org.mockito.Mockito.atLeast(2)).getTransaction(defCaptor.capture());
        List<TransactionDefinition> defs = defCaptor.getAllValues();
        assertThat(defs.get(0).getPropagationBehavior())
                .as("peek transaction must use PROPAGATION_REQUIRES_NEW; see WaitlistService.<init>")
                .isEqualTo(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        assertThat(defs.get(0).isReadOnly())
                .as("peek transaction must be read-only; see WaitlistService.<init>")
                .isTrue();
        assertThat(defs.get(1).getPropagationBehavior())
                .as("promotion write step must use PROPAGATION_REQUIRES_NEW; see WaitlistService.<init>")
                .isEqualTo(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        assertThat(defs.get(1).isReadOnly())
                .as("promotion write step must not be read-only; see WaitlistService.<init>")
                .isFalse();
    }

    @Test
    @DisplayName(
            "processPromotionsForAsset expires past WAITING entries under asset lock when no future candidate exists")
    void processPromotionsForAsset_expiresPastOnlyEntriesUnderAssetLock() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry pastWaiting =
                new WaitlistEntry(ASSET_ID, USER_1_ID, now.minusHours(2), now.minusHours(1), now.minusDays(1));
        ReflectionTestUtils.setField(pastWaiting, "id", 11L);
        WaitlistEntry futureOccupied = new WaitlistEntry(ASSET_ID, USER_2_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(futureOccupied, "id", 12L);
        WaitlistEntry alreadyCancelledPast =
                new WaitlistEntry(ASSET_ID, USER_3_ID, now.minusHours(3), now.minusHours(2), now.minusDays(1));
        alreadyCancelledPast.cancel(now.minusHours(4));

        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(List.of(pastWaiting, futureOccupied));
        when(reservationRepository.existsOverlap(ASSET_ID, slotStart, slotEnd, ReservationService.NO_RESERVATION_ID))
                .thenReturn(true);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(List.of(pastWaiting, futureOccupied, alreadyCancelledPast));

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted)
                .as("EXPIRE_ONLY path must return 0 promoted; see WaitlistService.processPromotionsForAsset")
                .isZero();
        assertThat(pastWaiting.getStatus())
                .as("past WAITING entry must transition to EXPIRED; see WaitlistService.expirePastEntriesForAsset")
                .isEqualTo(WaitlistStatus.EXPIRED);
        assertThat(futureOccupied.getStatus())
                .as("future WAITING entry must stay WAITING; see WaitlistService.expirePastEntriesForAsset")
                .isEqualTo(WaitlistStatus.WAITING);
        verify(catalogApi).lockForBooking(ASSET_ID);
    }

    @Test
    @DisplayName(
            "processPromotionsForAsset preserves promoted count when asset retires or becomes unavailable on next loop")
    void processPromotionsForAsset_preservesPromotedCountWhenAssetRetiresOrStops() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry entry1 = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(entry1, "id", 21L);
        WaitlistEntry entry2 =
                new WaitlistEntry(ASSET_ID, USER_2_ID, slotEnd, slotEnd.plusHours(2), now.minusMinutes(5));
        ReflectionTestUtils.setField(entry2, "id", 22L);
        List<WaitlistEntry> queue = List.of(entry1, entry2);

        AssetSummary available = new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary retired = new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.RETIRED);
        // Peek 1 (AVAILABLE) -> write step 1 (AVAILABLE, promotes entry1) -> Peek 2 (RETIRED) -> expireRetired
        // (RETIRED)
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(available, available, retired, retired);
        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(reservationRepository.existsOverlap(eq(ASSET_ID), any(), any(), eq(ReservationService.NO_RESERVATION_ID)))
                .thenReturn(false);
        when(reservationHoldRepository.existsActiveOverlap(eq(ASSET_ID), any(), any(), any(), eq(null), any()))
                .thenReturn(false);
        when(reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                        USER_1_ID, ReservationStatus.ACTIVE_STATUSES))
                .thenReturn(0L);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            ReflectionTestUtils.setField(r, "id", 902L);
            return r;
        });

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted)
                .as("promoted count must be returned even when asset retires on next peek; "
                        + "see WaitlistService.processPromotionsForAsset")
                .isEqualTo(1);
        assertThat(entry2.getStatus())
                .as("remaining entry must be expired when asset retires; see WaitlistService.expireRetiredAssetEntries")
                .isEqualTo(WaitlistStatus.EXPIRED);
    }

    @Test
    @DisplayName("processPromotionsForAsset handles asset retiring or going under maintenance between peek and lock")
    void processPromotionsForAsset_handlesAssetStatusChangeBetweenPeekAndLock() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry entry = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(entry, "id", 31L);
        List<WaitlistEntry> queue = List.of(entry);

        AssetSummary available = new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.AVAILABLE);
        AssetSummary retired = new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.RETIRED);
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(available, retired);
        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(reservationRepository.existsOverlap(ASSET_ID, slotStart, slotEnd, ReservationService.NO_RESERVATION_ID))
                .thenReturn(false);
        when(reservationHoldRepository.existsActiveOverlap(
                        eq(ASSET_ID), eq(slotStart), eq(slotEnd), any(), eq(null), any()))
                .thenReturn(false);

        int promotedRetired = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promotedRetired)
                .as("asset retiring between peek and lock must promote 0; see WaitlistService.processNextPromotionStep")
                .isZero();
        assertThat(entry.getStatus())
                .as("waiting entry must be expired when asset becomes RETIRED under lock; "
                        + "see WaitlistService.processNextPromotionStep")
                .isEqualTo(WaitlistStatus.EXPIRED);

        // Now verify AVAILABLE -> UNDER_MAINTENANCE between peek and lock leaves entry WAITING and stops
        WaitlistEntry maintEntry = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(10));
        ReflectionTestUtils.setField(maintEntry, "id", 32L);
        AssetSummary maint = new AssetSummary(ASSET_ID, "Scope", "DS1054Z", 1L, 1L, AssetStatus.UNDER_MAINTENANCE);
        when(catalogApi.getAsset(ASSET_ID)).thenReturn(available, maint);
        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(List.of(maintEntry));

        int promotedMaint = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promotedMaint)
                .as(
                        "asset entering maintenance between peek and lock must stop; see WaitlistService.processNextPromotionStep")
                .isZero();
        assertThat(maintEntry.getStatus())
                .as("waiting entry must stay WAITING during maintenance; see WaitlistService.processNextPromotionStep")
                .isEqualTo(WaitlistStatus.WAITING);
    }

    @Test
    @DisplayName("processNextPromotionStep expires past entry encountered under lock and returns DONE when slot taken")
    void processPromotionsForAsset_expiresPastEntryUnderLockAndStopsWhenSlotTakenBetweenPeekAndLock() {
        LocalDateTime now = LocalDateTime.now(clock);
        WaitlistEntry pastEntry =
                new WaitlistEntry(ASSET_ID, USER_2_ID, now.minusHours(1), now.plusHours(1), now.minusDays(1));
        ReflectionTestUtils.setField(pastEntry, "id", 41L);
        WaitlistEntry futureEntry = new WaitlistEntry(ASSET_ID, USER_1_ID, slotStart, slotEnd, now.minusMinutes(5));
        ReflectionTestUtils.setField(futureEntry, "id", 42L);
        List<WaitlistEntry> queue = List.of(pastEntry, futureEntry);

        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        // Peek sees futureEntry free (false), then locked write step sees it occupied (true) -> returns DONE
        when(reservationRepository.existsOverlap(ASSET_ID, slotStart, slotEnd, ReservationService.NO_RESERVATION_ID))
                .thenReturn(false, true);
        when(reservationHoldRepository.existsActiveOverlap(
                        eq(ASSET_ID), eq(slotStart), eq(slotEnd), any(), eq(null), any()))
                .thenReturn(false);

        int promoted = waitlistService.processPromotionsForAsset(ASSET_ID);

        assertThat(promoted)
                .as(
                        "slot taken between peek and lock must stop with 0 promoted; see WaitlistService.processNextPromotionStep")
                .isZero();
        assertThat(pastEntry.getStatus())
                .as("past entry encountered during locked scan must be marked EXPIRED; "
                        + "see WaitlistService.processNextPromotionStep")
                .isEqualTo(WaitlistStatus.EXPIRED);
        assertThat(futureEntry.getStatus())
                .as("occupied future entry must remain WAITING; see WaitlistService.processNextPromotionStep")
                .isEqualTo(WaitlistStatus.WAITING);
    }

    @Test
    @DisplayName("processPromotionsForAsset stops after MAX_HEAD_CHANGE_RETRIES and preserves prior promotions")
    void processPromotionsForAsset_enforcesHeadChangeRetryLimitBoundary() {
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime s1Start = slotStart;
        LocalDateTime s1End = slotEnd;
        LocalDateTime s2Start = slotEnd;
        LocalDateTime s2End = slotEnd.plusHours(2);

        WaitlistEntry e1 = new WaitlistEntry(ASSET_ID, USER_1_ID, s1Start, s1End, now.minusMinutes(15));
        ReflectionTestUtils.setField(e1, "id", 51L);
        WaitlistEntry e2 = new WaitlistEntry(ASSET_ID, USER_2_ID, s2Start, s2End, now.minusMinutes(10));
        ReflectionTestUtils.setField(e2, "id", 52L);
        List<WaitlistEntry> queue = List.of(e1, e2);

        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queue);
        when(reservationHoldRepository.existsActiveOverlap(eq(ASSET_ID), any(), any(), any(), eq(null), any()))
                .thenReturn(false);
        when(userApi.findActiveRole(USER_1_ID)).thenReturn(Optional.of(Role.STUDENT));
        when(reservationRepository.countBookingSessionsByUserIdAndStatusIn(
                        any(), eq(ReservationStatus.ACTIVE_STATUSES)))
                .thenReturn(0L);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            ReflectionTestUtils.setField(r, "id", 905L);
            return r;
        });

        // Case A: exactly 10 head-change retries, then 11th iteration succeeds and promotes e1 (tests <= 10 boundary).
        int[] s1Call = {0};
        when(reservationRepository.existsOverlap(ASSET_ID, s1Start, s1End, ReservationService.NO_RESERVATION_ID))
                .thenAnswer(inv -> {
                    int call = ++s1Call[0];
                    // Calls 1..20 alternate: odd=peek (occupied -> picks e2), even=lock (free ->
                    // RETRY_FOR_EARLIER_HEAD)
                    if (call <= 20) {
                        return (call % 2 == 1);
                    }
                    // Call 21 (peek): free -> picks e1; Call 22 (lock): free -> promotes e1!
                    return false;
                });
        when(reservationRepository.existsOverlap(ASSET_ID, s2Start, s2End, ReservationService.NO_RESERVATION_ID))
                .thenReturn(false, false, false, false, false, false, false, false, false, false, true);

        int promotedAtBoundary = waitlistService.processPromotionsForAsset(ASSET_ID);
        assertThat(promotedAtBoundary)
                .as("10 consecutive head-change retries must still allow the 11th attempt to promote; "
                        + "see WaitlistService.processPromotionsForAsset")
                .isEqualTo(1);

        // Case B: promote e0 first, then trigger >10 consecutive head-change retries -> stops and returns 1 (not 0).
        WaitlistEntry e0 = new WaitlistEntry(ASSET_ID, USER_3_ID, s1Start, s1End, now.minusMinutes(20));
        ReflectionTestUtils.setField(e0, "id", 50L);
        WaitlistEntry e1b = new WaitlistEntry(ASSET_ID, USER_1_ID, s1Start, s1End, now.minusMinutes(15));
        ReflectionTestUtils.setField(e1b, "id", 53L);
        WaitlistEntry e2b = new WaitlistEntry(ASSET_ID, USER_2_ID, s2Start, s2End, now.minusMinutes(10));
        ReflectionTestUtils.setField(e2b, "id", 54L);
        List<WaitlistEntry> queueB = List.of(e0, e1b, e2b);
        when(waitlistEntryRepository.findByAssetIdAndStatusOrderByCreatedAtAscIdAsc(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queueB);
        when(waitlistEntryRepository.findByAssetIdAndStatusForUpdate(ASSET_ID, WaitlistStatus.WAITING))
                .thenReturn(queueB);
        when(userApi.findActiveRole(USER_3_ID)).thenReturn(Optional.of(Role.STUDENT));

        int[] s1CallB = {0};
        when(reservationRepository.existsOverlap(ASSET_ID, s1Start, s1End, ReservationService.NO_RESERVATION_ID))
                .thenAnswer(inv -> {
                    int call = ++s1CallB[0];
                    // First 2 calls promote e0; afterwards alternate peek=occupied / lock=free forever -> exceeds 10
                    if (call <= 2) {
                        return false;
                    }
                    return (call % 2 == 1);
                });
        when(reservationRepository.existsOverlap(ASSET_ID, s2Start, s2End, ReservationService.NO_RESERVATION_ID))
                .thenReturn(false);

        int promotedBeforeCap = waitlistService.processPromotionsForAsset(ASSET_ID);
        assertThat(promotedBeforeCap)
                .as("exceeding MAX_HEAD_CHANGE_RETRIES must stop the loop and return prior promotedCount; "
                        + "see WaitlistService.processPromotionsForAsset")
                .isEqualTo(1);
    }

    @Test
    @DisplayName("findAssetIdsWithWaitingEntries and expireStaleEntries delegate to WaitlistEntryRepository")
    void helperQueries_delegateToRepository() {
        LocalDateTime now = LocalDateTime.now(clock);
        when(waitlistEntryRepository.findDistinctAssetIdsByStatus(WaitlistStatus.WAITING))
                .thenReturn(List.of(10L, 20L));
        when(waitlistEntryRepository.expireOldEntries(now)).thenReturn(3);

        assertThat(waitlistService.findAssetIdsWithWaitingEntries())
                .as("findAssetIdsWithWaitingEntries must return distinct WAITING asset IDs; "
                        + "see WaitlistService.findAssetIdsWithWaitingEntries")
                .containsExactly(10L, 20L);
        assertThat(waitlistService.expireStaleEntries())
                .as("expireStaleEntries must return expired row count; see WaitlistService.expireStaleEntries")
                .isEqualTo(3);
    }
}
