# ERD — Make a booking: bookings, free times and confirmation (story 5, module `booking`)

Engine: PostgreSQL 16. Requirements: BOOK-001, BOOK-002 (rule 7), BOOK-003, BOOK-004, DATA-006, DATA-007. Service design: `docs/architecture/services/make-a-booking-bookings-free-times-and-confirmatio.md`.

This story **adds no table, column, constraint, index, sequence or migration.** Everything it writes or reads already exists: `bookings`, `booking_number_seq`, `ex_bookings_therapist_no_overlap` and `idx_bookings_*` (story 2), `bookings.user_id` and `idx_bookings_user_id_starts_at` (story 3), `users`, `sessions` (story 3). What this file adds is what the earlier files left open: **how the one table customers write is written** — the statements, the locks, the isolation level, the indexes each query uses — and the decisions that fix them. It extends the merged ERD (§3.11, §3.12, §5, §7) and contradicts none of it.

## 1. Preconditions (checked, not assumed)

Dev's first step is to prove these against the migrated test database; a missing one is a blocker for the story that owns it, not something to patch here.

| Object | Owner | Needed for |
|---|---|---|
| `bookings` with `user_id uuid NOT NULL` → `users(id)` RESTRICT, `fk_bookings_treatment`, `fk_bookings_therapist` RESTRICT | stories 2, 3 | the insert; FK-name mapping of `23503` |
| `bookings.id DEFAULT 'bk-' \|\| nextval('booking_number_seq')`; `booking_number_seq START 1001` | story 2 | `bk-1001` / `ST-1001` |
| `ck_bookings_times`, `_minutes`, `_status`, `_customer_length`, `_phone_length`, `_note_length`, `_email_length` | story 2 | backstop; a firing check maps to 422 with no field |
| `idx_bookings_therapist_date_live` (partial, `status IN ('pending','confirmed','completed')`) | story 2 | availability read and the no-clash read |
| `idx_bookings_user_id_starts_at (user_id, starts_at DESC)` | story 3 | the per-customer hourly count; a customer's one booking |
| `ex_bookings_therapist_no_overlap` | story 2 (guarded by D4: present only when `btree_gist` was available) | backstop only |
| `settings` row `spa`; `therapists`, `treatments` rows | story 2 | the rules |

## 2. Decisions made at this gate

| # | Decision | Rejected alternative, and why |
|---|---|---|
| E1 | **No new index.** The hourly count is `WHERE user_id = $1 AND placed_at > …`: `idx_bookings_user_id_starts_at` narrows it to one customer's rows (tens at most), and `placed_at` is filtered from those. | `(user_id, placed_at DESC)`: a second index on a table that takes ~1,000 inserts a month to save a filter over a few dozen rows. |
| E2 | **The 20-an-hour limit is counted in the database, not in `internal/ratelimit`.** The merged contract's §3.6 already defines it as "bookings *created* in the trailing hour (`placed_at`, any status); a refused or failed attempt does not count" — an in-memory counter would count attempts, reset on restart and be wrong with a second replica. The same statement runs twice: once before the body is read (the 429 position in the check order), once again inside the insert transaction under the customer lock (authoritative). | In-memory limiter: counts attempts (contradicts §3.6), resets on restart, and cannot be exact under concurrency. |
| E3 | **Two advisory locks, always in this order: customer, then therapist.** Key = `hashtextextended('<kind>:<id>', 0)` as the `bigint` argument of `pg_advisory_xact_lock`, with `kind` ∈ `customer` (id = the user's uuid text) and `therapist` (id = the therapist's slug). A hash collision only serialises two unrelated requests; it can never admit a clash. Transaction-scoped, so a commit, a rollback or a dropped connection releases them. | One lock for everyone (serialises all bookings of the spa for no reason); therapist lock only (two tabs of one customer could pass the hourly count together); `SELECT … FOR UPDATE` on the therapist row (also blocks the owner's edit of that therapist for the length of every booking). |
| E4 | **The booking transaction runs at `READ COMMITTED`** (pgx default) and the lock is its first statement. Every later statement then takes a new snapshot *after* the lock was won, so the live bookings it reads include everything the previous holder committed. At `REPEATABLE READ` the snapshot would be taken when the lock call starts, before the wait, and the second request would read stale rows. | `SERIALIZABLE` with retry: more machinery, same result; the advisory lock already is the serialisation point. |
| E5 | **`settings`, the therapist and the treatment rows are read `FOR SHARE` in the transaction.** An owner edit of them waits for the few milliseconds of the booking, or lands before it and is seen — a booking is never priced or checked against a row that changes under it. The therapist is not row-locked `FOR UPDATE` (E3). | Plain reads: a treatment turned `draft` or repriced between check and insert would be booked at the old terms. |
| E6 | **One `nextval` per booking, taken inside the insert statement**: `WITH n AS (SELECT nextval('booking_number_seq') AS n) INSERT … SELECT 'bk-' \|\| n, 'ST-' \|\| n, …`. A rollback leaves a gap in the numbers and never a repeat. Because the checks run (and fail) *before* the insert, a refused attempt takes no number: the gaps are only from a failed insert or a lost connection. | `id` from the column default plus a second `nextval` for `reference`: two numbers, `bk-1001` / `ST-1002`. |
| E7 | **The availability read selects `therapist, starts_at, ends_at` of live bookings and nothing else.** No personal column and no `id`, `reference`, `price` or `status` is ever selected by that code path, so the privacy rule of BOOK-003 AC-2 holds by construction, not by filtering. | `SELECT *` then drop fields in Go: one careless line away from a leak. |
| E8 | When the backstop constraint is absent (D4: `btree_gist` refused), the lock transaction is the only guard. The no-overlap predicate is therefore **also written as a query** (§3.3) and run by the owner's `PUT` and by the insert, so the application rule never depends on the constraint existing. | Trust the constraint: it may not exist on a shared database. |

## 3. How `bookings` is written and read

### 3.1 The insert (customer, `POST /v1/bookings`)

One transaction, `READ COMMITTED`, 5 s statement timeout from the request context:

| Step | Statement | Index / plan |
|---|---|---|
| 1 | `SELECT pg_advisory_xact_lock(hashtextextended('customer:' \|\| $1, 0))` | — |
| 2 | Hourly count (§3.2). 20 rows → rollback, 429 | `idx_bookings_user_id_starts_at` |
| 3 | `SELECT pg_advisory_xact_lock(hashtextextended('therapist:' \|\| $1, 0))` | — |
| 4 | `SELECT … FROM settings WHERE id = 'spa' FOR SHARE`; the therapist row `FOR SHARE`; the treatment row `FOR SHARE` | primary keys |
| 5 | Live bookings of the therapist around the day (§3.3) | `idx_bookings_therapist_date_live` |
| 6 | The shared rule function (service design §4) decides; the first failing rule → rollback, 409 with its code | in memory |
| 7 | The insert below | |
| 8 | `COMMIT` | |

```sql
WITH n AS (SELECT nextval('booking_number_seq') AS n)
INSERT INTO bookings (id, reference, user_id, customer, email, phone, note, treatment, minutes, therapist,
                      date, start_time, end_time, starts_at, ends_at, price, status, placed_at, updated_at)
SELECT 'bk-' || n, 'ST-' || n, $1, $2, $3, $4, $5, $6, $7, $8,
       $9, $10, $11, $12, $13, $14, $15, $16, $17
FROM n
RETURNING id, reference, customer, email, phone, note, treatment, minutes, therapist,
          date, start_time, end_time, price, status, placed_at, updated_at, source;
```

Where each column comes from — **never from the request unless it says so**:

| Column | Value | Source |
|---|---|---|
| `user_id` | the session user's uuid | session (`auth.User.ID`) |
| `email` | the session user's email (lower-case) | session |
| `customer`, `phone`, `note` | trimmed; 1–80, 1–30, 0–300 characters | request |
| `treatment`, `therapist`, `minutes`, `date`, `start_time` | as sent, after validation | request |
| `end_time` | `start_time + minutes` | server |
| `starts_at`, `ends_at` | the spa-local `date` + `start_time` read in `BUSINESS_TIMEZONE`, and `+ minutes` — computed **once, in Go, by `internal/bizclock`**, passed as `timestamptz` parameters | server |
| `price` | the treatment's `price` when `minutes = treatments.minutes`, else `price_long` | server (the rule function has already refused any other length) |
| `status` | `confirmed` when `settings.auto_confirm`, else `pending` | server |
| `placed_at`, `updated_at` | `bizclock` now (one value for both) | server |
| `position`, `source`, `created_at` | column defaults (`0`, `'owner'`, `now()`) | database |

An error from the insert maps by SQLSTATE and constraint name: `23P01` (the exclusion constraint) → 409 `TIME_TAKEN`; `23503` on `fk_bookings_treatment` / `fk_bookings_therapist` (a record deleted in the instant between the 422 check and the insert) → 422 `UNKNOWN_REFERENCE` naming `treatment` / `therapist`; `23514` → 422 with no field; anything else → 500 `INTERNAL`.

### 3.2 The hourly count

```sql
SELECT placed_at FROM bookings
 WHERE user_id = $1 AND placed_at > $2::timestamptz - interval '1 hour'
 ORDER BY placed_at DESC LIMIT 20;
```

`$2` is the `bizclock` instant. Twenty rows means the limit is reached; `Retry-After` is `ceil(rows[19].placed_at + 1 h − now)` seconds, at least 1 — the moment the oldest of the twenty leaves the hour. Cancelled bookings count (the SRS says "added", not "kept"). A refused or failed attempt inserted nothing, so it is never counted.

### 3.3 Live bookings of a therapist (the hottest query)

```sql
SELECT starts_at, ends_at FROM bookings
 WHERE therapist = $1 AND date BETWEEN $2::date - 1 AND $3::date + 1
   AND status IN ('pending', 'confirmed', 'completed');
```

The predicate repeats the partial index's `WHERE` literally, so the planner can use `idx_bookings_therapist_date_live`. The day either side is read because a gap (up to 240 minutes) may reach across midnight. Availability uses the `ANY($1::text[])` form over the visible therapists and the whole range in **one** query; the insert and the owner's `PUT` use the one-therapist form with `AND id <> $4` when the booking being moved must not clash with itself.

### 3.4 Reads of one booking and of the list (the generic layer, extended)

| Read | Predicate added by the registry's `Scope` for the caller | Index |
|---|---|---|
| Admin: list or one | none | `idx_bookings_starts_at` (sort by day), primary key |
| Customer: list or one | `AND user_id = $n` — the session's uuid, **never** a request value | `idx_bookings_user_id_starts_at`, primary key |
| Guest | refused before any SQL (401) | — |

A customer's `GET /v1/bookings/{id}` for someone else's id runs `WHERE id = $1 AND user_id = $2`, finds nothing and answers the same 404 as an unknown id: the two cases are indistinguishable in status, body and timing class (one indexed lookup each). `user_id` is never selected into a response.

### 3.5 The owner's `PUT` (admin, generic layer)

Runs in one transaction: take the therapist advisory lock for the **resulting** therapist (the one sent, else the stored one), then `SELECT … FOR UPDATE` the booking row, merge, then — only when the result is live (`pending`/`confirmed`/`completed`) and `therapist`, `date`, `start`, `minutes` or `status` changed — run §3.3 with `AND id <> $self` and refuse a plain overlap (no gap, no lead time, no shift: services §3.8) as 409 `TIME_TAKEN`. `date`, `start_time`, `end_time`, `starts_at` and `ends_at` are re-derived together by the same Go function the insert uses. Lock order is therapist lock, then row lock, in every code path, so the owner's edit and a customer's booking cannot deadlock. `price`, `reference`, `user_id` and `placed_at` are never in the `UPDATE`'s column list.

## 4. Access patterns added or sharpened

| # | Pattern | Frequency | Index |
|---|---|---|---|
| A1 | Settings + therapists (+ one treatment) + live bookings of the visible therapists for `days` days → the free-times answer | Every Book view and every refresh after a 409; This week once per load | `idx_bookings_therapist_date_live`; the other three are 1–14-row reads |
| A2 | The insert transaction of §3.1 | ≤ ~35 a day at full load | as §3.1 |
| A3 | One booking by id for its customer or an admin | Confirmation page, per visit | primary key (+ `user_id` predicate) |
| A4 | The count behind the 429 | Every booking attempt (twice) | `idx_bookings_user_id_starts_at` |

## 5. Privacy and retention

- Personal columns (`customer`, `email`, `phone`, `note`) are written only by the customer's own `POST` and by the owner's `PUT`; they are read only through the scoped generic read (own rows, or admin). The availability path touches none of them (E7).
- `user_id` identifies an account and is never serialised. The `email` on a booking is the snapshot of E-column rules in the merged ERD §3.11; it is not updated when the account's email changes.
- Retention is unchanged: bookings are kept for the owner's records (~12,000 a year); only the owner deletes one.
- Logs carry the request id, route pattern, status, role and — for a refused booking — the 409 code; never the name, phone, email, note, or the body.

## 6. Migration plan

| Direction | What | Safe on a populated table |
|---|---|---|
| Forward | **None.** No file is added under `code/backend/migrations/`. | n/a |
| Backward | **None.** Reverting this story's PRs leaves the schema exactly as story 3 left it; rows customers created stay valid. | Yes. |

Not a migration, but a hand-off: story 2's registry treated `bookings` as "not served" (S1) and its test asserts `/v1/bookings…` answers 404. This story's BE PR removes that exemption and replaces the assertion (guest → 401; see the service design §5).

## 7. Open points (none blocking)

| Point | Owner |
|---|---|
| `settings.days_ahead` may be set to 365 by the owner, while `GET /v1/availability` answers at most 62 days (merged §3.9). The Book page asks for `min(days_ahead + 1, 62)` days. Decision and cost in the service design §2 (B6). | PM — whether the owner's form should cap `days_ahead` at 60 |
| `ex_bookings_therapist_no_overlap` exists only where `btree_gist` could be created (D4). The tests run on a database that has it; a deployment without it relies on E8. | none |
