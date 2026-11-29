package com.campus.catalog.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.campus.common.error.ConflictException;
import java.sql.SQLException;
import java.util.Set;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

class CatalogPersistenceTest {

    private static final Set<String> CONSTRAINTS = CatalogPersistence.ASSET_SERIAL_CONSTRAINTS;

    @Test
    void returnsResultWhenSaveSucceeds() {
        String saved = CatalogPersistence.saveOrThrowConflict(
                () -> "ok", CONSTRAINTS, () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken"));

        assertThat(saved)
                .as("saveOrThrowConflict must return the saved value on success; see CatalogPersistence")
                .isEqualTo("ok");
    }

    @Test
    void mapsHibernateUniqueViolationWithExactAndSchemaPrefixedConstraintNames() {
        ConstraintViolationException exact =
                new ConstraintViolationException("dup", new SQLException("dup", "23505"), "assets_serial_number_key");
        ConstraintViolationException schemaPrefixed = new ConstraintViolationException(
                "dup", new SQLException("dup", "23505"), "  PUBLIC.UQ_ASSETS_SERIAL_NUMBER_LOWER  ");
        ConstraintViolationException leadingDot =
                new ConstraintViolationException("dup", new SQLException("dup", "23505"), ".assets_serial_number_key");

        for (ConstraintViolationException cause :
                new ConstraintViolationException[] {exact, schemaPrefixed, leadingDot}) {
            assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                            () -> {
                                throw new DataIntegrityViolationException("dup", cause);
                            },
                            CONSTRAINTS,
                            () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                    .as(
                            "PG 23505 on matching unique constraint must map to ConflictException; see CatalogPersistence.matchesConstraint")
                    .isInstanceOf(ConflictException.class)
                    .extracting(ex -> ((ConflictException) ex).getCode())
                    .isEqualTo("SERIAL_NUMBER_TAKEN");
        }
    }

    @Test
    void mapsHibernateUniqueViolationWhenConstraintNameIsNullOrExpectedSetIsEmptyOrNull() {
        ConstraintViolationException nullName =
                new ConstraintViolationException("dup", new SQLException("dup", "23505"), null);
        ConstraintViolationException anyName =
                new ConstraintViolationException("dup", new SQLException("dup", "23505"), "any_unique_key");

        assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                        () -> {
                            throw new DataIntegrityViolationException("dup", nullName);
                        },
                        CONSTRAINTS,
                        () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                .as(
                        "PG 23505 with null constraint name must map to ConflictException; see CatalogPersistence.isUniqueConstraintViolation")
                .isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                        () -> {
                            throw new DataIntegrityViolationException("dup", anyName);
                        },
                        Set.of(),
                        () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                .as("empty expected constraint set must match any 23505; see CatalogPersistence.matchesConstraint")
                .isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                        () -> {
                            throw new DataIntegrityViolationException("dup", anyName);
                        },
                        null,
                        () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                .as("null expected constraint set must match any 23505; see CatalogPersistence.matchesConstraint")
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void rethrowsWhenHibernateConstraintNameDoesNotMatchOrTrailingDotOrNon23505() {
        ConstraintViolationException wrongConstraint =
                new ConstraintViolationException("dup", new SQLException("dup", "23505"), "other_unique_key");
        ConstraintViolationException trailingDot =
                new ConstraintViolationException("dup", new SQLException("dup", "23505"), "assets_serial_number_key.");
        ConstraintViolationException fkViolation =
                new ConstraintViolationException("fk", new SQLException("fk", "23503"), "fk_assets_category");

        for (ConstraintViolationException cause :
                new ConstraintViolationException[] {wrongConstraint, trailingDot, fkViolation}) {
            assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                            () -> {
                                throw new DataIntegrityViolationException("err", cause);
                            },
                            CONSTRAINTS,
                            () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                    .as(
                            "non-matching constraint or non-23505 SQLState must rethrow DataIntegrityViolationException; see CatalogPersistence")
                    .isInstanceOf(DataIntegrityViolationException.class);
        }
    }

    @Test
    void handlesDirectSqlExceptionAndNoCause() {
        assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                        () -> {
                            throw new DataIntegrityViolationException("dup", new SQLException("dup", "23505"));
                        },
                        CONSTRAINTS,
                        () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                .as("direct SQLException with SQLState 23505 must map to ConflictException; see CatalogPersistence")
                .isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                        () -> {
                            throw new DataIntegrityViolationException("fk", new SQLException("fk", "23503"));
                        },
                        CONSTRAINTS,
                        () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                .as("direct SQLException with non-23505 SQLState must rethrow; see CatalogPersistence")
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> CatalogPersistence.saveOrThrowConflict(
                        () -> {
                            throw new DataIntegrityViolationException("generic error");
                        },
                        CONSTRAINTS,
                        () -> new ConflictException("SERIAL_NUMBER_TAKEN", "taken")))
                .as("DataIntegrityViolationException with no SQL cause must rethrow; see CatalogPersistence")
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
