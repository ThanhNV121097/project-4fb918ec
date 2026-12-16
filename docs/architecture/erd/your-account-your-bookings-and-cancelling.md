# ERD — Your account: your bookings and cancelling (story 6, module `booking`)

Engine: PostgreSQL 16. Requirements: BOOK-005, BOOK-006, DATA-007 (as it applies to bookings). Service design: `docs/architecture/services/your-account-your-bookings-and-cancelling.md`.

This story **adds no table, column, constraint, index, sequence or migration.** Cancelling is a status change on a row story 2 created (`bookings`), owned by an account story 3 created (`bookings.user_id`), written and read through the objects story 5 documented. What this file adds is how the one new write — the cancel — is written, which lock it takes, and which statements the customer's own list runs. It extends the merged ERD (§3.11, §5, §7) and story 5's ERD file (§3, §4) and contradicts neither.

## 1. Preconditions (checked, not assumed)

Dev's first step is to prove these against the migrated test database. A missing one is a blocker for the story that owns it, not something to patch here.

| Object | Owner | Needed for |
|---|---|---|
| `bookings` with `user_id uuid NOT NULL` → `users(id)` RESTRICT, `ck_bookings_status`, `starts_at timestamptz NOT NULL` | stories 2, 3 | the cancel and the scoped reads |
| `idx_bookings_user_id_starts_at (user_id, starts_at DESC)` | story 3 | the customer's list, its `total`, and the owner-scoped lookup |
| `idx_bookings_therapist_date_live` (partial, `status IN ('pending','confirmed','completed')`) and `ex_bookings_therapist_no_overlap` (same `WHERE`) | story 2 | **why cancelling frees the time** (§3.3): a `cancelled` row is outside both, so it needs no other step |
| `settings` row `spa` with `cancel_hours integer NOT NULL DEFAULT 4 CHECK (>= 0)` | story 2 | the cut-off |
| The generic registry entry for `bookings` with its `Scope` hook (guest 401, customer own rows, admin all) | story 5 (B3) | `GET /v1/bookings`, `GET /v1/bookings/{id}` |

## 2. Decisions made at this gate

| # | Decision | Rejected alternative, and why |
|---|---|---|
| C1 | **No new index.** The customer's list is `WHERE user_id = $1 ORDER BY date DESC, id LIMIT n OFFSET m` and its `total` is `count(*)` on the same predicate. `idx_bookings_user_id_starts_at` narrows both to one customer's rows (≈ 12,000 bookings a year over a few hundred customers: tens per customer, 130 in the test). The sort of that handful is done in memory. | `(user_id, date DESC, id)`: a second index on the table that grows, to avoid sorting a few dozen rows. Same reasoning as story 5's E1. |
| C2 | **The cancel is one transaction at `READ COMMITTED` whose first statement is `SELECT … FOR UPDATE` of the booking row, scoped by `user_id`.** The row lock, not an advisory lock, is the serialisation point: two simultaneous cancels of one booking queue on the same row, the second one reads `cancelled` after the first commits and answers `NOT_LIVE` (SC-36). | An advisory lock on the customer (story 5's E3): it would also block that customer's `POST /v1/bookings` for the length of a cancel, for no gain, since the cancel touches one row. A bare `UPDATE … WHERE status IN (…)` with the rules in the `WHERE`: it cannot tell the caller *which* refusal (`NOT_LIVE` or `CUTOFF_PASSED`) without a second read. |
| C3 | **The cancel takes no therapist lock.** It only ever *removes* a booking from the live set, so it cannot create an overlap and needs no no-clash read. Lock order stays safe: the owner's `PUT` takes therapist lock → row lock (story 5, §3.5), the insert takes customer lock → therapist lock, the cancel takes **row lock → `settings` share lock** and nothing else, so it can wait on no lock that anything holding the row lock waits for. | Taking the therapist lock "for symmetry": serialises a cancel behind someone else's slow booking for nothing. |
| C4 | **`settings` is read `FOR SHARE` inside the transaction, after the row lock.** The owner changing `cancel_hours` waits for the few milliseconds of a cancel, or lands before it and is seen: a cancel is never judged against a value that changes under it (the same reason as story 5's E5; BOOK-005 AC-11 — no cache, no restart). | A plain read: allowed to see the old value for a cancel that started before the owner's commit. Harmless, but the shared lock costs nothing here and keeps the rule uniform with the insert. |
| C5 | **"Now" and the cut-off compare as instants, in Go.** `now` is `bizclock`'s; `starts_at` is read as `timestamptz`; the rule is `starts_at.Sub(now) < cancel_hours × time.Hour` (§3.2). No SQL `now()` is used, so a test with a fake clock exercises the exact-boundary cases. | `starts_at - now() < make_interval(hours => …)` in SQL: the server clock instead of `bizclock`, untestable at the boundary. |
| C6 | **The cancel changes exactly two columns, `status` and `updated_at`.** The `UPDATE`'s column list is these two, written out, never built from the request. | A generic "update from map" shared with the owner's `PUT`: the customer path would be one bug from changing a time. |
| C7 | **A cancelled row is kept.** No row is deleted by a customer; `DELETE` stays admin-only. Cancelled rows still count toward story 5's hourly creation limit (`placed_at`, any status), and still block deleting a treatment or a therapist (`fk_bookings_*` RESTRICT) until the owner deletes them. | Deleting on cancel: loses the owner's record of the cancelled visit and the "Earlier visits" row the customer is shown. |

## 3. How the cancel and the customer's reads are written

### 3.1 The cancel transaction (`POST /v1/bookings/{id}/cancel`)

Before the transaction: a **plain scoped existence read** (`SELECT 1 FROM bookings WHERE id = $1 AND user_id = $2`) decides the `404`, and the body is then checked for emptiness (service design §3.1). Both run **without holding the row lock**, so a slow client sending a body cannot hold a lock.

| Step | Statement | Index / plan |
|---|---|---|
| 1 | `BEGIN` (`READ COMMITTED`, 5 s statement timeout from the request context) | — |
| 2 | `SELECT status, starts_at FROM bookings WHERE id = $1 AND user_id = $2 FOR UPDATE` — no row (deleted by the owner in the instant since the existence read) → rollback, `404` | primary key |
| 3 | `SELECT cancel_hours FROM settings WHERE id = 'spa' FOR SHARE` | primary key |
| 4 | The rule function (service design §3.2) decides from `status`, `starts_at`, `cancel_hours`, `now`: `NOT_LIVE` or `CUTOFF_PASSED` → rollback, `409` | in memory |
| 5 | The update below | primary key |
| 6 | `COMMIT` | |

```sql
UPDATE bookings
   SET status = 'cancelled', updated_at = $3
 WHERE id = $1 AND user_id = $2
RETURNING id, reference, customer, email, phone, note, treatment, minutes, therapist,
          date, start_time, end_time, price, status, placed_at, updated_at, source;
```

`$3` is `bizclock`'s now. `user_id` appears in `WHERE` only; the returned column list is story 5's record list and never contains `user_id`, `starts_at`, `ends_at`, `position` or `created_at`. A failed statement rolls back and answers 500; a refused connection answers 503; nothing is saved either way (SC-35).

### 3.2 The rule

| Order | Test | Result |
|---|---|---|
| 1 | `status` not `pending`/`confirmed` | `NOT_LIVE` |
| 2 | `starts_at − now < cancel_hours × 1 h` (strictly less; a start already in the past is always less, because `cancel_hours ≥ 0` — and with `cancel_hours = 0` a start exactly now is still allowed) | `CUTOFF_PASSED` |
| — | otherwise | cancel |

`NOT_LIVE` is checked first: a cancelled booking in the past answers `NOT_LIVE`, not a cut-off (SC-30). Worked values (`cancel_hours = 4`): 3 days away → ok (SC-20, SC-25); exactly 4 h 00 min → ok (SC-26); 3 h 59 min → `CUTOFF_PASSED` (SC-27); after the owner sets 24, 10 h away → `CUTOFF_PASSED` (SC-28).

### 3.3 Why the time is free at once (SC-23)

Both the availability read (story 5 §3.3) and the exclusion constraint are restricted to `status IN ('pending','confirmed','completed')`. The row leaves that set in the cancel's own commit, so the next availability read, and the next `POST /v1/bookings` of anyone, sees the slot free with no further step. There is no cache to clear (`no-store`, merged §2.1).

### 3.4 The customer's reads (story 5's generic layer; proved here)

| Read | Statement | Index |
|---|---|---|
| `GET /v1/bookings?page&limit&sort=-date` | `SELECT <record columns> FROM bookings WHERE user_id = $1 [AND <filters>] ORDER BY date DESC, id LIMIT $2 OFFSET $3`; `SELECT count(*) …` same predicate | `idx_bookings_user_id_starts_at` |
| `GET /v1/bookings/{id}` | `… WHERE id = $1 AND user_id = $2` — another's id and an unknown id are the same "no row", the same 404 (SC-17) | primary key |

`$1` is the session's user uuid. The `email` filter is dropped for a customer before the query is built (merged §3.5.4); `customer`, `phone` and `q` are added **after** the `user_id` predicate with `AND`, so they can only narrow it.

## 4. Access patterns added

| # | Pattern | Frequency | Index |
|---|---|---|---|
| A1 | The signed-in customer's whole list, page after page (`/account` load) | once per visit, 1–2 requests for almost everybody | `idx_bookings_user_id_starts_at` |
| A2 | One booking for its customer (confirmation page, refresh after a refused cancel) | per visit | primary key |
| A3 | The cancel transaction of §3.1 | a few a day | primary key (twice) + `settings` |

## 5. Privacy and retention

- Nothing is stored that was not stored before. A cancel writes no personal data and logs the request id, route pattern, status, role and, for a refused cancel, the 409 code — never the booking's name, phone, email or note.
- `user_id` is never serialised. Another customer's booking and an unknown id are indistinguishable by status, body and timing class (one indexed lookup each).
- Retention is unchanged (story 5 §5): cancelled rows are kept until the owner deletes them.

## 6. Migration plan

| Direction | What | Safe on a populated table |
|---|---|---|
| Forward | **None.** No file is added under `code/backend/migrations/`. | n/a |
| Backward | **None.** Reverting this story's PRs leaves the schema exactly as story 5 left it. Bookings already `cancelled` stay valid (`ck_bookings_status` allows them). | Yes. |

## 7. Open points (none blocking)

| Point | Owner |
|---|---|
| The BE of this story needs story 5's registry entry for `bookings` (B3). If story 5's BE PR is not merged when this one starts, Dev rebases on it; this story never re-implements `Scope`. | Dev / orchestrator order |
