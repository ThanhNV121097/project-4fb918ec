DROP INDEX IF EXISTS idx_bookings_user_id_starts_at;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS fk_bookings_user_id;

ALTER TABLE bookings DROP COLUMN IF EXISTS user_id;
