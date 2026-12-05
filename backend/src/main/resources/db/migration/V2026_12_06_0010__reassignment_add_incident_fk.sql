-- Add missing foreign key constraint from reassignment_log.incident_id to incident_reports(id)
-- (incident_id became nullable in V2026_11_19_1245 for RETIRED asset triggers, while INCIDENT rows reference incident_reports).
ALTER TABLE reassignment_log
    ADD CONSTRAINT fk_reassignment_log_incident
        FOREIGN KEY (incident_id) REFERENCES incident_reports (id);
