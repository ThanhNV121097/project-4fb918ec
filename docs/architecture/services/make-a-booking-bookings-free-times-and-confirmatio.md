# Service design — Make a booking: bookings, free times and confirmation (story 5, module `booking`)

Requirements: BOOK-001, BOOK-002, BOOK-003, BOOK-004 (and DATA-006, DATA-007 as they apply to bookings). Tables: `docs/architecture/erd/make-a-booking-bookings-free-times-and-confirmatio.md` (no schema change). Paths are written without `/api`; the edge strips it.

This story builds the booking endpoints of the merged contract — `POST /v1/bookings` (§3.6), `GET /v1/availability` (§3.9) and the `bookings` rows of the generic read and write layer (§3.5.4, §3.8) — and replaces the UI PR's mock. It extends the merged contract and **uses it unchanged**: no endpoint, error code or `details[].code` is added. What it adds is the precision needed to build and test them, and the frontend swap.

## 1. Endpoints this story builds

| Endpoint | Auth | Built here | Not built here |
|---|---|---|---|
| `POST /v1/bookings` | customer | everything (§3) | — |
| `GET /v1/availability` | none | everything (§4) | — |
| `GET /v1/bookings/{id}` | own customer or admin | the route, `Scope`, the 401/404 rules (§5.1) | — |
| `GET /v1/bookings` | admin; customer own rows | the same registry entry serves it (§5.1), **tested here as admin** | the customer's list is proved and used by story 6 |
| `PUT /v1/bookings/{id}`, `DELETE /v1/bookings/{id}` | admin | the `bookings` registry rules and the lock (§5.2) | the management screens (stories 2/3) |
| `POST /v1/bookings/{id}/cancel` | customer (own) | — | story 6 |

Registered beside the generic routes; the literal paths `/v1/availability` and `POST /v1/bookings` beat `{collection}` in `ServeMux`. A `POST /v1/bookings` from an admin is `403` here and **never** falls through to the generic add (merged §3.8).

## 2. Decisions made at this gate

| # | Decision | Rejected alternative, and why |
|---|---|---|
| B1 | **The availability answer is the merged §3.9 envelope** (`therapists[].days[].times[].is_free`). The UI mock's `useBusy()` returns *raw held bookings* (`therapist, date, start, end, minutes, status`) and the page computes free times in the browser with `slotsFor`/`anySlots`; that mock is **not** the contract and is not carried over. The rules then live in one place, the server's, and a time shown free is bookable by construction (BOOK-003 rule 3). Frontend impact: §7. | Serving held bookings as "busy" rows: a second copy of the rules in TypeScript that can drift from Go, and `status`, `end` and `minutes` of a stranger's booking on the wire (BOOK-003 AC-2 forbids status). |
| B2 | **One rule function, `Evaluate`, decides both endpoints** (§6). Availability calls it for every offered start and reports `is_free = (Evaluate == nil)`; `POST` calls it once. No handler repeats a rule. | Two implementations tested against each other: the second one is the bug. |
| B3 | **Story 5 mounts `bookings` in the generic registry** — fields from `schema.json` (the parity test stops excluding it), the `Private` flags, the `Scope` hook (customer → own rows, admin → all, guest → 401), the `PUT` rules of §5.2 — and removes story 2's S1 "bookings is not served" exemption. This moves the `Scope` hook from story 6 (as story 2's hand-off table put it) to here, because `GET /v1/bookings/{id}` for the owning customer is this story's acceptance (SC-33…SC-36) and is the same code path as the list. Story 6 adds only `POST /v1/bookings/{id}/cancel` and the customer's-list tests. | Serve by-id here and forbid the customer's list until story 6: a branch that exists only to be deleted. |
| B4 | **The 20-an-hour limit counts rows in the database** (ERD E2), checked before the body is read and again under the customer lock. | `ratelimit.New(20, time.Hour)`: counts attempts, resets on restart. |
| B5 | **"Any available" is resolved by the browser, never the server.** `POST` always names a therapist (merged §3.6). The browser picks the **first therapist, in the order of the availability answer (= team order), who is free at that start**. | A server-side "any" value: a second assignment rule and an unpredictable therapist after the guest saw a name on the tile. |
| B6 | **`days` is capped at 62 (merged §3.9) while `settings.days_ahead` may be up to 365.** The Book page asks for `min(days_ahead + 1, 62)` days. With the seeded 30 this is exactly SC-23's "all days-ahead + 1"; an owner who sets `days_ahead` above 61 gets a 62-day picker, while the server would still accept a later day by direct request. | Raising the cap to 366: ≈1.6 MB per read (366 × 6 × 24 starts). Paging "show more days" into several reads: machinery for a setting the owner has not asked for. Raised to PM (§10). |
| B7 | **`GET /v1/availability` with `therapist` and `treatment`** answers `422 NOT_ONE_OF` on `therapist` only when that therapist does not give the treatment's kind of care; a therapist who gives it but is `away` yields `"therapists": []` (the merged text: "with `treatment`, qualified `live` therapists only"). The Book page never sends `therapist`: it reads all qualified therapists once and filters in the browser, so choosing a therapist costs no request. | Including the away therapist with empty days: contradicts "live only". |
| B8 | **The booking client is `src/lib/make-a-booking-bookings-free-times-and-confirmatio.ts`** (the repository's `src/lib/{story-slug}.ts` convention), not `src/lib/booking.ts` as the story text says: `booking.ts` already exists and holds the pure date/slot helpers that other pages import. | Adding fetch code to `booking.ts`: mixes the network into a file that tests run without one. |
| B9 | **Every `409` is one outcome on the page** ("Somebody has just taken that time…", merged §3.6 notes); the page branches on status, not on `details[].code`. The codes exist for the API's other consumers and for tests. | A line per code: eleven new strings the SRS did not ask for. |

## 3. `POST /v1/bookings`

**Auth** customer only. **Purpose** a signed-in customer confirms a treatment, a therapist and a free time. Request, success and error tables are merged §3.6; this section pins down what that left open.

### 3.1 Order of work (the check order of merged §2.2, step by step)

| Step | Check | Answer | Note |
|---|---|---|---|
| 1 | `auth.RequireCustomer(w, r)` — first line of the handler, before the body is touched | `401 UNAUTHENTICATED`; `403 PERMISSION_DENIED` for an admin (nothing is read, counted or saved, whatever the choice) | `500`/`503` if resolving the session failed |
| 2 | The hourly count of ERD §3.2, by the session's user | `429 RATE_LIMITED` + `Retry-After` | Runs **before** the body is read, so a 21st request with a malformed body is `429`, not `400` |
| 3 | `Content-Type: application/json`, one JSON object ≤ 1 MiB (`apikit.Decode`), into a struct of the eight request fields plus the nine ignored names (`id`, `reference`, `status`, `price`, `email`, `end`, `placed_at`, `updated_at`, `_source`) typed `json.RawMessage` | `400 MALFORMED_REQUEST` (+ `UNKNOWN_FIELD` for a name the contract does not define, `INVALID_TYPE` for a wrong JSON type of a defined field) | The nine ignored names are decoded and **discarded**: SC-3 |
| 4 | Field values, all of them, then the two reference lookups | `422 VALIDATION_FAILED`, every failing field in `details`, in the order below | Nothing is locked yet |
| 5 | The transaction of ERD §3.1: customer lock → recount → therapist lock → `FOR SHARE` reads → `Evaluate` → insert | `409 CONFLICT` with exactly one detail; `429` if the recount finds 20 (another request of this customer won the race) | |

### 3.2 Step 4 — field rules (`details[]`, in this order; one detail per field)

| Field | Rule → detail code |
|---|---|
| `treatment` | absent or blank → `REQUIRED`; no such id → `UNKNOWN_REFERENCE`; status `draft` → `TREATMENT_NOT_BOOKABLE` (SC-13) |
| `minutes` | absent or `0` → `REQUIRED`; not 60 or 90 → `NOT_ONE_OF`. (Whether *this treatment* offers it is a **409** rule, `LENGTH_NOT_OFFERED`, not a 422.) |
| `therapist` | absent or blank → `REQUIRED`; no such id → `UNKNOWN_REFERENCE` |
| `date` | absent → `REQUIRED`; not a real `YYYY-MM-DD` day (`2026-02-30`) → `INVALID_FORMAT` |
| `start` | absent → `REQUIRED`; not `HH:MM` with `00:00`–`23:59` → `INVALID_FORMAT` |
| `customer` | trimmed blank → `REQUIRED`; over 80 characters (runes) → `TOO_LONG` |
| `phone` | trimmed blank → `REQUIRED`; over 30 → `TOO_LONG` |
| `note` | absent = `""`; trimmed over 300 → `TOO_LONG` (SC-17: 301 is refused naming `note`, 300 is accepted) |

### 3.3 Step 5 — the 409 rules, in the merged order

`Evaluate` (§6) returns the **first** failing rule. `details[0]` is `{ field, code, message }`; `field` names what the guest would change:

| Code | `field` | Fails when |
|---|---|---|
| `LENGTH_NOT_OFFERED` | `minutes` | `minutes` is neither `treatments.minutes` nor a non-zero `minutes_long` |
| `THERAPIST_UNQUALIFIED` | `therapist` | the treatment's `category` is not in the therapist's `categories` |
| `THERAPIST_AWAY` | `therapist` | therapist `status = 'away'` |
| `NOT_WORKING_DAY` | `date` | the weekday of `date` is not in the therapist's `days` |
| `DAY_OFF` | `date` | `date` is in the therapist's `days_off` |
| `TOO_SOON` | `start` | the start instant is before `now + lead_minutes` (a day already past included). Exactly `lead_minutes` away is accepted |
| `TOO_FAR` | `date` | `date` is later than today + `days_ahead` days. Exactly `days_ahead` away is accepted |
| `OUTSIDE_HOURS` | `start` | start before `settings.open`, or end after `settings.close`. Ending exactly at closing is accepted |
| `OUTSIDE_SHIFT` | `start` | start before the therapist's `shift_start`, or end after `shift_end`. Ending exactly at shift end is accepted |
| `NOT_A_START_TIME` | `start` | `start − max(open, shift_start)` is not a whole multiple of `slot_step` |
| `TIME_TAKEN` | `start` | a live booking of the therapist overlaps `[start − buffer_minutes, end + buffer_minutes)` — see §6; also the answer to SQLSTATE `23P01` |

`Retry-After` is set only on `429`. A refused attempt writes nothing and takes no number from `booking_number_seq` (ERD E6).

### 3.4 Success

`201`, `Location: /v1/bookings/bk-1001`, `Cache-Control: no-store`, the record exactly as merged §3.5.5/§3.6 shows it — `id, reference, customer, email, phone, note, treatment, minutes, therapist, date, start, end, price, status, placed_at, updated_at, _source`. It is read back from the insert's `RETURNING` (no second query), with `start`/`end` as `HH:MM` and instants as RFC 3339 with the spa's offset. `user_id`, `starts_at`, `ends_at`, `position` never appear.

### 3.5 Every error this endpoint can answer

| HTTP | `error.code` | `details[]` | Trigger |
|---|---|---|---|
| 401 | `UNAUTHENTICATED` | — | no session (SC-14) |
| 403 | `PERMISSION_DENIED` | — | admin session (SC-14) |
| 429 | `RATE_LIMITED` | — (`Retry-After`) | 20 bookings created in the trailing hour (SC-19) |
| 400 | `MALFORMED_REQUEST` | `UNKNOWN_FIELD` / `INVALID_TYPE` where it applies | wrong content type, not an object, over 1 MiB, an undefined field, a wrong JSON type |
| 422 | `VALIDATION_FAILED` | `REQUIRED`, `TOO_LONG`, `NOT_ONE_OF`, `INVALID_FORMAT`, `UNKNOWN_REFERENCE`, `TREATMENT_NOT_BOOKABLE` per §3.2 | any field rule (SC-13, SC-17) |
| 409 | `CONFLICT` | one of the eleven codes of §3.3 | a choice rule (SC-6 … SC-12) |
| 500 | `INTERNAL` | — | a query or the insert failed; the transaction is rolled back and nothing is saved |
| 503 | `UNAVAILABLE` | — | the database refused the connection |

**Replay and double-click** — an identical second request is `409 TIME_TAKEN` (merged §2.6); two tabs of one customer are serialised by the customer lock. The Book page also disables the button while saving.

## 4. `GET /v1/availability`

**Auth** none. Request, envelope and error tables are merged §3.9. Pinned down:

### 4.1 Query handling

| Step | Rule |
|---|---|
| 1 | Any parameter other than `minutes`, `days`, `from`, `treatment`, `therapist` → `400 MALFORMED_REQUEST`, `UNKNOWN_FIELD` naming it (SC-32). A repeated parameter is `400` too. |
| 2 | An empty value of `from`, `treatment` or `therapist` is the same as absent. An empty `minutes` or `days` is absent, hence `REQUIRED`. |
| 3 | Values, all of them: `minutes` `REQUIRED` / `INVALID_TYPE` (not an integer) / `NOT_ONE_OF` (not 60, 90); `days` `REQUIRED` / `INVALID_TYPE` / `OUT_OF_RANGE` (outside 1–62); `from` `INVALID_FORMAT` (not a real day); then `treatment` `UNKNOWN_REFERENCE` / `TREATMENT_NOT_BOOKABLE`, and `NOT_ONE_OF` on `minutes` when the treatment does not offer that length; `therapist` `UNKNOWN_REFERENCE`, and `NOT_ONE_OF` on `therapist` when it does not give the treatment's kind of care (B7). → `422`, every failing parameter in `details`, each naming it (SC-32). |
| 4 | `from` defaults to the spa's today (`bizclock`). A day before today is allowed; every start on it is `is_free: false`. |

### 4.2 Algorithm

Four reads in total — `settings`, the therapists (all, `ORDER BY position, id`, or the one asked for), the treatment (when given), and **one** live-bookings query for the whole range and all visible therapists (ERD §3.3, `ANY($1::text[])`, `date BETWEEN from − 1 AND from + days`). Everything after is in memory:

1. Visible therapists: with `treatment`, those giving its `category` **and** `status = 'live'`; without it, all (an `away` one is present with empty `times`); a named `therapist` narrows to that one.
2. For each therapist and each of the `days` consecutive days, `times = Offered(settings, therapist, minutes, day)`: empty when the therapist is `away`, does not work that weekday or has the day off; else every `slot_step` minutes from `max(open, shift_start)` while `start + minutes ≤ min(close, shift_end)`, ascending (SC-28: a 13:00–21:00 therapist gives 13:00…20:00 at 60 minutes and 13:00…19:30 at 90).
3. For each offered start, `is_free = Evaluate(…) == nil` with the live bookings of **that therapist** (B2). Offered starts cannot fail `OUTSIDE_HOURS`, `OUTSIDE_SHIFT` or `NOT_A_START_TIME`, so in practice `is_free` is false for `TOO_SOON`, `TOO_FAR` and `TIME_TAKEN` only — which is why days outside the booking window list their starts, all taken.

The answer contains therapist ids, dates, `HH:MM` starts and `is_free` and **nothing else**: no booking id, reference, name, email, phone, note, price or status (SC-27). A test serialises the answer for a database holding a booking named "Linh Trần" with a note and asserts none of those strings, nor `bk-`, `ST-`, `pending`, `confirmed` or the word `price`, occurs in it. `Cache-Control: no-store`; an owner's edit shows at the next read (SC-31).

**Size** — the Book page's read is 31 days × up to 6 therapists × ≤ 23 starts ≈ 4,300 entries ≈ 190 KB of JSON before compression; the edge compresses it (merged §6 non-functional targets). Fixed by the contract, accepted: a smaller shape would change the endpoint This week also uses.

### 4.3 Errors

As merged §3.9: `400 MALFORMED_REQUEST`, `422 VALIDATION_FAILED`, `500 INTERNAL`, `503 UNAVAILABLE`. No `401`/`403`: public.

## 5. `bookings` through the generic layer

### 5.1 Reads — `GET /v1/bookings`, `GET /v1/bookings/{id}`

The registry entry's `Scope(user auth.User) Scope` returns `{Deny, Where, Arg}`: a guest is refused with **401 before any SQL**; a customer gets `user_id = $n` with the session user's uuid; an admin gets no predicate. The list and the by-id read share it, so the rule cannot differ between them.

| Caller | by id | list |
|---|---|---|
| Guest | `401 UNAUTHENTICATED` (SC-34) | `401` |
| Customer, own booking | `200`, the record (§3.4 shape) (SC-33) | `200`, own rows only; the `email` filter is ignored (merged §3.5.4) |
| Customer, another's id **or** an unknown id | `404 NOT_FOUND` — same status, body and message for both (SC-35) | — |
| Admin | `200` any booking (SC-36) | `200` every row, every filter |

Both carry `Cache-Control: no-store` (they hold personal data). A query parameter on the by-id read is `400` (merged §3.5.3). The record holds the private fields only because the caller is its customer or an admin; no public response ever does (DATA-007 AC-7).

### 5.2 Writes — admin only (`PUT`, `DELETE`)

As merged §3.8, with the lock and the checks of ERD §3.5: `PUT` takes the therapist advisory lock for the resulting therapist, then the row lock; changes only the keys sent among `customer, email, phone, note, treatment, minutes, therapist, date, start, status`; re-derives `end`, `starts_at`, `ends_at`; leaves `price`, `reference`, `placed_at` and `user_id` as stored; and refuses a result that overlaps another live booking of that therapist with `409 CONFLICT` / `TIME_TAKEN` (reviving a cancelled booking into a taken time included). The lead-time, days-ahead, shift, hours and gap rules are **not** applied to the owner. `DELETE` is a hard delete: `204`, a later read is `404`. A customer's `PUT`/`DELETE` is `403` (merged §3.8). `POST /v1/bookings` is the §3 handler, never the generic add.

## 6. The shared rule function — `internal/booking`

One package, no HTTP and no SQL in it (pure functions of values), so it is tested without a database and cannot be bypassed by a handler. The package is named in the merged contract; **no file in it or in `internal/server` has a base name equal to a collection name** (`booking.go`, `bookings.go`), which `open_pr` refuses — use `rules.go`, `free.go`, `place.go`, `reserve.go`.

```go
// Rules is settings as the rule function needs it.
type Rules struct {
    Open, Close            time.Duration // minutes from midnight, spa-local
    SlotStep, Buffer       time.Duration
    Lead                   time.Duration
    DaysAhead              int
}
type Held struct{ Start, End time.Time } // a live booking of ONE therapist, instants

// Evaluate returns the first failing rule in the merged order, or "" if the start is bookable.
func Evaluate(r Rules, tr Therapist, tm Treatment, minutes int, day Date, start Clock, held []Held, now time.Time, loc *time.Location) Code

// Offered lists the starts of a therapist and day (§4.2 step 2); empty when not working.
func Offered(r Rules, tr Therapist, minutes int, day Date) []Clock
```

Rules, in the order of §3.3. All local-clock comparisons use minutes from midnight; the lead and the clash use **instants** built once with `loc` (no `time.Now()` anywhere: `now` is `bizclock`'s).

- `TOO_SOON`: `startInstant < now + Lead` (strict: exactly `Lead` away is bookable). `TOO_FAR`: `day > today + DaysAhead`.
- `TIME_TAKEN`: for each held booking, a clash when `startInstant − Buffer < held.End && held.Start < endInstant + Buffer` (strict both sides: a booking that begins exactly `Buffer` after the held one ends is accepted).
- `OUTSIDE_HOURS` before `OUTSIDE_SHIFT` before `NOT_A_START_TIME`: a 21:30 start for 60 minutes is `OUTSIDE_HOURS` although 21:30 is on the grid.

Worked values the tests pin (open 09:00, close 21:00, step 30, buffer 15, lead 120, days ahead 30; a held booking 14:00–15:00; therapist shift 09:00–21:00 unless stated):

| Request | Answer | SC |
|---|---|---|
| 60 min at 15:00 / 13:00 | `TIME_TAKEN` | 6 |
| 60 min at 15:30 / 12:30 | accepted | 6 |
| 60 min at 15:10 | `NOT_A_START_TIME` | 6 |
| 60 min at 21:30 | `OUTSIDE_HOURS`; 20:00 is accepted (ends at close) | 9 |
| 90 min at 16:00, shift ends 17:00 | `OUTSIDE_SHIFT`; 15:30 is accepted (ends at shift end) | 9 |
| now 10:00 today: 11:00 / 12:00 | `TOO_SOON` / accepted | 11 |
| today + 31 days / today + 30 days | `TOO_FAR` / accepted | 11 |
| 90 min on a 60-only treatment | `LENGTH_NOT_OFFERED` | 12 |
| the held booking is `cancelled` | 14:00 accepted | 7 |

**Concurrency proof** (SC-8): a test starts two goroutines, with two different customers, each running the full §3.1 transaction for the same therapist and start, released together by a barrier; exactly one `201` and one `409 TIME_TAKEN`, one row. A second case does the same with overlapping but different starts. A third runs it with the exclusion constraint dropped in the test database, proving the lock alone holds (ERD E8).

**Free equals bookable** (SC-31): a property test reads `/v1/availability` for a fixture week and then POSTs **every** start it marked `is_free: true` as a fresh customer on a fresh database (and every `false` one for a non-window reason expects a 409), asserting the two never disagree.

## 7. Frontend: what changes when the mock goes

The UI PR (#18) was reviewed for isolation, not for content; its mock was read here. The pages, copy and states are right and stay. The mock's **data shape** is not the contract (B1), so the swap is one client module plus two small edits of how `Book.tsx` reaches the pure helpers — still no new design and no token change.

| Mock (UI PR #18) | Contract | Decision and frontend change |
|---|---|---|
| `useBusy(): Busy[]` — held bookings with no names, the browser computes free times (`slotsFor` / `anySlots`, `stillFree`) | `GET /v1/availability` answers `is_free` per start | **`useAvailability(treatmentId, minutes)`** replaces it (below). `selection.ts` stops calling `slotsFor`/`anySlots`/`stillFree`. `lib/booking.ts` keeps every export (`Schedule.tsx` still imports `slotsFor` until story 7's BE lands); only the `Busy` type is deleted when nothing imports it. |
| `submitBooking` — `{kind: "saved"\|"taken"\|"too_many"\|"failed"}`, calls `stillFree` then `saveRecord` | `POST /v1/bookings` | **Same signature and `Outcome` type**; the body is built here and sends **only** the eight request fields — never `status`, `price`, `email`, `reference`. `selection.newBooking` and `stillFree` are deleted, and `Book.tsx` imports nothing but `resolve`, `Choice` from `selection.ts`. |
| `useBooking(id, session, demo)` — `useRecord` plus a client-side "is it mine" test on `email` | the server decides (`401`/`404`) | **Same signature**; the body is `useRecord<Booking>("bookings", session \|\| demo ? id : undefined)` and returns `{ booking: item, loading }`. The `mine` test is deleted: ownership is the server's, so another customer's booking is a `404` and `item` is `undefined` → the existing `Missing` screen (SC-35). With no session the page's `Navigate` runs without a request (SC-34). |
| `Outcome` has no 401 or 403 | a session may expire while the page is open | `401`, `403`, `400`, `422`, `5xx`, a body that is not JSON and `fetch` throwing all become `{ kind: "failed" }` (SC-20). The page has no per-field copy for a 422 and the SRS asks for none. |
| the page says nothing while records load | the first availability read takes a round trip | `useAvailability` returns `{ data, loading }`; `Book.tsx` does not draw `pages.book.no_days` while `loading` (it would flash "Nobody is free…" before the answer). |

**New client module** — `src/lib/make-a-booking-bookings-free-times-and-confirmatio.ts`, replacing `src/lib/mock/make-a-booking-bookings-free-times-and-confirmatio.ts` (deleted). Uses the data module's base (`import.meta.env.VITE_API_URL ?? "/api"`, trailing slash trimmed, then `/v1/…`) and `credentials: "include"`. Exports `useAvailability`, `submitBooking`, `useBooking`, and the types `Outcome`, `Guest`, `Availability`.

| Function | Behaviour |
|---|---|
| `useAvailability(treatmentId, minutes)` | With no treatment or no `settings` yet: no request, `{ data: null, loading: false }`. Else one `GET /v1/availability?minutes=<m>&days=<min(settings.days_ahead + 1, 62)>&treatment=<id>` (no `from`: the server's today; no `therapist`: B7), tracked like the data module's reads, aborted when the inputs change. A module-level version counter, bumped by `submitBooking` on `saved` and on `taken`, makes every mounted `useAvailability` fetch again — so the page "refreshes the times" after a 409 (SC-15) without `Book.tsx` calling anything. A failed read leaves `data` as it was and draws as for no times. |
| `submitBooking({ choice, guest, session, settings })` | `POST /v1/bookings` with `{ treatment, minutes, therapist: choice.assigned.id, date, start, customer: guest.name.trim(), phone: guest.phone.trim(), note: guest.note.trim() }` and `Content-Type: application/json`. No session, an admin session or `choice.assigned` missing: returns `failed` **without a request** (SC-18). `201` → `{ kind: "saved", id: body.id }`; `409` → `taken`; `429` → `too_many`; anything else → `failed`. |
| `useBooking(id, session, demo)` | as the table above. |

**`selection.ts`** — `resolve` takes `availability: Availability | null` in place of `bookings`. To ask for availability the page needs the treatment and length *before* `resolve`, so the first half of `resolve` is exported as `chosen(params, treatments) → { treatment, minutes }` and `resolve` calls it. From the answer, `slotsOn(day)` is: over the therapists of the pool (`picked` if any, else `who`), for each `start` of that day in ascending order, `free` when **any** pool therapist has `is_free` at it, and `therapist` the **first in the answer's order** who does (B5). `days` is the answer's own `from` plus `days` days — not the browser's clock — so the picker can never offer a day the server did not list; `free(day)` is "some slot of `slotsOn(day)` is free". `price`, `who`, `picked` and `assigned` are unchanged.

**Files the BE PR touches in the frontend** (and no others): the new client module; the deleted mock; `src/lib/selection.ts`; `src/pages/Book.tsx` (import path, `useAvailability`, `chosen`/`resolve` call, the `loading` guard, no `stillFree`/`saveRecord`); `src/pages/Booking.tsx` (import path); `src/lib/booking.ts` (delete the `Busy` type only if unused); `src/test/selection.test.ts` (its `stillFree` and `newBooking` cases go; `resolve` is exercised with an availability fixture); and nothing in `App.tsx`, `content.json` (the three keys are the UI PR's), `theme.css` or `index.css`. `src/test/booking.test.ts` stays as it is.

**Guest flow** (SC-4, SC-5) is entirely client-side and already built: "Sign in to confirm" goes to `/sign-in?next=<pathname+search>`; `safeNext` (story 4) must return a same-site path **with its query string** untouched. The Verify step proves it end to end with all four choices.

**Reading the confirmation** — after `201` the page navigates to `/booking/<id>`; `useRecord` reads `GET /v1/bookings/<id>` fresh, so the page shows what the server stored, not what the browser sent (SC-33, AC-12).

## 8. Where code lives

| File | Contents |
|---|---|
| `internal/booking/rules.go` | `Rules`, `Evaluate`, `Offered`, the code constants and their messages (pure) |
| `internal/booking/free.go` | the availability assembly over loaded values (pure) |
| `internal/booking/place.go` | the store: the insert transaction (locks, recount, `FOR SHARE` reads, insert, error mapping), the live-bookings queries, the owner's `PUT` hook |
| `internal/server/reserve.go` | `POST /v1/bookings` handler: guard, count, decode, field rules, store call, responses |
| `internal/server/availability.go` | `GET /v1/availability` handler |
| `internal/records/…` | the `bookings` registry entry, `Scope`, the `PUT` hook; the parity test no longer excludes `bookings`; story 2's "bookings is 404" exemption and its test are replaced by "guest → 401" |
| `server.routes` | two added lines: the two fixed routes, ahead of `{collection}` |

Nothing is added to `internal/ratelimit` (B4). `.env.example` gains nothing; no secret is needed (`BUSINESS_TIMEZONE` and the test clock `BUSINESS_NOW` already exist).

## 9. Which acceptance criteria are proved where

| SC | Proved by |
|---|---|
| 1, 2, 3, 13, 14, 17, 19 | backend integration tests on `POST /v1/bookings` (real Postgres via `TEST_DATABASE_URL`, session cookies from the owner story's test helper): 201 and the stored row (email from the session, status from `auto_confirm`, `end_time`, price for the length, `ST-1001` then `ST-1002`); the nine ignored names stored as the server's; 401, 403 with an unchanged row count, 422 naming `note`, the 21st booking `429` with `Retry-After` and no row; a refused attempt takes no number |
| 6, 7, 9, 10, 11, 12 | `internal/booking` unit tests of `Evaluate` (the table of §6, including each boundary on both sides) plus one HTTP-level case per 409 code asserting `details[0].code` and that nothing was saved |
| 8 | the two-goroutine barrier tests of §6 |
| 27, 28, 29, 30, 31, 32 | availability handler tests: signed-out 200; the serialised-body privacy test; the 13:00–21:00 times at 60 and 90; day-off and away empty; `treatment` filters therapists; the 14:00–15:00 booking and its cancellation; lead time; the 422 and 400 cases naming the parameter; the free-equals-bookable property test; an owner `PUT` of a shift or a day off visible at the next read |
| 33, 34, 35, 36 | by-id handler tests: owner customer 200, guest 401, another customer and an unknown id 404 with byte-identical bodies, admin 200; the same predicate in the list (admin sees all; a customer's list holds only own rows even with `?email=` of another) |
| 4, 5, 15, 16, 18, 20, 21, 22, 23, 24, 25, 26, 37 | frontend tests (`resolve` with an availability fixture; `submitBooking` against a stubbed `fetch`: the body holds exactly the eight keys, `409`/`429`/`500`/throw map to `taken`/`too_many`/`failed`/`failed`; admin and signed-out send nothing) and the browser flows at Verify |

Fixtures are written as literals in `_test.go` files; nothing is named after a booking collection and no `INSERT INTO bookings` exists outside tests.

## 10. Open points (none blocking)

| Point | Owner |
|---|---|
| B6: the owner's form allows `days_ahead` up to 365 (story 2) while availability reads at most 62 days. Suggest the form cap `days_ahead` at 60 so the picker and the rule agree. | PM, a one-line change to story 2's `settings` rule |
| The `409` messages are display text for the API's own consumers; the Book page ignores them (B9). | none |
| `bookings.email` is a snapshot; a customer who later changes their account email keeps their old bookings readable (they are matched by `user_id`, not by email). | none |
