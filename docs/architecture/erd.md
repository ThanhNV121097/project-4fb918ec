# Database Design (ERD) — Sen Trắng Spa

Engine: PostgreSQL 16
Last updated: 2026-12-16
Source requirements: `docs/auth/SRS.md`, `docs/booking/SRS.md`, `docs/data/SRS.md`, `docs/site/SRS.md`; field list and limits from `code/frontend/src/data/schema.json`; foundation from `docs/architecture/overview.md`.

## 1. Overview

The schema stores two kinds of thing. **Accounts**: `users` (customers and admins, one table, a `role` column) and `sessions` (hashed cookie tokens). **Records**: the nine collections the design was drawn around — `categories`, `treatments`, `therapists`, `reviews`, `plans`, `gallery`, `faqs`, `settings` and `bookings` — one table each, one column per field `schema.json` names, served by one generic schema-driven list/get/write layer. The aggregate roots are `treatments` (the menu), `therapists` (the people and their working week) and `bookings` (the only table that grows with use, and the only one that touches an account).

Deliberately kept out of the database: the contact-form messages (they go to Agent Team, SITE-011), payments (nothing is paid online), the confirmation email (AFTER LAUNCH), uploaded pictures (files under `UPLOAD_DIR` / `STORAGE_URL`; a picture field holds a URL as text), rate-limit counters (in memory, `internal/ratelimit`), and the words and palette of the site (`content.json`, `theme.css`).

Decisions that shape everything below:

| Decision | Reason |
|---|---|
| Record ids are **text keys** (slugs such as `signature-lotus-facial`, `lan-anh`, `bk-1001`); `users` and `sessions` use **uuid**. | DATA-001 says "the record's id is its text key"; the design, sitemap and URLs already use slugs. Users are never in a URL, so a uuid fits. This is the one place the "pick one key style" convention is split, and it is split on purpose. |
| **Column name = schema field name**, with five exceptions listed in §3.0. | The generic layer maps a field to a column with no table of exceptions to maintain; DATA-002 AC-13 needs the API to keep the files' names. |
| Money is `bigint` whole **VND** (no minor unit exists in dong). | Convention allows integer minor units; VND has none. |
| Spa-local calendar values use native `date` / `time`; instants use `timestamptz` (UTC). | The database refuses `25:99` and `2026-02-30` by itself; the API formats them back to `YYYY-MM-DD` / `HH:MM` so field names and shapes stay as in the files. |
| Fixed lists of text (`steps`, `herbs`, `categories`, `days` …) are `text[]`, not child tables. | The schema's type is `list` of text and the generic layer treats them so; none has its own identity or lifecycle. One exception is called out in §3.5 (therapist `categories`). |
| No soft delete anywhere. | DATA-003 scope excludes it ("soft delete — not drawn"); a cancelled booking is a status, not a deletion. |

## 2. Diagram

```mermaid
erDiagram
    CATEGORIES ||--o{ TREATMENTS : "kind of care of"
    TREATMENTS |o--o{ REVIEWS : "is about"
    TREATMENTS ||--o{ BOOKINGS : "is booked as"
    THERAPISTS ||--o{ BOOKINGS : "gives"
    USERS ||--o{ BOOKINGS : "makes"
    USERS ||--o{ SESSIONS : "signs in with"

    USERS {
        uuid id PK
        text email UK
        text name
        text phone
        text role
        text password_hash
        timestamptz created_at
        timestamptz updated_at
    }
    SESSIONS {
        uuid id PK
        uuid user_id FK
        bytea token_hash UK
        timestamptz expires_at
        timestamptz created_at
    }
    CATEGORIES {
        text id PK
        text name
        text blurb
        int position
    }
    TREATMENTS {
        text id PK
        text category FK
        text name
        text status
        int minutes
        bigint price
        int minutes_long
        bigint price_long
        boolean popular
        int position
    }
    THERAPISTS {
        text id PK
        text name
        text status
        textarray categories
        textarray days
        time shift_start
        time shift_end
        textarray days_off
        int position
    }
    REVIEWS {
        text id PK
        text treatment FK
        text name
        int rating
        date date
        int position
    }
    PLANS {
        text id PK
        text name
        int visits
        bigint price
        boolean featured
        int position
    }
    GALLERY {
        text id PK
        text image
        text kind
        boolean featured
        int position
    }
    FAQS {
        text id PK
        text question
        text answer
        int position
    }
    SETTINGS {
        text id PK
        time open
        time close
        int slot_step
        int buffer_minutes
        int lead_minutes
        int days_ahead
        int cancel_hours
        boolean auto_confirm
    }
    BOOKINGS {
        text id PK
        text reference UK
        uuid user_id FK
        text treatment FK
        text therapist FK
        date date
        time start_time
        time end_time
        timestamptz starts_at
        timestamptz ends_at
        int minutes
        bigint price
        text status
        timestamptz placed_at
    }
```

Cardinality: `||` exactly one, `|o` zero or one, `o{` zero or many. Not drawn because they are not foreign keys: `THERAPISTS.categories` holds category ids as a text list (§3.5), `SETTINGS` is a one-row table, and `PLANS`, `GALLERY`, `FAQS` are free-standing.

## 3. Entities

### 3.0 Columns every record table shares, and the field → column map

All nine record tables carry these, after their own fields:

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `position` | `integer` | no | none (set by the writer: seed 0,1,2 …; later adds `max(position)+1`, `0` on an empty table) | | The owner's order; default list order is `position, id` (DATA-002 rule 5). Not unique: two simultaneous adds may tie, and `id` breaks the tie. |
| `source` | `text` | no | `'owner'` | | The file's `_source` (`owner`, `assumed`). `CHECK (char_length(source) BETWEEN 1 AND 20)`. |
| `created_at` | `timestamptz` | no | `now()` | | When the row was inserted. |
| `updated_at` | `timestamptz` | no | `now()` | | The seed uses the file's own `updated_at`; every write sets it to the write's moment (DATA-001 rule 4, DATA-004 rule 4). The API shows it as an RFC 3339 string with the spa's offset. |

`invented text[] NOT NULL DEFAULT '{}'` also exists on `treatments`, `therapists`, `reviews`, `plans`, `gallery`, `faqs` and `settings` — the schema's hidden `_invented` field (which values the design made up). The API maps it back to `_invented`.

Every `id` of a record table: `text PRIMARY KEY` with `CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(id) <= 80)`. The server makes ids for new records (a slug of the name, with a short random suffix when taken); the owner never types one.

Field → column exceptions (every other field's column has the same name as the field):

| Collection | Field | Column | Why |
|---|---|---|---|
| `bookings` | `end` | `end_time` | `end` is a reserved word. |
| `bookings` | `start` | `start_time` | Pairs with `end_time`; `start` is a keyword in some tools. |
| `_all_` | `_invented` | `invented` | A leading underscore needs quoting everywhere. |
| `_all_` | `_source` | `source` | DATA-001 rule 2. |
| `settings` | `open`, `close` | same name | Legal in Postgres; listed so Dev quotes nothing and checks the driver. |

Field types the generic layer must treat specially because their column is not `text`: **date** — `reviews.date`, `bookings.date`; **time** — `therapists.shift_start`, `therapists.shift_end`, `settings.open`, `settings.close`, `bookings.start_time`, `bookings.end_time`; **price** — `bigint`; **bool** — `boolean`; **list** — `text[]`. All of these are written and read as the strings the files use.

### 3.1 `users`

**Purpose** — one row per person who can sign in: customers who register, and the owner and admins. **Traces to** — AUTH-001, AUTH-005, AUTH-006, AUTH-004 (role), BOOK-001 (account of a booking).

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | PK | Surrogate key; never shown to a browser except through the session's own record. |
| `email` | `text` | no | | yes | Stored lower-cased (`CHECK (email = lower(email))`), up to 254 characters. The business key, but mutable in principle, so it is not the PK. |
| `name` | `text` | no | | | 1–100 characters. |
| `phone` | `text` | no | `''` | | Up to 30. Optional in the form; empty means "not given" (same meaning as absent, so not nullable). |
| `role` | `text` | no | `'customer'` | | `customer` or `admin`. Set only by the server. |
| `password_hash` | `text` | no | | | Output of `internal/password`; never returned or logged. |
| `created_at` | `timestamptz` | no | `now()` | | |
| `updated_at` | `timestamptz` | no | `now()` | | |

**Nullable columns** — none.

**Foreign keys** — none.

**Constraints**

| Name | Rule |
|---|---|
| `uq_users_email` | Unique email (already case-folded by the `ck_users_email_lower` check, so a plain unique index is case-insensitive: AUTH-005 AC-4). |
| `ck_users_email_lower` | `email = lower(email) AND char_length(email) BETWEEN 3 AND 254`. |
| `ck_users_name_length` | `char_length(btrim(name)) BETWEEN 1 AND 100`. |
| `ck_users_phone_length` | `char_length(phone) <= 30`. |
| `ck_users_role` | `role IN ('customer', 'admin')`. |

**Indexes**

| Name | Columns | Type | Query it serves |
|---|---|---|---|
| `uq_users_email` | `email` | unique btree | Sign-in lookup by email (AUTH-002/006); registration conflict (AUTH-005); owner bootstrap "does an admin exist" is a 1-row `WHERE role = 'admin' LIMIT 1` on a table of a few hundred rows — no index. |

**Lifecycle** — hard rows, never deleted: no screen or endpoint removes an account (AUTH-001 out-of-scope). The owner's row is created at start from `ADMIN_*` only when no `admin` exists (AUTH-001 rule 3); it is never updated from configuration.

### 3.2 `sessions`

**Purpose** — one row per signed-in browser; sign-out deletes it so a captured cookie stops working (AUTH-004 AC-4). **Traces to** — AUTH-004, AUTH-002, AUTH-006.

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | PK | |
| `user_id` | `uuid` | no | | | Whose session. |
| `token_hash` | `bytea` | no | | yes | SHA-256 of the random cookie token (32 bytes). The token itself is never stored. |
| `expires_at` | `timestamptz` | no | | | `created_at` + 14 days. |
| `created_at` | `timestamptz` | no | `now()` | | |

**Nullable columns** — none. (No `updated_at`: a session row is never changed; this is the one table that leaves it out.)

**Foreign keys**

| Column | References | On delete | On update | Why |
|---|---|---|---|---|
| `user_id` | `users(id)` | CASCADE | NO ACTION | A session has no meaning without its user. Blast radius: nobody deletes users today; if one ever is, their sessions go with them, which is the intent. |

**Constraints** — `uq_sessions_token_hash` unique; `ck_sessions_token_hash_length` `octet_length(token_hash) = 32`; `ck_sessions_expiry` `expires_at > created_at`.

**Indexes**

| Name | Columns | Type | Query it serves |
|---|---|---|---|
| `uq_sessions_token_hash` | `token_hash` | unique btree | Every authenticated request: find the session by the hash of the cookie, `AND expires_at > now()`. |
| `idx_sessions_user_id` | `user_id` | btree | The FK's cascade, and "end every session of this user". |
| `idx_sessions_expires_at` | `expires_at` | btree | The purge `DELETE … WHERE expires_at < now()` run at start and hourly. |

**Lifecycle** — hard delete on sign-out, and by the purge once expired. An expired row not yet purged is treated as signed out by the lookup's `expires_at` predicate (AUTH-004 rule 5).

### 3.3 `categories` — "Kinds of care"

**Purpose** — the four kinds of care that group the menu and the footer links. **Traces to** — DATA-001, SITE-002, SITE-005, BOOK-002 (grouping).

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Slug (`facial`, `body`, `hair`, `herbal`). |
| `name` | `text` | no | | | 1–40 characters. |
| `blurb` | `text` | no | `''` | | Up to 140. |
| shared columns | | | | | `position`, `source`, `created_at`, `updated_at` (§3.0). |

**Nullable columns** — none. **Foreign keys** — none (it is the parent). **Constraints** — `ck_categories_name_length` `char_length(btrim(name)) BETWEEN 1 AND 40`; `ck_categories_blurb_length` `char_length(blurb) <= 140`; `ck_categories_id_format`. **Indexes** — primary key only (4 rows; every read is the whole table).

**Lifecycle** — hard delete, refused with 409 while any treatment's `category` names it (`fk_treatments_category` RESTRICT) **or** any therapist's `categories` list contains it (checked by the application, see §3.5).

### 3.4 `treatments`

**Purpose** — the menu: what is offered, for how long and for how much; each has its own page. **Traces to** — DATA-001, DATA-004, SITE-004/005/006, BOOK-001/002.

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Slug. |
| `category` | `text` | no | | | Kind of care. |
| `name` | `text` | no | | | 1–60. |
| `summary` | `text` | no | `''` | | Up to 110. |
| `image` | `text` | no | `''` | | Card photograph URL; `''` = none yet (a draft). |
| `image_back` | `text` | no | `''` | | Second picture URL. |
| `image_detail` | `text` | no | `''` | | Third picture URL. |
| `minutes` | `integer` | no | | | The treatment's own length: 60 or 90. |
| `price` | `bigint` | no | | | VND for `minutes`. |
| `minutes_long` | `integer` | no | `0` | | Longer length (90) or `0` = no longer version. The `0` is the files' own contract ("0 where not"); kept so the API shape does not change. |
| `price_long` | `bigint` | no | `0` | | VND for `minutes_long`; `0` when there is none. |
| `popular` | `boolean` | no | `false` | | "A favourite" (home page; the first two lead the hero). |
| `tint` | `smallint` | no | `0` | | Tile colour index; hidden field, never edited in a form. |
| `status` | `text` | no | `'draft'` | | `draft` or `live` ("Bookable"). |
| `description` | `text` | no | `''` | | Up to 600. |
| `steps` | `text[]` | no | `'{}'` | | Each `Title: what happens`. |
| `herbs` | `text[]` | no | `'{}'` | | |
| `good_for` | `text[]` | no | `'{}'` | | |
| `aftercare` | `text` | no | `''` | | Up to 400. |
| `invented`, shared columns | | | | | §3.0. |

**Nullable columns** — none ("not set" and empty mean the same everywhere here).

**Foreign keys**

| Column | References | On delete | On update | Why |
|---|---|---|---|---|
| `category` | `categories(id)` | RESTRICT | CASCADE | A kind with treatments must not disappear (DATA-004 rule 6, AC-9: 409). A category id is a slug the owner never edits, so CASCADE on update is harmless and keeps the door open. |

**Constraints**

| Name | Rule |
|---|---|
| `ck_treatments_name_length` | `char_length(btrim(name)) BETWEEN 1 AND 60`. |
| `ck_treatments_summary_length` / `_description_length` / `_aftercare_length` | `<= 110` / `<= 600` / `<= 400` (DATA-001 rule 3: the database itself refuses a longer value). |
| `ck_treatments_minutes` | `minutes IN (60, 90)` — the only slot lengths the spa sells (brief). |
| `ck_treatments_long` | `(minutes_long = 0 AND price_long = 0) OR (minutes_long IN (60, 90) AND minutes_long > minutes AND price_long > 0)`. |
| `ck_treatments_price` | `price >= 0 AND price_long >= 0`. |
| `ck_treatments_status` | `status IN ('draft', 'live')`. |
| `ck_treatments_live_complete` | `status = 'draft' OR (image <> '' AND price > 0)` — a Bookable treatment has a picture and a price; a draft may be half-made. |

**Indexes**

| Name | Columns | Type | Query it serves |
|---|---|---|---|
| `idx_treatments_category_status` | `category, status` | btree | `/treatments?category=…` (SITE-005), "More like this" (SITE-006), the FK check on category delete. |

The default list order and the `status = 'live'` filter on a 14–40 row table need no index.

**Lifecycle** — hard delete, refused with 409 while any booking or review refers to it (RESTRICT on both). A treatment the owner no longer sells is set to `draft` instead; its bookings and reviews survive.

### 3.5 `therapists`

**Purpose** — the six people, what kinds of care they give and their working week; the availability read is computed from it. **Traces to** — DATA-001, DATA-009 rule 5, BOOK-001 rule 4, BOOK-003, SITE-004 (count), SITE-006 ("Given by").

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Slug (`lan-anh`). |
| `name` | `text` | no | | | 1–60. |
| `role` | `text` | no | `''` | | Up to 60. |
| `bio` | `text` | no | `''` | | Up to 400. |
| `joined` | `smallint` | **yes** | | | Year joined. |
| `categories` | `text[]` | no | `'{}'` | | Kinds of care given: category ids. |
| `status` | `text` | no | `'live'` | | `live` (taking bookings) or `away`. |
| `days` | `text[]` | no | `'{}'` | | Weekdays worked: `mon … sun`. |
| `shift_start` | `time` | no | `'09:00'` | | Spa-local. |
| `shift_end` | `time` | no | `'21:00'` | | Spa-local. |
| `days_off` | `text[]` | no | `'{}'` | | Dates `YYYY-MM-DD` nobody can book this person on. |
| `invented`, shared columns | | | | | §3.0. |

**Nullable columns** — `joined`: a year the owner does not know or give is genuinely absent, and `0` would be a sentinel. The API sends `0` only if the file says so; the seed has a year for all six.

**Foreign keys** — none. `categories` holds ids of `categories` rows but is **not** a foreign key: Postgres cannot reference an array element. The alternative, a join table `categories`↔`therapists`, was rejected: the schema types the field as a plain list, the generic layer reads and writes it as one, and there are 6 therapists. The cost is paid in the application: a write whose `categories` names an unknown id answers 422 naming `categories`, and deleting a category that any therapist lists answers 409 (`therapists` is named as the kind still using it).

**Constraints**

| Name | Rule |
|---|---|
| `ck_therapists_name_length` / `_role_length` / `_bio_length` | `1–60` / `<= 60` / `<= 400`. |
| `ck_therapists_status` | `status IN ('live', 'away')`. |
| `ck_therapists_days` | `days <@ ARRAY['mon','tue','wed','thu','fri','sat','sun']` — only real weekdays. |
| `ck_therapists_days_off_format` | `array_to_string(days_off, ',') ~ '^(\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})*)?$'` — every entry looks like a date; the application also parses each one. |
| `ck_therapists_shift` | `shift_end > shift_start`. |
| `ck_therapists_joined` | `joined IS NULL OR joined BETWEEN 2000 AND 2100`. |

**Indexes** — primary key only (6 rows). The `categories` list filter (`therapists?categories=facial`, DATA-002 AC-10) uses `= ANY(categories)` on a table this small; a GIN index would cost more than it saves.

**Lifecycle** — hard delete, refused with 409 while any booking refers to it (`fk_bookings_therapist` RESTRICT). A therapist who leaves is set to `away`.

### 3.6 `reviews`

**Purpose** — what guests say; shown on the home page, treatment pages and About. **Traces to** — DATA-001, SITE-004 (count and average), SITE-006 rule 8.

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Slug (`r-linh`). |
| `name` | `text` | no | | | First name, 1–40. |
| `treatment` | `text` | **yes** | | | The treatment reviewed. |
| `rating` | `smallint` | no | | | 1–5 stars. |
| `date` | `date` | no | | | Spa-local day of the review. The API fills the spa's today when the owner leaves it blank; the database has no default because "today" comes from `bizclock`, never from the server clock. |
| `body` | `text` | no | | | 1–320. |
| `invented`, shared columns | | | | | §3.0. |

**Nullable columns** — `treatment`: a review of the spa as a whole is not about any one treatment (the schema does not require the field).

**Foreign keys**

| Column | References | On delete | On update | Why |
|---|---|---|---|---|
| `treatment` | `treatments(id)` | RESTRICT | NO ACTION | A guest's words are the owner's content; they must not silently lose their subject or vanish. The owner removes or re-points the review first (DATA-004 rule 6: 409 names reviews). |

**Constraints** — `ck_reviews_rating` `rating BETWEEN 1 AND 5`; `ck_reviews_name_length` `1–40`; `ck_reviews_body_length` `1–320`.

**Indexes**

| Name | Columns | Type | Query it serves |
|---|---|---|---|
| `idx_reviews_treatment` | `treatment` | btree | "What guests say" on a treatment page (SITE-006) and the FK check when a treatment is deleted. |

The count and average on the home page are one aggregate over the whole table (tens of rows).

**Lifecycle** — hard delete.

### 3.7 `plans`

**Purpose** — the sets to compare on Pricing. Bought at the spa; there is no order or purchase row. **Traces to** — DATA-001, SITE-007.

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Slug (`single-visit`). |
| `name` | `text` | no | | | 1–40. |
| `tagline` | `text` | no | `''` | | Up to 110. |
| `visits` | `integer` | no | | | Visits included, `>= 1`. |
| `minutes` | `integer` | no | `60` | | Minutes a visit (60 or 90). |
| `price` | `bigint` | no | | | VND for all visits. |
| `valid_days` | `integer` | no | `0` | | Use within N days; `0` = no limit (the file's own contract, e.g. the single visit). |
| `perks` | `text[]` | no | `'{}'` | | What is included. |
| `best_for` | `text` | no | `''` | | Up to 110. |
| `featured` | `boolean` | no | `false` | | "Most chosen". |
| `invented`, shared columns | | | | | §3.0. |

**Nullable columns** — none. **Foreign keys** — none.

**Constraints** — `ck_plans_name_length` `1–40`; `ck_plans_tagline_length` `<= 110`; `ck_plans_best_for_length` `<= 110`; `ck_plans_visits` `visits >= 1`; `ck_plans_minutes` `minutes IN (60, 90)`; `ck_plans_price` `price >= 0`; `ck_plans_valid_days` `valid_days >= 0`.

**Indexes** — primary key only (3 rows). **Lifecycle** — hard delete.

### 3.8 `gallery`

**Purpose** — the pictures shown large on Gallery and in the home-page mosaic. **Traces to** — DATA-001, DATA-005, SITE-004 rule 6, SITE-008.

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Slug (`g-hands`). |
| `image` | `text` | no | | | Picture URL (`/images/…` seeded, `/v1/files/…` or the storage host once uploaded). Required, non-empty. |
| `caption` | `text` | no | `''` | | Up to 90. |
| `kind` | `text` | no | `'treatment'` | | `treatment`, `herbs` or `space`. |
| `featured` | `boolean` | no | `false` | | "On the home page"; the first three by position make the mosaic. |
| `invented`, shared columns | | | | | §3.0. |

**Nullable columns** — none. **Foreign keys** — none.

**Constraints** — `ck_gallery_image` `char_length(btrim(image)) > 0`; `ck_gallery_caption_length` `<= 90`; `ck_gallery_kind` `kind IN ('treatment', 'herbs', 'space')`.

**Indexes** — primary key only (a dozen rows; the "featured first three" read is a filtered scan). **Lifecycle** — hard delete; the picture file is not removed (it may be shared).

### 3.9 `faqs` — "Questions"

**Purpose** — questions and answers on the Contact page. **Traces to** — DATA-001, DATA-004 AC-3/AC-10, SITE-011.

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Slug. |
| `question` | `text` | no | | | 1–120. |
| `answer` | `text` | no | | | 1–400. |
| `invented`, shared columns | | | | | §3.0. |

**Nullable columns** — none. **Foreign keys** — none. **Constraints** — `ck_faqs_question_length` `1–120`; `ck_faqs_answer_length` `1–400`. **Indexes** — primary key only. **Lifecycle** — hard delete.

### 3.10 `settings` — "Booking rules"

**Purpose** — the single record of opening hours and booking rules read by availability, booking and cancel. **Traces to** — DATA-001, DATA-009 rule 4, BOOK-001, BOOK-003, BOOK-005, SITE-004 (cancel hours).

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | | PK | Always `spa`. |
| `open` | `time` | no | | | Spa-local opening. |
| `close` | `time` | no | | | Spa-local closing; the last treatment ends by it. |
| `slot_step` | `integer` | no | `30` | | Minutes between offered start times. |
| `buffer_minutes` | `integer` | no | `15` | | Gap kept free for the therapist between two bookings. |
| `lead_minutes` | `integer` | no | `120` | | Book at least this far ahead. |
| `days_ahead` | `integer` | no | `30` | | Book up to this many days ahead. |
| `cancel_hours` | `integer` | no | `4` | | Guests may cancel until this many hours before the start. |
| `auto_confirm` | `boolean` | no | `true` | | New bookings are Confirmed at once (otherwise Waiting for us). |
| `invented`, shared columns | | | | | §3.0. |

**Nullable columns** — none. **Foreign keys** — none.

**Constraints**

| Name | Rule |
|---|---|
| `ck_settings_singleton` | `id = 'spa'` — one row, so "the booking rules" is never ambiguous. The delete route answers 409 for it (application rule: the table must keep its row). |
| `ck_settings_hours` | `close > open`. |
| `ck_settings_slot_step` | `slot_step BETWEEN 5 AND 240`. |
| `ck_settings_buffer` / `_lead` / `_cancel` | `buffer_minutes BETWEEN 0 AND 240`, `lead_minutes >= 0`, `cancel_hours >= 0`. |
| `ck_settings_days_ahead` | `days_ahead BETWEEN 1 AND 365`. |

**Indexes** — primary key only (1 row). **Lifecycle** — never deleted; edited in place, `updated_at` stamped on each write.

### 3.11 `bookings`

**Purpose** — one customer's booking of one treatment with one therapist at one time. The only table customers write to, and the only one that holds personal data. **Traces to** — DATA-001, DATA-004 (owner changes and deletes only), DATA-006, DATA-007, BOOK-001, BOOK-003, BOOK-004, BOOK-005, BOOK-006, AUTH-007.

| Column | Type | Null | Default | Unique | Description |
|---|---|---|---|---|---|
| `id` | `text` | no | `'bk-' \|\| nextval('booking_number_seq')` | PK | Server-made, e.g. `bk-1001`; used in `/booking/<id>`. Seeded fixtures in tests may name their own. |
| `reference` | `text` | no | | yes | `ST-` + number from 1001, e.g. `ST-1001` (BOOK-001 rule 3). The booking function takes **one** `nextval('booking_number_seq')` and builds both `id` and `reference` from it. Never reused: a sequence is not rolled back, so a failed insert leaves a gap, never a repeat. |
| `user_id` | `uuid` | no | | | The customer's account, from the session. Added by story 3 (§8). |
| `customer` | `text` | no | | | Guest's name as typed on the booking, 1–80 (not the account's name: a customer may book for a friend). |
| `email` | `text` | no | `''` | | The account's email at the moment of booking (server-set, lower-case). A snapshot, not a join, so the owner's list needs no join and an email change later would not rewrite history. |
| `phone` | `text` | no | `''` | | Up to 30; required by the booking endpoint, not by the owner's edit form. |
| `note` | `text` | no | `''` | | Up to 300. Private. |
| `treatment` | `text` | no | | | |
| `minutes` | `integer` | no | | | 60 or 90; one of the treatment's lengths when booked. |
| `therapist` | `text` | no | | | |
| `date` | `date` | no | | | Spa-local day. |
| `start_time` | `time` | no | | | Spa-local start (field `start`). |
| `end_time` | `time` | no | | | Spa-local end (field `end`), start + minutes; server-set. |
| `starts_at` | `timestamptz` | no | | | The instant of the start (UTC). Compared with the lead time, the cancel cut-off and the other bookings. Server-set from `date` + `start_time` in `BUSINESS_TIMEZONE`. |
| `ends_at` | `timestamptz` | no | | | `starts_at + minutes`. |
| `price` | `bigint` | no | | | VND to pay at the spa, the treatment's price for `minutes`; server-set; read-only for everyone afterwards. |
| `status` | `text` | no | `'pending'` | | `pending` (Waiting for us), `confirmed`, `completed`, `cancelled`, `no_show`. |
| `placed_at` | `timestamptz` | no | `now()` | | When booked; the application sets it from `bizclock`, the default only protects direct inserts. |
| shared columns | | | | | §3.0 (`position`, `source`, `created_at`, `updated_at`; no `invented`). |

`date`, `start_time`, `end_time`, `starts_at` and `ends_at` describe one moment five ways. The checks below tie what the database can tie; the rest (`date`/`start_time` ↔ `starts_at`) is written by the single Go function that inserts or reschedules a booking, never by two places. Why keep both: the contract and the lists speak in the spa's day and clock (`date`, `start`, `end`), while overlap, lead time and cut-off need true instants (overview §5, decision on moments).

**Nullable columns** — none.

**Foreign keys**

| Column | References | On delete | On update | Why |
|---|---|---|---|---|
| `user_id` | `users(id)` | RESTRICT | NO ACTION | A booking belongs to a person and to the spa's records; an account with bookings must not vanish (no screen deletes accounts anyway). |
| `treatment` | `treatments(id)` | RESTRICT | NO ACTION | DATA-004 rule 6: deleting a treatment with bookings answers 409. |
| `therapist` | `therapists(id)` | RESTRICT | NO ACTION | Same, for a therapist. |

**Constraints**

| Name | Rule |
|---|---|
| `uq_bookings_reference` | Unique reference. |
| `ck_bookings_reference_format` | `reference ~ '^ST-[0-9]{4,}$'`. |
| `ck_bookings_customer_length` | `char_length(btrim(customer)) BETWEEN 1 AND 80`. |
| `ck_bookings_email_length` | `char_length(email) <= 254` (see Open question 1: the schema's 120 is enforced by the API on owner edits). |
| `ck_bookings_phone_length` / `_note_length` | `<= 30` / `<= 300`. |
| `ck_bookings_minutes` | `minutes IN (60, 90)`. |
| `ck_bookings_times` | `end_time > start_time AND ends_at = starts_at + minutes * interval '1 minute'`. |
| `ck_bookings_price` | `price >= 0`. |
| `ck_bookings_status` | `status IN ('pending', 'confirmed', 'completed', 'cancelled', 'no_show')`. |
| `ex_bookings_therapist_no_overlap` | `EXCLUDE USING gist (therapist WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('pending', 'confirmed', 'completed'))` — a **backstop**: two live bookings of one therapist can never overlap, even if some code path forgets the lock (an owner `PUT` that moves a booking or revives a cancelled one included). It cannot express the gap, shifts, days off or lead time, so the advisory-lock transaction of overview §5 stays the real rule and the first line of defence; a violation (SQLSTATE `23P01`) is mapped to 409. Needs `btree_gist` (a trusted extension on PG 13+, created in migration 1). If the target database refuses `CREATE EXTENSION`, Dev drops this constraint, says so in the PR, and relies on the lock. |

**Indexes**

| Name | Columns | Type | Query it serves |
|---|---|---|---|
| `uq_bookings_reference` | `reference` | unique btree | Lookup by reference and the uniqueness itself. |
| `idx_bookings_therapist_date_live` | `therapist, date` `WHERE status IN ('pending','confirmed','completed')` | partial btree | The availability read (BOOK-003) and the no-clash check inside the insert transaction: live bookings of one therapist over a range of days. Also covers the `therapist` FK. |
| `idx_bookings_user_id_starts_at` | `user_id, starts_at DESC` | btree | "Your account": a customer's own bookings, newest first (BOOK-006, DATA-007 rule 1); the per-customer hourly count; the FK. |
| `idx_bookings_starts_at` | `starts_at` | btree | The owner's Overview "Next bookings", and the Bookings list sorted or filtered by day. |
| `idx_bookings_treatment` | `treatment` | btree | The FK check when a treatment is deleted, and "Most booked treatments" per treatment. |

**Lifecycle** — hard rows. A booking is **cancelled by status**, never deleted, by a customer (BOOK-005) — a cancelled or no-show booking drops out of the partial index and out of the exclusion constraint, so its time is free at once. Only the owner can `DELETE` one (DATA-004), and only the owner or an admin can `PUT`. No soft-delete column: `status = 'cancelled'` is the soft state, and it already is in every availability and list rule.

**Personal data** — `customer`, `email`, `phone`, `note` are private (§7).

### 3.12 Sequence `booking_number_seq`

`CREATE SEQUENCE booking_number_seq START WITH 1001 MINVALUE 1001;` Owned by no column. Used only by the booking function; `bookings` starts empty (DATA-001 rule 6) so the first booking is `ST-1001` / `bk-1001`.

## 4. Enumerations

All are `CHECK` constraints on a `text` column: only a deploy adds a value (each one has code behind it — a status label, a colour, a rule). No `pg enum` (removing a value rewrites the type) and no lookup table (the owner never adds a value; the only business-editable list is `categories`, which already is a table).

| Name | Values | Mechanism | Why |
|---|---|---|---|
| `users.role` | `customer`, `admin` | check constraint | Two doors, two meanings, fixed in code (AUTH-001). |
| `treatments.status` | `draft`, `live` | check constraint | "Bookable" is `live` (labels in `schema.json`). |
| `therapists.status` | `live`, `away` | check constraint | "Taking bookings" / "Away". |
| `therapists.days[]` | `mon … sun` | check constraint (`<@`) | Matches the weekday keys of the availability code. |
| `gallery.kind` | `treatment`, `herbs`, `space` | check constraint | |
| `bookings.status` | `pending`, `confirmed`, `completed`, `cancelled`, `no_show` | check constraint | **Live** = `pending`, `confirmed`, `completed` (hold the time). Cancelled and no-show free it (BOOK-003 rule 4). |
| `*.source` | `owner`, `assumed` today | length check only | The file's `_source` is provenance text; it may gain values, so no value list. |

## 5. Access patterns

| # | Pattern | Frequency | Index used |
|---|---|---|---|
| 1 | Sign in: user by lower-cased email | Every sign-in/registration; ≤ 20/hour/address | `uq_users_email` |
| 2 | Resolve a session: row by `token_hash`, `expires_at > now()`, join user | Every authenticated request | `uq_sessions_token_hash` |
| 3 | Purge expired sessions | At start and hourly | `idx_sessions_expires_at` |
| 4 | Paged list of any catalog collection, filtered / searched / sorted (DATA-002) | Every page view | None needed: ≤ 100 rows each. Search is `fold_text(col) LIKE '%' \|\| fold_text($q) \|\| '%'` (§7), a scan. |
| 5 | One record by id | Every detail page | Primary key |
| 6 | Treatments of a kind that are bookable | Menu, footer, "More like this" | `idx_treatments_category_status` |
| 7 | Reviews of one treatment; count and average of all | Treatment page; home page | `idx_reviews_treatment`; whole-table aggregate on tens of rows |
| 8 | Live bookings of one therapist for N days | **Hottest query**: every Book and This-week view, and inside every booking insert | `idx_bookings_therapist_date_live` |
| 9 | A customer's own bookings, newest first; a customer's one booking by id | Account page, confirmation page | `idx_bookings_user_id_starts_at` (+ PK) |
| 10 | The number of bookings a customer added in the last hour (the 20/hour limit) | Every booking attempt | `idx_bookings_user_id_starts_at` for the user, then a filter on `placed_at`; the rows of one customer are few. The counter itself is in memory (`internal/ratelimit`); this query is only the restart-safe cross-check Dev may add. |
| 11 | Owner's bookings list: search, filter by status / day / therapist, sort | Owner, a few times a day | `idx_bookings_starts_at`; other filters are scans of a table that stays under tens of thousands of rows |
| 12 | Next bookings (Overview) | Owner, per visit | `idx_bookings_starts_at` |
| 13 | Does any booking / review / therapist refer to this record? (delete check) | Owner deletes, rare | `idx_bookings_treatment`, `idx_bookings_therapist_date_live` (therapist is its leading column but the index is partial; a plain scan of `bookings` is acceptable for this rare admin call), `idx_reviews_treatment`, `idx_treatments_category_status` |

## 6. Data volume and growth

| Table | Rows at launch | Growth | Retention |
|---|---|---|---|
| `users` | 1 (owner) | ~50–150 / month | Kept; no deletion feature. |
| `sessions` | 0–5 | One per sign-in; ≈ 14 days live | Purged on expiry. |
| `categories` | 4 | ~0 | Kept. |
| `treatments` | 14 | ~1 / month | Kept. |
| `therapists` | 6 | ~0 | Kept. |
| `reviews` | ~12 | ~5 / month | Kept. |
| `plans` | 3 | ~0 | Kept. |
| `gallery` | ~12 | ~2 / month | Kept. |
| `faqs` | ~6 | ~0 | Kept. |
| `settings` | 1 | 0 | Kept. |
| `bookings` | 0 | 6 therapists × ~6 bookings/day ≈ 1,000 / month at full load | Kept for the owner's records; ~12,000 a year. No table comes near 10M rows; no partitioning or archiving is needed. |

## 7. Integrity, privacy, and security

**Enforced by the database** — every length limit in `schema.json` as a `CHECK` (DATA-001 rule 3); every enumeration; `ref:` fields as foreign keys with RESTRICT (DATA-004 rule 6); unique email and reference; one `settings` row; valid dates, times and ratings; the status/time consistency of a booking; and, as a backstop, no overlap of two live bookings of one therapist.

**Enforced by the application** — the roles and the check order 401 → 403 → 429 → 422 → 409; whose bookings a customer may read (always `WHERE user_id = <session user>`, never an email or id from the request: DATA-007); every rule of BOOK-001 that depends on settings or shifts (lead time, days ahead, shift, days off, gap, offered start times) — one Go function used by both the availability read and the insert; the per-therapist `pg_advisory_xact_lock` that serialises two guests; the 20-per-hour limits; therapist `categories` and `days_off` values; "a category in a therapist's list cannot be deleted".

**Helper function** — migration 1 creates `fold_text(text) RETURNS text LANGUAGE sql IMMUTABLE`: `lower()` then `translate()` of every Vietnamese precomposed letter to its base letter (`à á ả ã ạ ă ằ … đ`→`d`), so `q=goi dau` finds "Gội đầu" and `q=GỘI ĐẦU` too (DATA-002 AC-5). It is written with explicit character lists rather than the `unaccent` extension so that no further extension is needed and `đ` is certain to fold. Both sides (stored text and query) are put in Unicode NFC before comparing.

**Personal data**

| Column | Holds | Rule |
|---|---|---|
| `users.email`, `users.name`, `users.phone` | Account holder | Returned only to that user (`/v1/auth/me`) and, as `bookings` snapshots, to the owner. Kept while the account exists. No deletion feature exists (out of scope in AUTH). |
| `bookings.customer`, `email`, `phone`, `note` | The guest | Never in a public collection, never in the availability answer (BOOK-003 rule 5). A customer sees only their own rows; the owner sees all. The generic layer marks them `private` (from `schema.json`) and omits them for anyone else. |

**Secrets** — `users.password_hash` (the scaffold's `internal/password`, never returned, never logged). `sessions.token_hash` is the SHA-256 of a 256-bit random token; the token exists only in the browser's HttpOnly cookie, so a database read cannot sign anybody in.

**Row-level access** — none in Postgres (a single application role); the rule is the `user_id` predicate above, covered by tests (DATA-007 AC-1 to AC-3).

## 8. Migrations

Files are `code/backend/migrations/YYYYMMDDHHMMSS_name.{up,down}.sql`, one logical change each, applied by `internal/migrate` in filename order. Tables created in the same migration as their indexes are empty, so plain `CREATE INDEX` is safe; any later index on a populated table uses `CONCURRENTLY` (migrations README).

| # | Story | Change | Forward | Backward | Safe on non-empty table |
|---|---|---|---|---|---|
| 1 | 2 | Helpers: `CREATE EXTENSION IF NOT EXISTS btree_gist`; function `fold_text`; sequence `booking_number_seq` | `…_helpers.up.sql` | Drop sequence, function, extension | Yes: additive. |
| 2 | 2 | Catalog tables, in dependency order: `categories`, `treatments`, `therapists`, `reviews`, `plans`, `gallery`, `faqs`, `settings`, with every constraint and index of §3 | `…_catalog.up.sql` | Drop the tables in reverse order | Yes: new tables. |
| 3 | 2 | `bookings` **without** `user_id` (users do not exist yet), with its constraints and indexes except `idx_bookings_user_id_starts_at` | `…_bookings.up.sql` | Drop `bookings` | Yes: new table. |
| 4 | 2 | Seed of every collection except `bookings`: plain `INSERT INTO t (cols) VALUES (…)` literals in the file's order, `position` 0,1,2 …, `source` from `_source`, `invented` from `_invented`, `updated_at` from the file (with its `+07:00` offset), `ON CONFLICT (id) DO NOTHING`. Data, so a migration of its own (DATA-001 rules 4–7). **No `INSERT INTO bookings` anywhere in migrations** (DATA-001 AC-8). | `…_seed_catalog.up.sql` | `DELETE` of exactly the seeded ids, per table in reverse order (a seeded treatment with a booking would block the down: expected, RESTRICT) | Yes: runs once; `ON CONFLICT DO NOTHING` also keeps it safe if rows were added by hand. |
| 5 | 3 | `users`, `sessions` and their indexes | `…_accounts.up.sql` | Drop `sessions`, `users` | Yes: new tables. |
| 6 | 3 | `ALTER TABLE bookings ADD COLUMN user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT`; `CREATE INDEX idx_bookings_user_id_starts_at` | `…_bookings_user.up.sql` | Drop the index and the column | **Safe only because `bookings` is empty**: nothing can insert a booking before story 5 (the owner cannot add one, DATA-004 rule 1; customers have no endpoint yet), and the file is never seeded. The migration begins with `DO $$ BEGIN IF EXISTS (SELECT 1 FROM bookings) THEN RAISE EXCEPTION 'bookings is not empty'; END IF; END $$;` so a populated table fails loudly instead of being half-migrated. Tests that insert fixture bookings supply a `user_id`. |

Stories 4 to 7 add **no** migration: registration, the booking endpoints, availability, cancel and the account page all use the tables above. A change a later story needs is a new migration, never an edit of one of these.

Nothing here is irreversible: every `down` restores the previous shape, losing only the rows of the tables it drops.

## 9. Open questions

| Question | Owner | Blocking |
|---|---|---|
| `schema.json` caps `bookings.email` at 120 characters, while an account's email may be 254 (AUTH-001). A customer with an email of 121–254 characters could register but the owner's edit form (which re-sends the whole record) would be refused with 422. Default taken here: the database allows 254 on both; the server-set value is never refused; the 120 applies only to values the owner types. PM may instead cap registration at 120. | PM | no |
| `treatments.minutes`, `plans.minutes` and `bookings.minutes` are limited to 60 or 90 (the brief). If the owner ever sells another length, it is a one-line `CHECK` migration, not a redesign. | PM | no |

