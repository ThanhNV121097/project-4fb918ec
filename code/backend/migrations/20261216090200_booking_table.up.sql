-- Created empty. Customers fill it (the booking stories); nothing here inserts into it.

CREATE TABLE bookings (
  id text PRIMARY KEY DEFAULT ('bk-' || nextval('booking_number_seq')::text),
  reference text NOT NULL,
  customer text NOT NULL,
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  treatment text NOT NULL,
  minutes integer NOT NULL,
  therapist text NOT NULL,
  date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  price bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  placed_at timestamptz NOT NULL DEFAULT now(),
  position integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_bookings_reference UNIQUE (reference),
  CONSTRAINT fk_bookings_treatment FOREIGN KEY (treatment) REFERENCES treatments (id) ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_therapist FOREIGN KEY (therapist) REFERENCES therapists (id) ON DELETE RESTRICT,
  CONSTRAINT ck_bookings_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_bookings_reference_format CHECK (reference ~ '^ST-[0-9]{4,}$'),
  CONSTRAINT ck_bookings_customer_length CHECK (char_length(customer) <= 80 AND char_length(btrim(customer)) >= 1),
  CONSTRAINT ck_bookings_email_length CHECK (char_length(email) <= 254),
  CONSTRAINT ck_bookings_phone_length CHECK (char_length(phone) <= 30),
  CONSTRAINT ck_bookings_note_length CHECK (char_length(note) <= 300),
  CONSTRAINT ck_bookings_minutes CHECK (minutes IN (60, 90)),
  CONSTRAINT ck_bookings_times CHECK (end_time > start_time AND ends_at = starts_at + minutes * interval '1 minute'),
  CONSTRAINT ck_bookings_price CHECK (price >= 0),
  CONSTRAINT ck_bookings_status CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled', 'no_show')),
  CONSTRAINT ck_bookings_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_bookings_therapist_date_live ON bookings (therapist, date)
  WHERE status IN ('pending', 'confirmed', 'completed');
CREATE INDEX idx_bookings_starts_at ON bookings (starts_at);
CREATE INDEX idx_bookings_treatment ON bookings (treatment);
CREATE INDEX idx_bookings_updated_at ON bookings (updated_at DESC, id);

-- Two live bookings of one therapist may not overlap. Only when btree_gist exists
-- (the helpers migration may have been refused it).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist') THEN
    ALTER TABLE bookings ADD CONSTRAINT ex_bookings_therapist_no_overlap
      EXCLUDE USING gist (therapist WITH =, tstzrange(starts_at, ends_at) WITH &&)
      WHERE (status IN ('pending', 'confirmed', 'completed'));
  END IF;
END
$$;
