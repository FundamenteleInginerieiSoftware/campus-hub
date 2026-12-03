-- Idempotency timestamps for pre-pickup (~30 min) and pre-return (~15 min) reminders (#406).
ALTER TABLE reservations
    ADD COLUMN pickup_reminded_at TIMESTAMP,
    ADD COLUMN return_reminded_at TIMESTAMP;

CREATE INDEX idx_reservations_pickup_reminders
    ON reservations (start_time)
    WHERE status = 'CONFIRMED' AND pickup_reminded_at IS NULL;

CREATE INDEX idx_reservations_return_reminders
    ON reservations (end_time)
    WHERE status = 'CHECKED_OUT' AND return_reminded_at IS NULL;
