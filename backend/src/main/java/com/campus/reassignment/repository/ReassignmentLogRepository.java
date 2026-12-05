package com.campus.reassignment.repository;

import com.campus.reassignment.domain.ReassignmentLog;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.stereotype.Repository;

@Repository
public interface ReassignmentLogRepository
        extends JpaRepository<ReassignmentLog, Long>, JpaSpecificationExecutor<ReassignmentLog> {

    List<ReassignmentLog> findByIncidentId(Long incidentId);
}
