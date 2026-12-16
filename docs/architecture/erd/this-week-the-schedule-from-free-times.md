# ERD — This week: the schedule from free times (story 7, module `booking`)

Engine: PostgreSQL 16. Requirement: BOOK-007 (reads BOOK-003). Service design: `docs/architecture/services/this-week-the-schedule-from-free-times.md`.

This story **adds no table, column, constraint, index, sequence or migration.** The page is read-only and public. It reads two things that earlier stories already store and serve: the `therapists` rows (merged ERD §3.3, served by the generic collection read of story 2) and the free/taken times that `GET /v1/availability` derives from `settings`, `therapists` and the live `bookings` (story 5). What this file adds is the read pattern this page puts on those tables, and the privacy and freshness properties that follow.

## 1. Preconditions (checked, not assumed)

Dev proves these against the migrated test database before writing a test of this story. A missing one is a blocker for the story that owns it; this story never patches it.

| Object | Owner | Needed for |
|---|---|---|
| `therapists` with `status`, `days`, `days_off`, `shift_start`, `shift_end`, `position` | story 2 | the shift hours the page draws and the "off" decision inside availability |
| `settings` row `spa` (`open`, `close`, `slot_step`, `buffer_minutes`, `lead_minutes`, `days_ahead`) | story 2 | the offered starts and `is_free` |
| `bookings` with `idx_bookings_therapist_date_live` (partial, `status IN ('pending','confirmed','completed')`) | story 2 | the one live-bookings query of the availability read |
| `GET /v1/availability` and `internal/booking.Offered` / `Evaluate` | story 5 (BE) | the whole answer. **This story's BE cannot start until story 5's BE PR is merged.** |

## 2. Decisions made at this gate

| # | Decision | Rejected alternative, and why |
|---|---|---|
| T1 | **No schema change, no new index.** One availability read of this page is `settings` (1 row) + `therapists` (≤ 6 rows) + one `bookings` range query for 8 days (`date BETWEEN from − 1 AND from + 7`, `therapist = ANY($1)`, live statuses) on `idx_bookings_therapist_date_live`. The range holds at most six therapists × eight days of live bookings: tens of rows. | A `week_free_times` view or table: a second copy of what a booking row says, to be kept in step with every insert, cancel and owner edit. A cache table would also break "the next load shows it" (BOOK-007 AC-11, SC-18). |
| T2 | **"Off" is decided from the availability answer (empty `times`), never repeated from the therapist row.** The answer is empty for a therapist who is `away`, does not work that weekday or has the day off, all three decided by `internal/booking.Offered` (story 5 §6), so the rule exists once. The shift hours drawn in the table come from the therapist record, which the page already reads. | Re-deriving "works that day" in TypeScript (`worksOn`): a second copy of the rule that drifts from Go the first time the owner adds a rule. |
| T3 | **The week is one request: `GET /v1/availability?minutes=60&days=7`** with no `from`, `treatment` or `therapist`. The server's today (`bizclock`) is day one; the page's seven days come from the browser's `businessNow()` on the site's own time zone (`Asia/Ho_Chi_Minh`, the same zone as the default `BUSINESS_TIMEZONE`). A date the browser lists and the answer does not (only possible when the two zones are configured differently) draws as "no times, not off" and never as a wrong time. | Sending `from=<browser today>`: the day picker would then be right by construction but the server's lead-time and window rules would be judged against a day the server did not choose; the story's contract is `from` omitted. |
| T4 | **No page-specific privacy filter.** The availability code path selects `therapist, starts_at, ends_at` of live bookings and nothing else (story 5, ERD E7), so no booking id, reference, name, email, phone, note, price or status can reach this page by construction. This story adds a test, not a mechanism (service design §5). | Filtering the fields in a handler after a `SELECT *`: one careless line from a leak. |
| T5 | **No cache, no stored result.** `Cache-Control: no-store` on the answer (merged §2.1) and no server-side memoisation: a booking, a cancel (`status = 'cancelled'` leaves the live set in its own commit) or an owner edit of a shift or day off is seen at the next load. | A short TTL cache of the week: it would serve a taken time as free for as long as the TTL, and the next `POST /v1/bookings` would answer `409 TIME_TAKEN` to a visitor who clicked through from this page. |

## 3. Access pattern added

| # | Pattern | Frequency | Index / plan |
|---|---|---|---|
| A1 | Availability for all therapists, 60 minutes, 7 days (this page) | once per `/schedule` load, public; a few hundred a day | `settings` and `therapists` by primary key / seq scan of ≤ 6 rows; bookings: `idx_bookings_therapist_date_live` (partial) |
| A2 | The `therapists` collection, `limit=50` (the page's other read) | once per load | seq scan of ≤ 6 rows, `ORDER BY position, id` (story 2) |

Both are fixed-size reads: the answer is at most 6 × 7 × 23 ≈ 970 start entries (≈ 40 KB before compression, a fifth of the Book page's 31-day read). No unbounded list, no N+1: the live bookings are read in one query for all therapists and the whole range.

## 4. Privacy and retention

- Nothing new is stored, logged or sent. The page's two requests carry no cookie the server needs and no identity; the availability answer holds therapist ids, dates, `HH:MM` starts and `is_free` only (merged §3.9, BOOK-003 AC-2).
- The therapists collection is public by merged §3.5 (`days_off` and shifts are business hours, not personal data).
- A request log line for `GET /v1/availability` holds the request id, route pattern, status and duration; the query string (`minutes`, `days`) is not personal.

## 5. Migration plan

| Direction | What | Safe on a populated table |
|---|---|---|
| Forward | **None.** No file is added under `code/backend/migrations/`. | n/a |
| Backward | **None.** Reverting this story's PRs restores the page's browser-side computation and leaves the schema exactly as story 5 left it. | Yes. |

## 6. Open points (none blocking)

| Point | Owner |
|---|---|
| The BE of this story starts only after story 5's BE is merged (availability). If it is not, Dev rebases on it; this story never re-implements availability. | Dev / orchestrator order |
| If the owner sets `slot_step` to something that does not hit the hour (45 minutes), the "hourly" list shows only the starts that fall on the hour; BOOK-007 says hourly and the page is not changed to guess otherwise. | none |
