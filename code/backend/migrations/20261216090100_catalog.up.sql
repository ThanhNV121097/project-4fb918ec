-- The eight collections the owner edits. Every table ends with the same four
-- columns: position (the owner's order), source, created_at, updated_at.

CREATE TABLE categories (
  id text PRIMARY KEY,
  name text NOT NULL,
  blurb text NOT NULL DEFAULT '',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_categories_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_categories_name_length CHECK (char_length(name) <= 40 AND char_length(btrim(name)) >= 1),
  CONSTRAINT ck_categories_blurb_length CHECK (char_length(blurb) <= 140),
  CONSTRAINT ck_categories_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_categories_updated_at ON categories (updated_at DESC, id);

CREATE TABLE treatments (
  id text PRIMARY KEY,
  category text NOT NULL,
  name text NOT NULL,
  summary text NOT NULL DEFAULT '',
  image text NOT NULL DEFAULT '',
  image_back text NOT NULL DEFAULT '',
  image_detail text NOT NULL DEFAULT '',
  minutes integer NOT NULL,
  price bigint NOT NULL,
  minutes_long integer NOT NULL DEFAULT 0,
  price_long bigint NOT NULL DEFAULT 0,
  popular boolean NOT NULL DEFAULT false,
  tint smallint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  description text NOT NULL DEFAULT '',
  steps text[] NOT NULL DEFAULT '{}',
  herbs text[] NOT NULL DEFAULT '{}',
  good_for text[] NOT NULL DEFAULT '{}',
  aftercare text NOT NULL DEFAULT '',
  invented text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_treatments_category FOREIGN KEY (category) REFERENCES categories (id) ON DELETE RESTRICT,
  CONSTRAINT ck_treatments_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_treatments_name_length CHECK (char_length(name) <= 60 AND char_length(btrim(name)) >= 1),
  CONSTRAINT ck_treatments_summary_length CHECK (char_length(summary) <= 110),
  CONSTRAINT ck_treatments_description_length CHECK (char_length(description) <= 600),
  CONSTRAINT ck_treatments_aftercare_length CHECK (char_length(aftercare) <= 400),
  CONSTRAINT ck_treatments_image_length CHECK (char_length(image) <= 500 AND char_length(image_back) <= 500 AND char_length(image_detail) <= 500),
  CONSTRAINT ck_treatments_minutes CHECK (minutes IN (60, 90)),
  CONSTRAINT ck_treatments_price CHECK (price >= 0 AND price_long >= 0),
  CONSTRAINT ck_treatments_long CHECK (
    (minutes_long = 0 AND price_long = 0)
    OR (minutes_long IN (60, 90) AND minutes_long > minutes AND price_long > 0)),
  CONSTRAINT ck_treatments_status CHECK (status IN ('draft', 'live')),
  CONSTRAINT ck_treatments_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_treatments_updated_at ON treatments (updated_at DESC, id);
CREATE INDEX idx_treatments_category_status ON treatments (category, status);

CREATE TABLE therapists (
  id text PRIMARY KEY,
  name text NOT NULL,
  role text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  joined smallint,
  categories text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'live',
  days text[] NOT NULL DEFAULT '{}',
  shift_start time NOT NULL DEFAULT '09:00',
  shift_end time NOT NULL DEFAULT '21:00',
  days_off text[] NOT NULL DEFAULT '{}',
  invented text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_therapists_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_therapists_name_length CHECK (char_length(name) <= 60 AND char_length(btrim(name)) >= 1),
  CONSTRAINT ck_therapists_role_length CHECK (char_length(role) <= 60),
  CONSTRAINT ck_therapists_bio_length CHECK (char_length(bio) <= 400),
  CONSTRAINT ck_therapists_joined CHECK (joined IS NULL OR joined BETWEEN 2000 AND 2100),
  CONSTRAINT ck_therapists_status CHECK (status IN ('live', 'away')),
  CONSTRAINT ck_therapists_days CHECK (days <@ ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']::text[]),
  CONSTRAINT ck_therapists_shift CHECK (shift_end > shift_start),
  CONSTRAINT ck_therapists_days_off_format CHECK (
    array_to_string(days_off, ',') ~ '^(\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})*)?$'),
  CONSTRAINT ck_therapists_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_therapists_updated_at ON therapists (updated_at DESC, id);

CREATE TABLE reviews (
  id text PRIMARY KEY,
  name text NOT NULL,
  treatment text,
  rating smallint NOT NULL,
  date date NOT NULL,
  body text NOT NULL,
  invented text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_reviews_treatment FOREIGN KEY (treatment) REFERENCES treatments (id) ON DELETE RESTRICT,
  CONSTRAINT ck_reviews_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_reviews_name_length CHECK (char_length(name) <= 40 AND char_length(btrim(name)) >= 1),
  CONSTRAINT ck_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT ck_reviews_body_length CHECK (char_length(body) <= 320 AND char_length(btrim(body)) >= 1),
  CONSTRAINT ck_reviews_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_reviews_updated_at ON reviews (updated_at DESC, id);
CREATE INDEX idx_reviews_treatment ON reviews (treatment);

CREATE TABLE plans (
  id text PRIMARY KEY,
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  visits integer NOT NULL,
  minutes integer NOT NULL DEFAULT 60,
  price bigint NOT NULL,
  valid_days integer NOT NULL DEFAULT 0,
  perks text[] NOT NULL DEFAULT '{}',
  best_for text NOT NULL DEFAULT '',
  featured boolean NOT NULL DEFAULT false,
  invented text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_plans_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_plans_name_length CHECK (char_length(name) <= 40 AND char_length(btrim(name)) >= 1),
  CONSTRAINT ck_plans_tagline_length CHECK (char_length(tagline) <= 110),
  CONSTRAINT ck_plans_best_for_length CHECK (char_length(best_for) <= 110),
  CONSTRAINT ck_plans_visits CHECK (visits >= 1),
  CONSTRAINT ck_plans_minutes CHECK (minutes IN (60, 90)),
  CONSTRAINT ck_plans_price CHECK (price >= 0),
  CONSTRAINT ck_plans_valid_days CHECK (valid_days >= 0),
  CONSTRAINT ck_plans_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_plans_updated_at ON plans (updated_at DESC, id);

CREATE TABLE gallery (
  id text PRIMARY KEY,
  image text NOT NULL,
  caption text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'treatment',
  featured boolean NOT NULL DEFAULT false,
  invented text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_gallery_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_gallery_image CHECK (char_length(btrim(image)) > 0 AND char_length(image) <= 500),
  CONSTRAINT ck_gallery_caption_length CHECK (char_length(caption) <= 90),
  CONSTRAINT ck_gallery_kind CHECK (kind IN ('treatment', 'herbs', 'space')),
  CONSTRAINT ck_gallery_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_gallery_updated_at ON gallery (updated_at DESC, id);

CREATE TABLE faqs (
  id text PRIMARY KEY,
  question text NOT NULL,
  answer text NOT NULL,
  invented text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_faqs_id_format CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80),
  CONSTRAINT ck_faqs_question_length CHECK (char_length(question) <= 120 AND char_length(btrim(question)) >= 1),
  CONSTRAINT ck_faqs_answer_length CHECK (char_length(answer) <= 400 AND char_length(btrim(answer)) >= 1),
  CONSTRAINT ck_faqs_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_faqs_updated_at ON faqs (updated_at DESC, id);

CREATE TABLE settings (
  id text PRIMARY KEY,
  open time NOT NULL,
  close time NOT NULL,
  slot_step integer NOT NULL DEFAULT 30,
  buffer_minutes integer NOT NULL DEFAULT 15,
  lead_minutes integer NOT NULL DEFAULT 120,
  days_ahead integer NOT NULL DEFAULT 30,
  cancel_hours integer NOT NULL DEFAULT 4,
  auto_confirm boolean NOT NULL DEFAULT true,
  invented text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL,
  source text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_settings_singleton CHECK (id = 'spa'),
  CONSTRAINT ck_settings_hours CHECK (close > open),
  CONSTRAINT ck_settings_slot_step CHECK (slot_step BETWEEN 5 AND 240),
  CONSTRAINT ck_settings_buffer CHECK (buffer_minutes BETWEEN 0 AND 240),
  CONSTRAINT ck_settings_lead CHECK (lead_minutes >= 0),
  CONSTRAINT ck_settings_days_ahead CHECK (days_ahead BETWEEN 1 AND 365),
  CONSTRAINT ck_settings_cancel_hours CHECK (cancel_hours >= 0),
  CONSTRAINT ck_settings_source_length CHECK (char_length(source) BETWEEN 1 AND 20)
);
CREATE INDEX idx_settings_updated_at ON settings (updated_at DESC, id);
