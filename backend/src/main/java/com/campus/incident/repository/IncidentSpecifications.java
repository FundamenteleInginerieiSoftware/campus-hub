package com.campus.incident.repository;

import com.campus.incident.domain.IncidentReport;
import com.campus.incident.domain.IncidentReport.IncidentSeverity;
import com.campus.incident.domain.IncidentReport.IncidentStatus;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Predicate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.data.jpa.domain.Specification;

/** Filters and the "most urgent first" order of the admin incident queue. */
public final class IncidentSpecifications {

    private IncidentSpecifications() {}

    /**
     * Admin queue filters, both optional. Built as Criteria predicates instead of one JPQL query with
     * "(:param is null or ...)", which fails on PostgreSQL when a null parameter has no SQL type (AGENTS §5).
     */
    public static Specification<IncidentReport> adminQueue(IncidentStatus status, Long reporterId) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (reporterId != null) {
                predicates.add(cb.equal(root.get("reportedById"), reporterId));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    /**
     * 5 Dec critique F16: the work still to do comes CRITICAL, HIGH, MEDIUM, LOW, and inside one severity
     * the report that has waited longest first. Severity is stored as text, so its alphabetical order
     * (CRITICAL, HIGH, LOW, MEDIUM) is wrong: a CASE gives each value its rank.
     *
     * <p>Spring Data runs the same specification for the page count too; an ORDER BY there is useless, so
     * it is only added to the query that loads the rows (the count query returns a Long). Spring Data adds
     * no ORDER BY of its own here, because the service passes an unsorted page request.
     */
    public static Specification<IncidentReport> mostUrgentFirst() {
        return (root, query, cb) -> {
            if (query != null && !Long.class.equals(query.getResultType())) {
                Expression<Integer> rank = cb.<Integer>selectCase()
                        .when(cb.equal(root.get("severity"), IncidentSeverity.CRITICAL), 0)
                        .when(cb.equal(root.get("severity"), IncidentSeverity.HIGH), 1)
                        .when(cb.equal(root.get("severity"), IncidentSeverity.MEDIUM), 2)
                        .otherwise(3);
                // createdAt has whole seconds only, so the id breaks ties (#108 review).
                query.orderBy(cb.asc(rank), cb.asc(root.get("createdAt")), cb.asc(root.get("id")));
            }
            return null;
        };
    }
}
