# ERD — Site data from the database (story 2, module `data`)

Engine: PostgreSQL 16. Requirements: DATA-001, DATA-004 (rules 2, 5, 6), DATA-005 (stored URL), DATA-009. Source of fields and limits: `code/frontend/src/data/schema.json` and the seed files `code/frontend/src/data/*.json` as they stand before this story deletes them.

This story **lays down the nine record tables** — `categories`, `treatments`, `therapists`, `reviews`, `plans`, `gallery`, `faqs`, `settings`, `bookings` — plus the database helpers they need (`fold_text`, `booking_number_seq`, the `btree_gist` extension), and **seeds eight of them**. `bookings` is created empty and gets no endpoint here (stories 5 and 6). `users` and `sessions` belong to story 3, which also adds `bookings.user_id` (§9, migration 5 of the project plan). This file is the story's own definition of what it creates; it extends the project-wide ERD (overview, enumerations, volumes, privacy) and contradicts none of it except where §1 says so.

## 1. Decisions made at this gate, and where they differ from what was written before

| # | Decision | Why / what it replaces |
|---|---|---|
| D1 | The seed holds the records **as the files hold them today**: 4 categories, **12** treatments, 6 therapists, 24 reviews, 3 plans, 9 gallery pictures, 8 questions, 1 settings record. | The project ERD's volume table says "14 treatments at launch"; the file has 12. The "14 treatments" of SC-10 and SC-37 are a **test fixture** (two extra rows inserted by the test), never seed data. |
| D2 | The treatments' hidden marker `_picture` (`"stand-in"`) is **not stored and not served**. | It is not a schema field, the management form ignores it (`OWN` in `components/admin/fields.tsx`), and no page reads it. A column for it would be a field nobody can edit or see. SC-2's comparison ignores keys the registry does not name. |
| D3 | `image_detail` is absent from every seeded treatment → seeded as `''`. `_invented` is **always served** (`[]` when none), on every collection that has it. | One shape, no null checks in the front end. |
| D4 | The `btree_gist` extension is created inside a `DO` block that swallows "not permitted / not available", and the no-overlap exclusion constraint on `bookings` is added only `IF` the extension exists. The `down` migration does **not** drop the extension. | The project ERD says Dev drops the constraint by hand if the database refuses the extension; a boot that fails on a shared database is worse than a missing backstop (the advisory-lock transaction of story 5 is the real rule). An extension we may not have created is not ours to drop. |
| D5 | `bookings.position` has `DEFAULT 0`. | Every other table's `position` is written by the owner's add (`max + 1`). Customers insert bookings (story 5) and there is no owner's order for them; a default keeps that insert free of a rule that means nothing there. |
| D6 | Every foreign key is named `fk_<table>_<column>` and every check `ck_<table>_<what>`. The API **derives the "which kind still uses it" of a 409 and the field of a 422 from the constraint name**. | `apikit.Classify` maps a check violation to a nameless 422 and a foreign-key violation (SQLSTATE `23503`) to 500; the handler layer needs the name to answer 409 `IN_USE` / 422 `UNKNOWN_REFERENCE` naming a field. |
| D7 | Picture URL columns are capped at 500 characters by a check; the API accepts only an empty value, a path starting with `/`, or an `http://` / `https://` address. | The project ERD left them unbounded. A stored `javascript:` URL would be rendered into an `<img src>`/`<a href>`. |
| D8 | The seed is **one `INSERT INTO <table> (<columns>) VALUES (…), (…)` statement per table, plain literals only**, in a migration of its own. | The front end's sitemap build (`vite.config.ts` `parseInserts`) reads treatment ids from it; it understands quoted strings, numbers, `true`/`false`, `NULL`, and keeps anything else (`ARRAY[…]`, a cast) as text. A `''` inside a string is the escape for `'`. |

## 2. Diagram

```mermaid
erDiagram
    CATEGORIES ||--o{ TREATMENTS : "kind of care of"
    TREATMENTS |o--o{ REVIEWS : "is about"
    TREATMENTS ||--o{ BOOKINGS : "is booked as"
    THERAPISTS ||--o{ BOOKINGS : "gives"
    CATEGORIES { text id PK }
    TREATMENTS { text id PK
      text category FK }
    THERAPISTS { text id PK
      textarray categories "ids, not an FK" }
    REVIEWS { text id PK
      text treatment FK "nullable" }
    PLANS { text id PK }
    GALLERY { text id PK }
    FAQS { text id PK }
    SETTINGS { text id PK "always spa" }
    BOOKINGS { text id PK
      text treatment FK
      text therapist FK }
```

Only keys are drawn; columns are in §4. `PLANS`, `GALLERY`, `FAQS`, `SETTINGS` are free-standing. `therapists.categories` holds category ids as a list and is checked by the application (§4.3).

## 3. Shared definitions

### 3.1 Columns every record table ends with

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `position` | `integer` | no | none (`0` on `bookings`, D5) | The owner's order. Seed: 0, 1, 2 … in the file's order. Add: `COALESCE(max(position) + 1, 0)` computed in the `INSERT` itself (DATA-001 AC-9). Not unique: two simultaneous adds may tie and `id` breaks it. |
| `source` | `text` | no | `'owner'` | The file's `_source` (`owner`, `assumed`). `CHECK (char_length(source) BETWEEN 1 AND 20)` — `ck_<table>_source_length`. |
| `created_at` | `timestamptz` | no | `now()` | Insert moment. Not served. |
| `updated_at` | `timestamptz` | no | `now()` | Seed: the file's own value (`2026-12-01T09:00:00+07:00`). Every write sets it to `now()` (DATA-004 rule 4). |
| `invented` | `text[]` | no | `'{}'` | The schema's hidden `_invented`. On every table **except** `categories` and `bookings`. |

Every table has `id text PRIMARY KEY` with `ck_<table>_id_format`: `id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80`. The server makes ids for new records (slug of the name, short random suffix when taken); `bookings.id` defaults to `'bk-' || nextval('booking_number_seq')`.

Every table has `idx_<table>_updated_at` on `(updated_at DESC, id)` — **the query it serves**: the management list's `sort=-updated_at` ("the record I just edited is first", DATA-002 AC-8), which is the owner's first view after every save. It is created in the same migration as the empty table, so plain `CREATE INDEX` is safe. The default order `(position, id)` needs no index on tables of ≤ 100 rows; `bookings` gets its own indexes (§4.9).

### 3.2 Field → column and type map (what the generic layer reads)

| Schema type | Column | Wire form |
|---|---|---|
| `text`, `longtext` | `text` (+ `max` → `CHECK (char_length(col) <= max)`) | string |
| `image`, `url` | `text NOT NULL DEFAULT ''` (+ D7 check) | string, `""` = none |
| `number` | `integer` / `smallint` | JSON integer |
| `price` | `bigint` (whole VND, no minor unit) | JSON integer |
| `bool` | `boolean` | `true` / `false` |
| `list` | `text[] NOT NULL DEFAULT '{}'` | array of strings |
| `ref:<c>` | `text` + FK to `<c>(id)` | the referenced id |
| a date written as text (`reviews.date`, `bookings.date`) | `date` | `YYYY-MM-DD` |
| a time written as text (`shift_start`, `shift_end`, `open`, `close`, `bookings.start`/`end`) | `time` | `HH:MM` |
| `updated_at` | `timestamptz` | RFC 3339 with the spa's offset, whole seconds |

Name exceptions (every other column has the field's name): `bookings.start` → `start_time`, `bookings.end` → `end_time`, `_invented` → `invented`, `_source` → `source`. `settings.open` / `settings.close` are legal column names; the generic layer quotes nothing and the tests prove it.

### 3.3 Helper objects (migration 1)

| Object | Definition | Serves |
|---|---|---|
| Extension `btree_gist` | `DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS btree_gist; EXCEPTION WHEN insufficient_privilege OR undefined_file OR feature_not_supported THEN RAISE NOTICE '…'; END $$;` (D4) | The `bookings` no-overlap backstop. |
| Function `fold_text(text) RETURNS text` | `LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE`: `translate(lower(normalize($1, NFC)), <from>, <to>)`. `<from>` / `<to>` are two literals of **equal length** listing, grouped: `a` ← `àáảãạ ăằắẳẵặ âầấẩẫậ` (17), `e` ← `èéẻẽẹ êềếểễệ` (11), `i` ← `ìíỉĩị` (5), `o` ← `òóỏõọ ôồốổỗộ ơờớởỡợ` (17), `u` ← `ùúủũụ ưừứửữự` (11), `y` ← `ỳýỷỹỵ` (5), `d` ← `đ` (1) — 67 characters, written without the spaces. `lower()` runs first so capitals and `Đ` need no entries. | `q=` search (DATA-002 AC-5): `goi dau` and `GỘI ĐẦU` both find "Gội đầu dưỡng sinh". `normalize(…, NFC)` is built into PG 13+ (UTF-8 database), so no Go dependency is needed to make a typed `ộ` and an `o` + two combining marks equal. A test asserts `char_length(<from>) = char_length(<to>)` and folds every letter of the Vietnamese alphabet. |
| Sequence `booking_number_seq` | `CREATE SEQUENCE booking_number_seq START WITH 1001 MINVALUE 1001;` | `bk-1001` / `ST-1001` (story 5). Created here because `bookings.id` defaults to it. |

## 4. Tables

Types are as in §3.2; `NN` = `NOT NULL`. Columns of §3.1 are on every table and not repeated. A check named `ck_<table>_<field>_length` is the schema's `max` (DATA-001 rule 3); `char_length` counts characters, the same unit the API counts.

### 4.1 `categories` — "Kinds of care"

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `name` | text | NN | | `ck_categories_name_length`: `char_length(btrim(name)) BETWEEN 1 AND 40` |
| `blurb` | text | NN | `''` | `ck_categories_blurb_length`: `<= 140` |

No FK (parent). Index: primary key only (4 rows, always read whole). **Lifecycle**: hard delete; refused with 409 `IN_USE` while a treatment names it (`fk_treatments_category` RESTRICT) or a therapist lists it (application check, §4.3).

### 4.2 `treatments`

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `category` | text | NN | | FK `fk_treatments_category` → `categories(id)` **ON DELETE RESTRICT**, ON UPDATE NO ACTION |
| `name` | text | NN | | `ck_treatments_name_length` `1–60` (trimmed) |
| `summary` | text | NN | `''` | `<= 110` |
| `image`, `image_back`, `image_detail` | text | NN | `''` | D7 (`ck_treatments_image_length` etc., `<= 500`) |
| `minutes` | integer | NN | | `ck_treatments_minutes`: `IN (60, 90)` |
| `price` | bigint | NN | | with `price_long`: `ck_treatments_price` `>= 0` |
| `minutes_long` | integer | NN | `0` | `0` = no longer version (the file's own contract) |
| `price_long` | bigint | NN | `0` | `ck_treatments_long`: `(minutes_long = 0 AND price_long = 0) OR (minutes_long IN (60, 90) AND minutes_long > minutes AND price_long > 0)` |
| `popular` | boolean | NN | `false` | |
| `tint` | smallint | NN | `0` | hidden field; never on a form |
| `status` | text | NN | `'draft'` | `ck_treatments_status`: `IN ('draft', 'live')` |
| `description` | text | NN | `''` | `<= 600` |
| `steps`, `herbs`, `good_for` | text[] | NN | `'{}'` | each entry of `steps` reads `Title: what happens` — a convention of the page, not a constraint |
| `aftercare` | text | NN | `''` | `<= 400` |

Index `idx_treatments_category_status (category, status)` — **query**: `/treatments?category=…&status=live`, the footer links, "More like this", and the FK check when a category is deleted. **Lifecycle**: hard delete, refused with 409 while a review (`fk_reviews_treatment`) or a booking (`fk_bookings_treatment`) refers to it; the owner sets `draft` instead. Nullable columns: none ("not set" and empty mean the same).

### 4.3 `therapists`

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `name` | text | NN | | `1–60` |
| `role` | text | NN | `''` | `<= 60` |
| `bio` | text | NN | `''` | `<= 400` |
| `joined` | smallint | **yes** | | `ck_therapists_joined`: `joined IS NULL OR joined BETWEEN 2000 AND 2100`. NULL = year not given (a `0` would be a sentinel). |
| `categories` | text[] | NN | `'{}'` | category ids; **not** a foreign key (Postgres cannot reference an array element) |
| `status` | text | NN | `'live'` | `ck_therapists_status`: `IN ('live', 'away')` |
| `days` | text[] | NN | `'{}'` | `ck_therapists_days`: `days <@ ARRAY['mon','tue','wed','thu','fri','sat','sun']::text[]` |
| `shift_start` | time | NN | `'09:00'` | |
| `shift_end` | time | NN | `'21:00'` | `ck_therapists_shift`: `shift_end > shift_start` |
| `days_off` | text[] | NN | `'{}'` | `ck_therapists_days_off_format`: `array_to_string(days_off, ',') ~ '^(\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})*)?$'`; the API also parses each as a real date |

Index: primary key only (6 rows); `therapists?categories=facial` is `categories && ARRAY['facial']` on 6 rows — a GIN index would cost more than it saves. **Application rules** (no database form exists): a write whose `categories` names an unknown category → 422 `UNKNOWN_REFERENCE` naming `categories`; deleting a category any therapist lists → 409 `IN_USE`, field `therapists`. **Lifecycle**: hard delete, refused while a booking refers to it (`fk_bookings_therapist`); a therapist who leaves is set to `away`.

### 4.4 `reviews`

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `name` | text | NN | | `1–40` |
| `treatment` | text | **yes** | | FK `fk_reviews_treatment` → `treatments(id)` **ON DELETE RESTRICT**. NULL = a review of the spa as a whole. |
| `rating` | smallint | NN | | `ck_reviews_rating`: `BETWEEN 1 AND 5` |
| `date` | date | NN | | no default: "today" comes from `bizclock` in the API, never the server clock |
| `body` | text | NN | | `1–320` |

Index `idx_reviews_treatment (treatment)` — **query**: "What guests say" on one treatment page, and the FK check on treatment delete. **Lifecycle**: hard delete.

### 4.5 `plans`

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `name` | text | NN | | `1–40` |
| `tagline` | text | NN | `''` | `<= 110` |
| `visits` | integer | NN | | `ck_plans_visits` `>= 1` |
| `minutes` | integer | NN | `60` | `ck_plans_minutes` `IN (60, 90)` |
| `price` | bigint | NN | | `ck_plans_price` `>= 0` |
| `valid_days` | integer | NN | `0` | `>= 0`; `0` = no limit (the single visit) |
| `perks` | text[] | NN | `'{}'` | |
| `best_for` | text | NN | `''` | `<= 110` |
| `featured` | boolean | NN | `false` | "Most chosen" |

Index: primary key only (3 rows). No order or purchase row exists: plans are bought at the spa. Hard delete.

### 4.6 `gallery`

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `image` | text | NN | | `ck_gallery_image`: `char_length(btrim(image)) > 0` (and D7's `<= 500`) |
| `caption` | text | NN | `''` | `<= 90` |
| `kind` | text | NN | `'treatment'` | `ck_gallery_kind`: `IN ('treatment', 'herbs', 'space')` |
| `featured` | boolean | NN | `false` | the first three by position make the home mosaic |

Index: primary key only (9 rows). Hard delete; the picture file stays (it may be shared).

### 4.7 `faqs` — "Questions"

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `question` | text | NN | | `1–120` |
| `answer` | text | NN | | `1–400` |

Index: primary key only. Hard delete.

### 4.8 `settings` — "Booking rules"

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `open` | time | NN | | |
| `close` | time | NN | | `ck_settings_hours`: `close > open` |
| `slot_step` | integer | NN | `30` | `BETWEEN 5 AND 240` |
| `buffer_minutes` | integer | NN | `15` | `BETWEEN 0 AND 240` |
| `lead_minutes` | integer | NN | `120` | `>= 0` |
| `days_ahead` | integer | NN | `30` | `BETWEEN 1 AND 365` |
| `cancel_hours` | integer | NN | `4` | `>= 0` |
| `auto_confirm` | boolean | NN | `true` | |

`ck_settings_singleton`: `id = 'spa'` — one row. The API answers 409 `SINGLETON` to a `POST` and to a `DELETE`. The row is read by the booking stories at every request, so an edit applies at the next one (DATA-009 rules 4–5). Index: primary key only.

### 4.9 `bookings` — created empty, no endpoint in this story

Definition as the project ERD §3.11, restated only for what this migration creates. Customers write it (story 5); the owner changes and deletes (story 5/6 wire the generic layer to it). **Never seeded** (DATA-001 rule 6, AC-8): no `INSERT INTO bookings` exists in any migration or non-test file under `code/backend/`.

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `id` | text | NN | `'bk-' \|\| nextval('booking_number_seq')` | PK; `ck_bookings_id_format` |
| `reference` | text | NN | | `uq_bookings_reference` unique; `ck_bookings_reference_format` `~ '^ST-[0-9]{4,}$'`. The booking function takes **one** `nextval` and builds `id` and `reference` from it. |
| `customer` | text | NN | | `ck_bookings_customer_length` `1–80` (trimmed). **Private.** |
| `email` | text | NN | `''` | `ck_bookings_email_length` `<= 254` (the schema's 120 applies to what the owner types, project ERD open question 1). **Private.** |
| `phone` | text | NN | `''` | `<= 30`. **Private.** |
| `note` | text | NN | `''` | `<= 300`. **Private.** |
| `treatment` | text | NN | | FK `fk_bookings_treatment` → `treatments(id)` **ON DELETE RESTRICT** |
| `minutes` | integer | NN | | `IN (60, 90)` |
| `therapist` | text | NN | | FK `fk_bookings_therapist` → `therapists(id)` **ON DELETE RESTRICT** |
| `date` | date | NN | | spa-local day |
| `start_time` | time | NN | | field `start` |
| `end_time` | time | NN | | field `end`; server-set |
| `starts_at`, `ends_at` | timestamptz | NN | | `ck_bookings_times`: `end_time > start_time AND ends_at = starts_at + minutes * interval '1 minute'` |
| `price` | bigint | NN | | `>= 0`; server-set; read-only afterwards |
| `status` | text | NN | `'pending'` | `ck_bookings_status`: `IN ('pending','confirmed','completed','cancelled','no_show')` |
| `placed_at` | timestamptz | NN | `now()` | the application sets it from `bizclock` |

No `invented` column. `user_id` is **not** here: story 3's migration adds it (`NOT NULL REFERENCES users(id) ON DELETE RESTRICT`) once `users` exists, guarded by an "is `bookings` empty" check — safe because nothing can insert before story 5.

Constraint `ex_bookings_therapist_no_overlap`: `EXCLUDE USING gist (therapist WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('pending','confirmed','completed'))`, added only when `btree_gist` exists (D4); a backstop to story 5's advisory-lock transaction (SQLSTATE `23P01` → 409 `TIME_TAKEN`).

| Index | Columns | Query it serves |
|---|---|---|
| `uq_bookings_reference` | `reference` | lookup by reference, uniqueness |
| `idx_bookings_therapist_date_live` | `(therapist, date) WHERE status IN ('pending','confirmed','completed')` | availability read and the no-clash check: live bookings of one therapist over a range of days |
| `idx_bookings_starts_at` | `starts_at` | Overview "Next bookings", the list sorted by day |
| `idx_bookings_treatment` | `treatment` | FK check on treatment delete, "Most booked treatments" |
| `idx_bookings_updated_at` | `(updated_at DESC, id)` | §3.1 |

`idx_bookings_user_id_starts_at` is story 3's. `bookings` is the only table that grows (≈ 1,000 a month at full load); the others stay under 100 rows, so no pagination index, partitioning or archiving is justified.

## 5. The seed

| Table | Rows | `position` | Notes |
|---|---|---|---|
| `categories` | 4 | 0–3: facial, body, hair, herbal | |
| `treatments` | 12 | file order: `signature-lotus-facial` … `herbal-steam-scrub` | `_picture` dropped (D2); `image_detail` = `''`; `source` = `assumed` |
| `therapists` | 6 | file order: `lan-anh` … `ngoc-mai` | `joined` set for all six; `days_off` e.g. `{2026-12-24}` |
| `reviews` | 24 | file order | every `treatment` names a seeded treatment |
| `plans` | 3 | `single-visit`, `care-set-3`, `care-set-6` | |
| `gallery` | 9 | file order | `invented = {caption}` |
| `faqs` | 8 | file order | |
| `settings` | 1 | 0 | id `spa`; `invented = {slot_step, buffer_minutes, lead_minutes, days_ahead, cancel_hours, auto_confirm}` |
| `bookings` | **0** | | never seeded |

Rules for the file (`…_seed_catalog.up.sql`):

- One statement per table, in dependency order: `categories`, `treatments`, `therapists`, `reviews`, `plans`, `gallery`, `faqs`, `settings`. D8's format. Columns named explicitly, never `INSERT … SELECT`.
- `updated_at` is the file's value as a literal with its offset (`'2026-12-01T09:00:00+07:00'`); `created_at` takes `now()`. `source` from `_source`, `invented` from `_invented` (`ARRAY[]::text[]` when none).
- Every statement ends `ON CONFLICT (id) DO NOTHING`.
- Text is copied byte for byte (Vietnamese letters, curly apostrophes untouched); a single quote is doubled (`grandmother''s`, `doctor''s`). Prices are the file's integers.
- The seed is written once, by a throwaway script that is **not committed**, from the eight JSON files. Before the front end deletes them, Dev copies the same eight files to `code/backend/internal/records/testdata/seed/` so SC-2, SC-3, SC-4 and SC-6 can compare the migrated rows with the originals field by field. `bookings.json` is **not** copied anywhere in this story: stories 5 and 6 write their fixtures as literals in a `_test.go` file (a file named after a booking collection under `code/backend/` is refused by `open_pr`).

**Idempotent on restart (SC-7).** Two layers: `internal/migrate` records each file in `schema_migrations` and never runs it twice, so rows the owner has since edited, added or deleted are never touched or resurrected; and `ON CONFLICT (id) DO NOTHING` makes a hand-replayed file harmless.

## 6. Access patterns

| # | Pattern | Index / plan |
|---|---|---|
| 1 | Page of any catalogue table, filtered, searched (`strpos(fold_text(haystack), fold_text($n)) > 0`), sorted | Sequential scan of ≤ 100 rows; the count is one `SELECT count(*)` with the same `WHERE`, so `total` counts every match |
| 2 | Default order | `ORDER BY position, id` — scan + sort of ≤ 100 rows |
| 3 | `sort=-updated_at` | `idx_<table>_updated_at` |
| 4 | One record by id | primary key |
| 5 | Treatments of a kind that are bookable | `idx_treatments_category_status` |
| 6 | Reviews of one treatment | `idx_reviews_treatment` |
| 7 | Does anything use this category / treatment / therapist? (delete) | `fk_*` constraint itself (SQLSTATE 23503, name → kind); `therapists.categories` by `$1 = ANY(categories)` on 6 rows |
| 8 | Next `position` | `COALESCE(max(position) + 1, 0)` inside the `INSERT`: ≤ 100 rows (≤ 12,000 on `bookings`, which does not use it) |

## 7. Migration plan

Files are `code/backend/migrations/<timestamp>_<name>.{up,down}.sql`, applied in filename order by `internal/migrate`, one transaction per file. The timestamps below are fixed so later stories (3: `…091000_accounts`, `…091100_bookings_user`) sort after them. No file here uses `CONCURRENTLY`: every table is created in the same file as its indexes, empty, so plain `CREATE INDEX` is safe.

| # | File | Forward | Backward | Safe on a populated table |
|---|---|---|---|---|
| 1 | `20261216090000_helpers` | `btree_gist` (guarded, D4); `fold_text`; `booking_number_seq` | `DROP SEQUENCE booking_number_seq; DROP FUNCTION fold_text(text)`. The extension stays (D4). | Forward: additive, safe. Backward: refuses if a later file's table still defaults to the sequence — run it after the later `down` files. |
| 2 | `20261216090100_catalog` | `categories`, `treatments`, `therapists`, `reviews`, `plans`, `gallery`, `faqs`, `settings` — every constraint, FK and index of §4 | `DROP TABLE` in reverse order: `settings`, `faqs`, `gallery`, `plans`, `reviews`, `therapists`, `treatments`, `categories` | Forward: new tables, safe. Backward: destroys the owner's data in those tables — a rollback of this story is a deliberate loss of every record the owner has entered; take a dump first. |
| 3 | `20261216090200_booking_table` | `bookings` (§4.9), its indexes, and the guarded exclusion constraint | `DROP TABLE bookings` | Forward: new table, safe. Backward: loses bookings if story 5 has run; refuse to run it with rows (`DO` block raising an exception when `bookings` is not empty). The file name avoids the collection's own name, because `open_pr` refuses a file under `code/backend/` named after a collection visitors fill. |
| 4 | `20261216090300_seed_catalog` | §5, `INSERT … ON CONFLICT (id) DO NOTHING` | `DELETE FROM <table> WHERE id IN (<exactly the seeded ids>)` in the reverse order of the seed (`reviews`, `plans`, `gallery`, `faqs`, `settings`, `therapists`, `treatments`, `categories`) | Forward: runs once; safe on a populated table (`DO NOTHING`). Backward: deletes only seeded ids, so owner-added records stay; a seeded treatment or therapist with a booking raises the RESTRICT error — expected, and the owner's choice to resolve. |

Rollback order for the whole story is 4 → 3 → 2 → 1. Nothing here is irreversible; the one lossy step is stated in row 2.

## 8. Integrity, privacy and security

- **The database refuses**: every `max` of the schema (SC-5: 61 characters rejected, 60 accepted), every enumeration, every `ref:` (RESTRICT), the single settings row, valid hours, ratings, and the shape of days off.
- **The application checks** (handler layer, before any SQL — services file): roles and check order, closed sets, ranges, `therapists.categories` and `days_off` contents, the treatment's `minutes_long` / `price_long` pair, the 500-character URL cap and its allowed shapes, the singleton rule for `settings`.
- **Personal data in this story's tables**: none, except `bookings.customer`, `email`, `phone`, `note`, which are created here, **marked private** in the registry (`Private` flag, from `schema.json`'s `"private": true`) and reachable by **no** endpoint until stories 5 and 6 add the scoped ones. The eight public collections hold no personal data (reviews carry a first name the owner typed).
- **Secrets**: none. SQL always uses `$n` parameters; column and table names come only from the registry, never from a request.
- **Row-level access**: none in Postgres (one application role); enforcement is in the handlers.

## 9. Hand-offs to the other stories

| To | What this story leaves them |
|---|---|
| Story 3 | `bookings` without `user_id`; the `principal.Authenticator` seam (services file §3.2) to implement; table `users` is theirs |
| Story 5 | `bookings`, `booking_number_seq`, `fk_bookings_*`, `ex_bookings_therapist_no_overlap` (if the extension exists), the registry (`Collection` type) to which they add the `bookings` entry with its `Private` fields |
| Story 6 | `idx_bookings_*` and the registry's `Scope` hook (services file §3.3) |
| Story 7 | nothing new; reads `therapists`, `settings` through the generic read |
