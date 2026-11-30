-- Existing users get TRUE, so nobody loses the e-mails they get today (#408).
ALTER TABLE users ADD COLUMN email_notifications BOOLEAN NOT NULL DEFAULT TRUE;
