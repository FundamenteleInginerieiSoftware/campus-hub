package com.campus.project.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.campus.catalog.api.CatalogApi;
import com.campus.common.error.ConflictException;
import com.campus.reservation.api.ReservationApi;
import java.lang.reflect.Method;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.interceptor.TransactionAttributeSource;

/**
 * Guards against the Hibernate L1-cache stale-read race on {@code POST /api/v1/projects/{slug}/reserve}:
 * {@code pickUnits()} preloads {@code Asset} rows via {@code CatalogApi.findAvailableByModel}. If
 * {@code reserve()} opened an outer {@code @Transactional}, {@code ReservationApi.bookBundle} would
 * join the same persistence context and {@code isBookable()} would read the cached {@code AVAILABLE}
 * status even after another transaction retired or broke the asset.
 *
 * <p>Shares the default {@code @SpringBootTest} context (no {@code @MockitoBean}, no extra Hikari pool).
 */
@SpringBootTest
class ProjectReservationFreshReadIT {

    @Autowired
    TransactionAttributeSource transactionAttributeSource;

    @Autowired
    CatalogApi catalogApi;

    @Autowired
    ReservationApi reservationApi;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Autowired
    Clock clock;

    @Test
    void reserveRunsWithoutOuterTransactionSoBookBundleRejectsConcurrentlyRetiredAsset() throws Exception {
        Method reserve = ProjectReservationService.class.getMethod(
                "reserve", String.class, LocalDateTime.class, LocalDateTime.class);
        assertThat(transactionAttributeSource.getTransactionAttribute(reserve, ProjectReservationService.class))
                .as("ProjectReservationService.reserve must NOT be @Transactional, otherwise pickUnits() "
                        + "preloads Asset into the L1 cache and bookBundle() reads stale AVAILABLE status; "
                        + "see ProjectReservationService.reserve")
                .isNull();

        String suffix = UUID.randomUUID().toString();
        Long userId = jdbcTemplate.queryForObject("""
                INSERT INTO users (email, password_hash, full_name, role, enabled, created_at)
                VALUES (?, '{noop}x', 'Fresh Project Student', 'STUDENT', true, NOW())
                RETURNING id
                """, Long.class, "proj-fresh-" + suffix + "@campus.test");
        Long categoryId = jdbcTemplate.queryForObject("""
                INSERT INTO categories (name) VALUES (?) RETURNING id
                """, Long.class, "Fresh Cat " + suffix);
        Long labRoomId = jdbcTemplate.queryForObject(
                """
                INSERT INTO lab_rooms (code, name) VALUES (?, 'Fresh Lab') RETURNING id
                """, Long.class, "FR-" + suffix.substring(0, 8).toUpperCase());
        Long assetId = jdbcTemplate.queryForObject("""
                INSERT INTO assets (name, model, serial_number, status, category_id, lab_room_id, created_at, updated_at)
                VALUES ('Fresh Fluke', 'Fluke 115', ?, 'AVAILABLE', ?, ?, NOW(), NOW())
                RETURNING id
                """, Long.class, "SN-FRESH-" + suffix, categoryId, labRoomId);

        LocalDate bookingDay = LocalDateTime.now(clock).toLocalDate().plusDays(1);
        while (bookingDay.getDayOfWeek() == DayOfWeek.SATURDAY || bookingDay.getDayOfWeek() == DayOfWeek.SUNDAY) {
            bookingDay = bookingDay.plusDays(1);
        }
        LocalDateTime start = bookingDay.atTime(10, 0);
        LocalDateTime end = bookingDay.atTime(12, 0);

        try {
            // Step 1: advisory lookup runs in its own read-only transaction (closes its EntityManager).
            assertThat(catalogApi.findAvailableByModel("Fluke 115", null))
                    .as("setup: Fluke 115 must be returned before concurrent retirement")
                    .anyMatch(a -> a.id().equals(assetId));

            // Step 2: another transaction retires the asset before bookBundle acquires its row lock.
            jdbcTemplate.update("UPDATE assets SET status = 'RETIRED' WHERE id = ?", assetId);

            // Step 3: bookBundle starts a fresh transaction and must see RETIRED, not a stale L1 cache hit.
            assertThatThrownBy(() -> reservationApi.bookBundle(userId, List.of(assetId), start, end))
                    .as("bookBundle must reject an asset retired after pickUnits() loaded it; "
                            + "see ProjectReservationService.reserve")
                    .isInstanceOf(ConflictException.class)
                    .extracting("code")
                    .isEqualTo("ASSET_NOT_BOOKABLE");
        } finally {
            jdbcTemplate.update("DELETE FROM reservations WHERE user_id = ?", userId);
            jdbcTemplate.update("DELETE FROM assets WHERE id = ?", assetId);
            jdbcTemplate.update("DELETE FROM lab_rooms WHERE id = ?", labRoomId);
            jdbcTemplate.update("DELETE FROM categories WHERE id = ?", categoryId);
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", userId);
        }
    }
}
