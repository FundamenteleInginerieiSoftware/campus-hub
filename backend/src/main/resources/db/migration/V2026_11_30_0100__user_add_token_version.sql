-- A counter that a password change raises by 1. Login writes the current value into the token
-- ("ver" claim) and SecurityConfig accepts a token only while its "ver" still equals this column,
-- so a stolen token stops working at the change instead of after its 8 h lifetime.
-- DEFAULT 0 = existing users; tokens issued before this column existed have no "ver", which also
-- counts as 0, so nobody is logged out by the deploy.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
