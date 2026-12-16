# Service design — Your account: your bookings and cancelling (story 6, module `booking`)

Requirements: BOOK-005, BOOK-006, DATA-007 (as it applies to bookings). Tables: `docs/architecture/erd/your-account-your-bookings-and-cancelling.md` (no schema change). Paths are written without `/api`; the edge strips it.

This story builds **one new endpoint**, `POST /v1/bookings/{id}/cancel` (merged §3.7), proves the customer's reads of `GET /v1/bookings` and `GET /v1/bookings/{id}` (merged §3.5.4) and the refusal of a customer's `PUT`/`DELETE` (merged §3.8), and replaces the UI PR's mock. It extends the merged contract and **uses it unchanged**: no endpoint, error code or `details[].code` is added.

## 1. Endpoints this story builds

| Endpoint | Auth | Built here | Not built here |
|---|---|---|---|
| `POST /v1/bookings/{id}/cancel` | customer (own) | everything (§3) | — |
| `GET /v1/bookings` | customer: own rows | **nothing new**: story 5 mounted the registry entry and `Scope` hook (its B3). This story **tests** the customer's list (§4) | the admin's list screens (stories 2/3) |
| `GET /v1/bookings/{id}` | customer: own; admin: any | **nothing new**: same code path. Tested here (§4) | — |
| `PUT /v1/bookings/{id}`, `DELETE /v1/bookings/{id}` | admin | nothing new; this story asserts a **customer** gets `403` and nothing changes (SC-19) | — |
| `POST /v1/bookings`, `GET /v1/availability` | — | — | story 5 |

The story text lists the two reads as this story's. They are not rebuilt: story 5 had to build them (its confirmation page reads `GET /v1/bookings/{id}`), and building a second copy here would put two `Scope` implementations in one registry. The dependency is recorded: this story's BE branch starts from main **after** story 5's BE merge (or rebases on it); if the registry entry is not there Dev stops and reports it.

## 2. Decisions made at this gate

| # | Decision | Rejected alternative, and why |
|---|---|---|
| A1 | **The mock's shapes are sound and are the contract's.** The paged envelope `{items,total,page,limit}`, a booking record with `id, reference, customer, email, phone, note, treatment, minutes, therapist, date, start, end, price, status, placed_at, updated_at, _source`, and "cancel answers the whole record" are all merged §3.5/§3.7. Components render them unchanged. | — |
| A2 | **The mock's error codes are not the wire's, and the client maps them.** The mock throws `ApiError(409, "NOT_LIVE")` and `ApiError(409, "CUTOFF_PASSED")`; the server answers `error.code = "CONFLICT"` with `details[0].code` = `NOT_LIVE` / `CUTOFF_PASSED` (merged §2.3). The client lifts `details[0].code` into `ApiError.code` for a `409` and keeps `error.code` otherwise. Frontend change: one function in the new client; `my-bookings.ts` already branches on `ApiError.code` and is unchanged. | Changing the contract to a top-level `CUTOFF_PASSED`: breaks the closed catalog every other story reads. |
| A3 | **The page loops pages with `limit=100` and stops when `items.length < limit` of the answer, or when what it holds reaches `total`.** The mock used 50; the server clamps `limit` above 100 to 100 and the answer's `limit` says so, so the loop reads the answer's `limit`, never its own request (merged §2.4). 130 bookings (SC-14) is two requests. | Loop on `items.length < 50` against a server that returns 100: reads page 2 as "short" never, loops one request too many; or worse, stops early if the server clamped lower. |
| A4 | **The list is requested with `sort=-date`** (merged §3.5.4). Ties break by `id`, so paging is stable. The page still sorts "Coming up" soonest first and "Earlier visits" newest first itself (it must: the two groups are cut by `now`, not by the server). | Server-side `status` / `upcoming` filters: the "coming up" rule is a spa-clock rule that exists once, in `isComing`; a second implementation in Go would drift. |
| A5 | **A `GET /v1/bookings` by an admin answers every booking, and the account page must never be the thing that asks.** The route is shared, so the server cannot tell "the admin on /account" from "the admin's management list". Frontend change: `useMyBookings` is called **only when the session's role is `customer`**; for an admin session the page reads nothing and shows the empty panel (an admin has no bookings of their own; the management area is theirs). | Filtering by email in the browser: it would still download every customer's personal data into an admin's account page. Server-side special case for `/account`: no such route exists, and a query flag that narrows an admin would be an owner-like filter on a route we promise ignores them. |
| A6 | **No rate limit on the cancel.** It touches only the caller's own rows, is bounded by the number of bookings the caller has, is replay-safe by its own invariant (merged §2.6: the second is `409 NOT_LIVE`), and the session already costs a sign-in (20/h). A `429` would be a new code on this endpoint. | A per-customer counter: a state machine for a write that cannot be abused. |
| A7 | **The cut-off is judged by the server alone; the page's `mayCancel` is only a hint.** The page reads `settings.cancel_hours` through the public collection read (cached by the data module, merged story 2 S9), which may be stale after the owner changes it (SC-28). That is fine: the button is shown, the request is refused `409 CUTOFF_PASSED`, the page rereads the booking and shows the too-late line (SC-29, already built). A fresh page load reads `settings` again. | Making `settings` uncached for this page: a second data path for a hint. |
| A8 | **The order of the cancel's checks follows merged §2.2 (401 → 403 → 404 → 400 → 409), and the 404 comes from a scoped read taken *before* the body is looked at** (§3.1). | Body check first: a stranger sending a body to someone else's booking would learn "400" and not "404" — one more difference between "mine" and "not mine". |
| A9 | **No `Content-Type` is sent, and none is required, for the cancel.** The merged §2.1 rule (a JSON body must declare JSON) concerns requests with a body; this one has none. | Requiring `application/json` on an empty `POST`: breaks the browser's plain `fetch(url, {method: "POST"})` for no gain. |
| A10 | **Handler and package files are named so none has a base name equal to a collection** (`open_pr` refuses it): `internal/booking/cancel.go` (the pure rule), `internal/server/cancel.go` (the handler), `internal/store/cancel.go` (the transaction). | `bookings.go`: refused by the PR check. |

## 3. `POST /v1/bookings/{id}/cancel`

**Auth** customer (own booking). **Purpose** the booking's customer releases an upcoming booking until the spa's cut-off. Request, success and error tables are merged §3.7; this section pins down what that left open.

**Path** `id` — the booking id, text (`bk-1001`). Any string is accepted by the router; it is only ever a bound parameter. **Query** none: any query parameter is `400 MALFORMED_REQUEST`, detail `UNKNOWN_FIELD` naming it (merged §2.5, fixed-shape endpoint). **Body** none.

### 3.1 Order of work

| Step | Check | Answer | Note |
|---|---|---|---|
| 1 | `auth.RequireCustomer(w, r)` — first line of the handler, before the id, the query or the body is touched | `401 UNAUTHENTICATED`; `403 PERMISSION_DENIED` for an admin, **whatever the id** (an admin cancelling an unknown id is `403`, not `404`) | `500`/`503` if resolving the session failed |
| 2 | Scoped existence read: `SELECT 1 FROM bookings WHERE id = $1 AND user_id = $2` with the session's user | `404 NOT_FOUND` for an unknown id **and** for another customer's booking, one status, one body, one message | no lock held |
| 3 | Query string empty | `400 MALFORMED_REQUEST` + `UNKNOWN_FIELD` | |
| 4 | Body empty: `Content-Length` is absent or `0`, and one read of at most 1 byte from the body returns EOF. Any content, including `{}` and `null`, whatever the `Content-Type` | `400 MALFORMED_REQUEST` | no lock held |
| 5 | The transaction of ERD §3.1: row lock scoped by `user_id` → `settings` share lock → rule → update | `404` if the row vanished since step 2; `409 CONFLICT` with exactly one detail; `200` | |

### 3.2 The rule — `internal/booking.CancelCheck`

A pure function, no HTTP and no SQL, tested without a database:

```go
// CancelCheck returns "" when the booking may be cancelled, else the one code that refuses it.
func CancelCheck(status string, startsAt, now time.Time, cancelHours int) Code
```

| Order | Condition | Code |
|---|---|---|
| 1 | `status` is not `pending` or `confirmed` | `NOT_LIVE` |
| 2 | `startsAt.Sub(now) < time.Duration(cancelHours) * time.Hour` | `CUTOFF_PASSED` |

Strictly less: a start exactly `cancel_hours` away is accepted (SC-26). A start already past is always refused, as `CUTOFF_PASSED` for a `pending`/`confirmed` row. `now` is `bizclock`'s; `time.Now()` is not called anywhere in the path.

### 3.3 Success

`200`, `Cache-Control: no-store`, the record exactly as story 5 §3.4 shows it, with `status: "cancelled"` and a new `updated_at` (RFC 3339 with the spa's offset), read back from the `UPDATE … RETURNING` (no second query). Nothing else about the row changes (SC-34): a test compares every other column before and after.

```json
{
  "id": "bk-1001", "reference": "ST-1001", "customer": "Linh Trần", "email": "linh@example.com",
  "phone": "0905 000 000", "note": "", "treatment": "signature-lotus-facial", "minutes": 60,
  "therapist": "lan-anh", "date": "2026-12-19", "start": "14:00", "end": "15:00", "price": 450000,
  "status": "cancelled", "placed_at": "2026-12-16T10:04:18+07:00",
  "updated_at": "2026-12-16T11:30:02+07:00", "_source": "owner"
}
```

### 3.4 Every error this endpoint can answer

| HTTP | `error.code` | `details[]` | Trigger |
|---|---|---|---|
| 401 | `UNAUTHENTICATED` | — | no session (SC-32) |
| 403 | `PERMISSION_DENIED` | — | admin session (SC-33) |
| 404 | `NOT_FOUND` | — | unknown id, or another customer's booking; identical bodies (SC-31) |
| 400 | `MALFORMED_REQUEST` | `UNKNOWN_FIELD` for a query parameter | any body, any query parameter (SC-34) |
| 409 | `CONFLICT` | `[{ "field": "status", "code": "NOT_LIVE" }]` | status is `cancelled`, `completed` or `no_show` (SC-30, SC-36's loser) |
| 409 | `CONFLICT` | `[{ "field": "start", "code": "CUTOFF_PASSED" }]` | `pending`/`confirmed` and less than `cancel_hours` away (SC-27, SC-28) |
| 500 | `INTERNAL` | — | a query or the update failed; the transaction is rolled back and nothing changes |
| 503 | `UNAVAILABLE` | — | the database refused the connection |

No `422` and no `429` exist here: there is no field to validate and no limit (A6). `message` of a `CUTOFF_PASSED` is display text only; the page shows its own words.

### 3.5 Replay and concurrency

A repeat of a successful cancel is `409 NOT_LIVE` and changes nothing. Two simultaneous cancels of one booking queue on the row lock: exactly one is `200`, the other `409 NOT_LIVE` (SC-36). The test starts two goroutines released together and asserts one 200, one 409, and `updated_at` set once.

## 4. The customer's reads and refusals — what is proved here

No handler is written for these (§1); the tests are.

| Request | Answer | SC |
|---|---|---|
| `GET /v1/bookings` as a customer with 2 upcoming + 3 earlier rows, another customer holding 4 more | `200`, `total: 5`, only own rows; `Cache-Control: no-store` | 1, 2 |
| the same with `?email=<other>` | `200`, still only own rows (the `email` filter is dropped for a customer) | 3 |
| the same with `?customer=<other's name>` or `?q=<other's name>` | `200`, `items: []` — the filters only narrow the own rows | 3, 18 |
| the same with `?user_id=<other's uuid>` | `422 VALIDATION_FAILED`, `UNKNOWN_FIELD` naming `user_id`; nothing of anyone's returned | 3, 18 |
| `GET /v1/bookings` without a session | `401 UNAUTHENTICATED` | 4 |
| `GET /v1/bookings?sort=-date&page=1&limit=100`, then `page=2`, for 130 own rows | 100 then 30 items, `total: 130`, answer's `limit: 100`, no row twice | 14 |
| `GET /v1/bookings?limit=500` | answer's `limit` is `100` (merged §2.4) | 14 |
| `GET /v1/bookings/{id}` — own | `200`, the record | 17 |
| `GET /v1/bookings/{id}` — another's, and — unknown | `404 NOT_FOUND`, **byte-identical bodies** except `request_id` | 17, 18 |
| `PUT /v1/bookings/{id}` and `DELETE /v1/bookings/{id}` as the owning customer, including `{"status":"cancelled"}` | `403 PERMISSION_DENIED`; the row is unchanged | 19 |
| a booking cancelled through §3, then `GET /v1/availability` for its therapist and day | the start is `is_free: true`; a second customer's `POST /v1/bookings` for it is `201` | 23 |

`user_id` is absent from every body above; a test marshals each and searches for the uuid.

## 5. Frontend swap (one module)

The UI's mock is `src/lib/mock/your-account-your-bookings-and-cancelling.ts`; its only importer is `src/lib/my-bookings.ts`. The swap:

| Change | Detail |
|---|---|
| **New client** | `src/lib/your-account-your-bookings-and-cancelling.ts` (the repository's `src/lib/{story-slug}.ts` convention) exporting `PAGE_LIMIT = 100`, `ApiError`, `listBookingsPage(page)`, `getBooking(id)`, `cancelBooking(id)`. The mock's **`email` argument is removed from all three**: the session is the cookie. |
| Calls | `GET {API}/v1/bookings?sort=-date&page={n}&limit=100`; `GET {API}/v1/bookings/{id}`; `POST {API}/v1/bookings/{id}/cancel` with **no body and no `Content-Type`** (A9). `{API}` is `VITE_API_URL` or `/api`; the cookie travels as it does for the session endpoints (`credentials: "same-origin"`, the default). Each call is bound to an `AbortController` of the effect, and a 15 s timeout. |
| Error mapping (A2) | Not ok → read `{ error: { code, details } }`. For `409` the client sets `ApiError.code` to `details[0].code` (`NOT_LIVE` / `CUTOFF_PASSED`); for any other status it is `error.code`. A `fetch` that rejects (offline, refused, timeout), and `502`/`503`/`504`, become `ApiError(0, "UNAVAILABLE")`. `500` is `ApiError(500, "INTERNAL")`. A body that is not the envelope falls back to the status alone. |
| `my-bookings.ts` | Imports the new client instead of the mock; drops its `email` parameter (`useMyBookings(initial?)`). The loop reads the answer's `limit` and stops at `items.length < limit` **or** when the count held reaches `total` (A3). In `cancel`, `INTERNAL` is treated like `UNAVAILABLE` → `"unreachable"` (the transaction rolled back; the page's "we could not reach the server, so nothing was cancelled" line is true for both). `401` is treated as signed out: the session module's refresh is called so the guard redirects to `/sign-in?next=/account`. `404` on the reread removes the card (already built). |
| `pages/Account.tsx` | `AccountView` still gets `email` and `name` from the session **for display only**. A session with role `admin` renders the page without calling the hook (A5): the hook's data source is not started; the empty panel shows. The demo branch (`DEMO_GUEST`, `?demo=1`) reads nothing from the API: with no session the page redirects as for a guest; `useDemo` is left in place for other pages. |
| Deleted | `src/lib/mock/your-account-your-bookings-and-cancelling.ts`. `collections().bookings` is no longer read by this page. |
| Unchanged | `AccountBookingCard.tsx`, `AccountPastBookings.tsx`, `content.json`, `App.tsx`, `theme.css`, `index.css`. The booking record's TypeScript type (`Booking`) already holds every field of §3.3. |

The client is covered by a unit test with a stub `fetch`: the three URLs, no body and no `Content-Type` on the cancel, the `409` mapping to `NOT_LIVE` and `CUTOFF_PASSED`, a rejected `fetch` to `UNAVAILABLE`, and the page loop (two pages for `total: 130`, `limit: 100`).

## 6. Traceability

| SC | Proved by |
|---|---|
| 1–3, 17, 18 | §4 list and by-id tests (store + HTTP) |
| 4, 32 | HTTP test: no cookie on the list and on the cancel → `401` |
| 5 | story 3's sign-out; the page calls it (UI) |
| 6–13, 15, 16 | UI, already built; the swap must not change them |
| 14 | §4 paging test + client loop test |
| 19 | §4 `PUT`/`DELETE` test |
| 20–22, 24, 25, 37 | UI against the real endpoint (browser run of the story) |
| 23 | §4 availability-after-cancel test |
| 26–28 | `CancelCheck` table test with `cancel_hours` 4 / 24 and the boundary (3:59, 4:00, 4:01), plus an HTTP test that changes `settings.cancel_hours` between two requests with no restart |
| 29, 35 | client/hook test: `409 CUTOFF_PASSED` → reread → too-late line; rejected `fetch` → question stays open |
| 30 | HTTP test: cancel of `cancelled`, `completed`, `no_show` → `409 NOT_LIVE`; the row unchanged |
| 31 | HTTP test: customer B cancels A's booking → `404`, A's row unchanged, body equals the unknown-id body |
| 33 | HTTP test: admin → `403`, also for an unknown id |
| 34 | HTTP test: body `{}`, body `{"status":"x"}`, `?x=1` → `400`; a column-by-column comparison shows only `status` and `updated_at` changed |
| 36 | the two-goroutine test of §3.5 |

## 7. Migration plan

None — see the ERD file §6. No file is added under `code/backend/migrations/`; reverting this story leaves the schema as story 5 left it.
