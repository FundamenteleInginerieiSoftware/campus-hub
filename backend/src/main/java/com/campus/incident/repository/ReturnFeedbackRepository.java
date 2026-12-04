package com.campus.incident.repository;

import com.campus.incident.domain.ReturnFeedback;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReturnFeedbackRepository extends JpaRepository<ReturnFeedback, Long> {

    boolean existsByReservationId(Long reservationId);

    /** The bookings this student already answered, so the prompt is not shown for them again. */
    @Query("SELECT f.reservationId FROM ReturnFeedback f WHERE f.userId = :userId")
    List<Long> findReservationIdsByUserId(@Param("userId") Long userId);

    /** Thumbs-down answers in the reliability window (uses the partial index on created_at). */
    List<ReturnFeedback> findByOkFalseAndCreatedAtGreaterThanEqual(LocalDateTime since);
}
