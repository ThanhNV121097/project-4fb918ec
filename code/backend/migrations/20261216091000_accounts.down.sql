-- Rolls back every account and session, the owner's included; the owner is
-- recreated from ADMIN_* at the next start.
DROP TABLE sessions;
DROP TABLE users;
