-- Whose booking it is. Story 3 could not add this: the bookings table was not
-- on its branch yet. The customer's own list, the by-id read and the hourly
-- limit all match on it, never on the email, which is only a snapshot.
--
-- Nothing could write a booking before this story, so the table is empty and
-- the plain index and SET NOT NULL below lock nothing that matters. The
-- backfill is there only so a table that somehow holds rows is matched to its
-- account by email before the column is made mandatory.
ALTER TABLE bookings ADD COLUMN user_id uuid;

UPDATE bookings b SET user_id = u.id FROM users u WHERE u.email = lower(b.email);

ALTER TABLE bookings ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE bookings ADD CONSTRAINT fk_bookings_user_id
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT;

CREATE INDEX idx_bookings_user_id_starts_at ON bookings (user_id, starts_at DESC);
