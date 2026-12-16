# Service & Interface Design — Sen Trắng Spa

Last updated: 2026-12-16
Source: `docs/auth/SRS.md`, `docs/booking/SRS.md`, `docs/data/SRS.md`, `docs/site/SRS.md`, `docs/architecture/erd.md`, `docs/architecture/overview.md`

This is the contract the frontend and the backend are both built against. Every path is written as the backend mounts it, **without `/api`**: browsers reach `/api/v1/…` through the edge proxy, which strips `/api` before the request arrives. A route mounted under `/api` is a defect.

## 1. Service map

```mermaid
flowchart LR
    Browser[Vite + React frontend] -->|"HTTPS / JSON, /api/v1 (cookie session)"| API[Go API service]
    API -->|SQL, pgx| DB[(PostgreSQL 16)]
    API -->|"writes / serves pictures"| Files[(UPLOAD_DIR or STORAGE_URL)]
    Browser -->|"contact form (SITE-011)"| Msg[Agent Team message service]
```

| Service | Responsibility | Owns (tables) | Depends on | Deploy unit |
|---|---|---|---|---|
| **API** (`code/backend`, `cmd/api`) | Accounts and sessions, the nine record collections, free times, bookings, cancel, picture upload | `users`, `sessions`, `categories`, `treatments`, `therapists`, `reviews`, `plans`, `gallery`, `faqs`, `settings`, `bookings`, sequence `booking_number_seq` | PostgreSQL; the picture store (`UPLOAD_DIR`, optionally `STORAGE_URL`) | one container |
| Frontend (`code/frontend`) | Pages; calls the API only | none | API; Agent Team message service (contact form only) | one container (nginx) |

**Why these boundaries** — single backend service: no boundary justified yet. One owner, one deploy cadence, one database, 11 tables, one team; a second service would deploy with the first every time and add network failure for no gain. Every entity has exactly one owner (the API); the frontend never touches a table. The contact form does **not** pass through the API: it is sent from the browser to Agent Team (SITE-011), the API has no route and no table for it.

**Pictures** are files, not rows: a picture field holds a URL as text. Seeded pictures are `/images/…` paths served by the frontend; uploaded ones are under `/v1/files/` (served by the API) or `STORAGE_URL`.

## 2. Cross-cutting contract

### 2.1 Base

- Base URL: `{scheme}://{host}/v1` — the backend's own routes. Browsers use `/api/v1/…`. `GET /healthz` (outside `/v1`, answers `200 {"status":"ok"}` or `503 UNAVAILABLE`) is the health check.
- Content type: `application/json; charset=utf-8`. A request with a JSON body must send `Content-Type: application/json`, otherwise `400 MALFORMED_REQUEST`. (`POST /v1/uploads` is `multipart/form-data`.)
- Versioning: URL path major version (`/v1`). A new major only for breaking changes (§8).
- Trace header: `X-Request-Id` accepted from the caller when it is a short plain token, generated if absent, echoed on every response and present in every log line (`apikit.RequestID`).
- JSON field names are `snake_case`. Records keep **the field names and values the design's files used** (`shift_start`, `minutes_long`, `_invented`, `_source`, status `no_show`) — see §2.7 for why they are not UPPER_SNAKE.
- IDs are strings on the wire: text slugs for records (`signature-lotus-facial`, `bk-1001`). User ids are never sent to a browser.
- Dates are `YYYY-MM-DD` and clock times `HH:MM` (24-hour), always the **spa's local** day and clock (`BUSINESS_TIMEZONE`, default `Asia/Ho_Chi_Minh`, UTC+7). Instants (`placed_at`, `updated_at`) are RFC 3339 with the spa's offset, e.g. `2026-12-16T10:04:18+07:00`. "Today", lead time and cut-offs come from `internal/bizclock`, never from `time.Now()` directly.
- Prices are whole VND as JSON numbers (no minor unit exists).
- Collections answer `Cache-Control: no-store`; nothing is cached by the API, so an owner's edit shows at the next read (BOOK-003 AC-10).

### 2.2 Authentication and authorization

| Aspect | Decision |
|---|---|
| Mechanism | Server-side session. A random 256-bit token in a cookie; only its SHA-256 is stored (`sessions.token_hash`). No JWT, so sign-out revokes (AUTH-004 AC-4). |
| Cookie | Name `st_session`; `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=1209600` (14 days), `Secure` when the request came over HTTPS (`X-Forwarded-Proto: https`). Never in browser storage. |
| Lifetime | 14 days from sign-in, fixed (no sliding renewal, no refresh). Expired or unknown cookie = signed out. Expired rows are purged at start and hourly. |
| Fixation | Every sign-in and registration issues a new token; it never reuses a cookie the request carried. |
| Transport | The cookie only. `Authorization` headers are not read. Same-origin: the API sets no CORS headers. |
| CSRF | `SameSite=Lax` (the cookie is not sent on cross-site `POST`/`PUT`/`DELETE`), every state change is a non-`GET`, `GET` never changes anything, and JSON writes demand `Content-Type: application/json`. |
| Roles | `customer`, `admin`. Set by the server only; no endpoint accepts a role, a user id or an email as authority. |
| Enforcement point | Middleware resolves the cookie to a user (or none) on every request; each handler then calls one guard: `requireUser` (401), `requireAdmin` (401, 403), `requireCustomer` (401, 403). Per-resource scope (a customer's own bookings) is a `WHERE user_id = <session user>` in the store, never a check after loading. |

**Who may do what**

| Caller | Reads | Writes |
|---|---|---|
| Guest (no session) | every collection except `bookings`; availability; files | register, sign in |
| Customer | the above, plus **own** bookings | add a booking, cancel own booking, sign out |
| Admin (owner / admin) | everything, including every booking | add, change, delete records of any collection **except** adding a booking; upload pictures |

**Check order on every write**: session `401` → role `403` → rate limit `429` → body shape `400` → field values `422` → rules and state `409`. A `404` for a missing or invisible resource comes where the resource is looked up: after `403`, before `429`/`422` for `PUT`/`DELETE`/cancel on a given id.

**Starting accounts** (created by the backend at start from the environment, never from code; a pair with either value empty is skipped and logged):

| Pair | Role | Behaviour at start |
|---|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, optional `ADMIN_NAME` | `admin` | If **no** user with role `admin` exists, create it (email lower-cased; name defaults to the part before `@`). If one exists, do nothing: a changed value never overwrites a password (AUTH-001 AC-2, AC-3). |
| `CUSTOMER_EMAIL`, `CUSTOMER_PASSWORD`, optional `CUSTOMER_NAME` | `customer` | If no user with that email exists, create it; otherwise do nothing. Lets the owner test the booking flow as a customer. |

The password is stored only through `internal/password.Hash`; nothing returns or logs it or its hash. The values are declared with `request_secret` and filled by the system; `.env.example` lists the names with empty values.

**There is no signing key.** Session tokens are random and looked up by hash, so no variable "signs" anything and none can be forged from a leaked secret; nothing needs to fail closed beyond `DATABASE_URL` (the server refuses to start without it).

### 2.3 Error contract

Every non-2xx response, from every endpoint, has this shape (`apikit.Write`):

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Human-readable summary, safe to show a user.",
    "details": [
      { "field": "name", "code": "TOO_LONG", "message": "Name is longer than 60 characters." }
    ],
    "request_id": "9f2c4e1ab07d3c55a1e0b8d2"
  }
}
```

Consumers branch on `error.code` and, where listed, on `details[].code`; `message` is display text and may be reworded at any time. The management area shows `message` (and the field's detail message) in its write-failed notice (DATA-009). `details` is omitted when empty.

**Error catalog** — the full closed set for the project.

| Code | HTTP | Meaning | Retryable |
|---|---|---|---|
| `MALFORMED_REQUEST` | 400 | Body is not one valid JSON object, is too large (1 MiB), has the wrong `Content-Type`, a field has the wrong JSON type, or the body or query carries a field this contract does not define | no |
| `VALIDATION_FAILED` | 422 | Well-formed request whose values break a rule — length, range, format, blank, unknown reference, closed-set value | no |
| `UNAUTHENTICATED` | 401 | No session, or (sign-in only) the credentials are wrong | no |
| `PERMISSION_DENIED` | 403 | Authenticated, role not allowed | no |
| `NOT_FOUND` | 404 | Resource does not exist, **or is not visible to this caller** (another customer's booking) | no |
| `CONFLICT` | 409 | Violates a uniqueness or state invariant, or a booking rule | no |
| `RATE_LIMITED` | 429 | Too many requests — honour `Retry-After` (seconds) | yes, after the wait |
| `INTERNAL` | 500 | Unexpected failure, including a query or insert that failed; logged with the request id, nothing of it returned | yes |
| `UNAVAILABLE` | 503 | The database or the picture store refused the connection, or the process is shutting down (`apikit.Unavailable`) | yes |

**`details[].code` — closed set** (a consumer may rely on exactly these):

| Detail code | Used with | Meaning |
|---|---|---|
| `REQUIRED` | 422 | Field missing, null where not allowed, or blank after trimming |
| `TOO_LONG`, `TOO_SHORT` | 422 | Over the field's `max` / under its minimum (password 8) |
| `OUT_OF_RANGE` | 422 | Number or date outside its bounds (rating 1–5, `limit`, `days`, …) |
| `INVALID_FORMAT` | 422 | Wrong shape: email, `YYYY-MM-DD`, `HH:MM`, slug |
| `INVALID_TYPE` | 400 on fixed-shape bodies; 422 on generic record writes and filters | A value of the wrong type |
| `NOT_ONE_OF` | 422 | Not in a closed set (status, `minutes`, weekday, `door`) |
| `UNKNOWN_FIELD` | 400 (fixed-shape bodies and query strings); 422 (generic record writes and list queries — §2.5) | A name the contract does not define |
| `UNKNOWN_REFERENCE` | 422 | A `ref:` field, treatment, therapist or `therapists.categories` entry that names no record |
| `TREATMENT_NOT_BOOKABLE` | 422 | A booking for a treatment whose status is `draft` |
| `INVALID_CREDENTIALS` | 401 | Wrong password **or** unknown email **or** blank email/password — one code, one message, one status |
| `NOT_AN_ADMIN` | 403 | Right credentials, but a customer account at the owner's door |
| `EMAIL_TAKEN` | 409 | Registration with an address already in use (any capitals) |
| `IN_USE` | 409 | Delete of a record other records refer to; `field` names the kind still using it (`treatments`, `bookings`, `reviews`, `therapists`) |
| `SINGLETON` | 409 | Add or delete of the one `settings` record |
| `OUTSIDE_HOURS`, `OUTSIDE_SHIFT`, `NOT_A_START_TIME`, `TOO_SOON`, `TOO_FAR`, `LENGTH_NOT_OFFERED`, `THERAPIST_UNQUALIFIED`, `THERAPIST_AWAY`, `NOT_WORKING_DAY`, `DAY_OFF`, `TIME_TAKEN` | 409 | The one rule of BOOK-001 point 4 a choice broke (the first in this order) |
| `CUTOFF_PASSED`, `NOT_LIVE` | 409 | Cancel after the cut-off / of a booking that is not Waiting or Confirmed |
| `NOT_A_PICTURE`, `FILE_TOO_LARGE` | 422 | Upload that is not an image / over the upload package's limit |

Mapping from storage: a unique violation is `409 CONFLICT`, a CHECK violation `422 VALIDATION_FAILED`, an exclusion violation (`23P01`, two live bookings of one therapist overlapping) `409 CONFLICT` with detail `TIME_TAKEN` (`apikit.Classify` plus the one extra case). Handlers validate first so a database refusal is a backstop and is rare.

### 2.4 Pagination

**One scheme for the whole project: page number + limit**, because the SRS fixes it (DATA-002) and the owner's management lists show page numbers. Every collection list, including the customer's own bookings, uses it. `GET /v1/availability` is not a list of records and is not paged (it is bounded by `days ≤ 62`).

```
GET /v1/treatments?page=2&limit=12
```

```json
{ "items": [ … ], "total": 14, "page": 2, "limit": 12 }
```

| Aspect | Decision |
|---|---|
| Style | offset (page / limit). Justified: every collection is small and stable — the largest, `bookings`, stays under tens of thousands of rows (erd §6) — and the owner jumps to a page number. |
| Default | `page=1`, `limit=12` |
| Max limit | 100. **Deviation from "reject over max"**: `limit` above 100 is **clamped** to 100 and the answer's `limit` reports 100 (DATA-002 AC-2). |
| Below 1, or not an integer | `page` and `limit` below 1 are treated as 1 and 12 (DATA-002). A non-numeric value is `422 VALIDATION_FAILED` (`INVALID_TYPE`). |
| Past the end | `items: []`, `total` unchanged, `200`. |
| `total` | Every match, not the page. |
| Default sort | `position` ascending, then `id` ascending — the owner's order, stable and unique. Any `sort=` is also tie-broken by `id`. |

Deviation recorded: the collection envelope is `items`/`total`/`page`/`limit` and not `{data, next_cursor, has_more}`; the frontend's `useCollection` is written against it.

### 2.5 Validation boundary

The edge is the **handler layer** (`internal/server/*.go`): each handler decodes the body or query and validates every field — type, range, length, format, closed set, references — before it calls a store. Code below that line (stores, `internal/booking`, SQL) trusts its inputs and does not re-validate; database `CHECK`s exist as a backstop only and map to `422` without naming a field (§2.3).

**An undefined field is refused, never ignored.**

| Where | An undefined name answers |
|---|---|
| A JSON body with a fixed shape (register, sign-in, add a booking) — read with `apikit.Decode` | `400 MALFORMED_REQUEST`, detail `UNKNOWN_FIELD` naming it |
| A query string on a fixed-shape endpoint (`/v1/availability`, `/v1/auth/*`) | `400 MALFORMED_REQUEST`, detail `UNKNOWN_FIELD` |
| A body that must carry **no** body (`sign-out`, `cancel`) with any content | `400 MALFORMED_REQUEST` |
| **Exception — a record write** (`POST`/`PUT` on a collection) names a key the collection's `schema.json` does not hold, and **exception — a list query** names a filter, `search` or `sort` field the schema does not hold | `422 VALIDATION_FAILED`, detail `UNKNOWN_FIELD` naming it. The SRS says so explicitly (DATA-004 AC-6, DATA-002 AC-12); the field set of these endpoints *is* the schema, so an unknown name is a value outside it. |

**Declared-and-ignored fields.** Some fields are part of the contract, accepted, and **discarded** because the server owns them (an SRS rule, so a form can send a whole record back):

| Endpoint | Accepted and ignored |
|---|---|
| `POST /v1/auth/register` | `role` |
| `POST /v1/bookings` | `id`, `reference`, `status`, `price`, `email`, `end`, `placed_at`, `updated_at`, `_source` |
| `POST`/`PUT` on any collection | `id`, `updated_at`, `_source`, every schema field marked `readonly` (for bookings: `reference`, `end`, `price`, `placed_at`) |

Strings are trimmed before the length check; `max` counts characters (runes), not bytes. A request body is capped at 1 MiB.

### 2.6 Idempotency

No endpoint accepts an `Idempotency-Key`; none needs one, because each write is safe to repeat by its own invariant:

| Write | A replay |
|---|---|
| `POST /v1/bookings` | The first booking holds the therapist's time, so an identical second request is `409 CONFLICT` (`TIME_TAKEN`); never two bookings. The Book page also disables the button while saving. |
| `POST /v1/auth/register` | `409 CONFLICT` (`EMAIL_TAKEN`). |
| `POST /v1/bookings/{id}/cancel` | `409 CONFLICT` (`NOT_LIVE`); the booking stays cancelled. |
| `PUT`, `DELETE` on a record | `PUT` stores the same values again (later write wins); `DELETE` of a gone record is `404`. |
| `POST /v1/auth/sign-out` | `204` every time. |

`POST /v1/{collection}` (adds) is **not** idempotent: a replay adds a second record. The management form disables "Save" while the request runs.

### 2.7 Records and enum casing

Record enums (`treatments.status` `draft|live`, `therapists.status` `live|away`, `bookings.status` `pending|confirmed|completed|cancelled|no_show`, `gallery.kind` `treatment|herbs|space`, weekdays `mon…sun`) are lower-case on the wire — **a deviation from `UPPER_SNAKE` enums**, kept because the files, the seed, the management forms and DATA-002 AC-13 all use those exact values. Enums this contract invents (`door`) and every error code are `UPPER_SNAKE`. The set of record enum values is closed and tied to code; adding one is breaking (§8).

### 2.8 Rate limits

All in memory (`internal/ratelimit`), one backend replica; counters reset on restart.

| Limit | Scope | Window | Applies to |
|---|---|---|---|
| 20 sign-in attempts | client address, **one counter shared by the customer door and the owner's door** | 1 hour | `POST /v1/auth/sign-in`, every attempt, successful or not |
| 20 registrations | client address, its own counter | 1 hour | `POST /v1/auth/register`, every attempt |
| 20 bookings | the signed-in customer (not the address) | trailing 1 hour | `POST /v1/bookings` — counts bookings **created**, see §3.6 |

"Client address" is the last `X-Forwarded-For` entry the edge proxy appended, else the connection's remote address. The 21st is `429 RATE_LIMITED` with `Retry-After`; a refused attempt is never checked against a password. The limit does not touch other requests of an already signed-in session.

## 3. Endpoints

| § | Endpoint | Auth |
|---|---|---|
| 3.1 | `POST /v1/auth/register` | none |
| 3.2 | `POST /v1/auth/sign-in` | none |
| 3.3 | `POST /v1/auth/sign-out` | none needed |
| 3.4 | `GET /v1/auth/me` | any session |
| 3.5 | `GET /v1/{collection}`, `GET /v1/{collection}/{id}` | public; `bookings` per §3.5.4 |
| 3.6 | `POST /v1/bookings` | customer |
| 3.7 | `POST /v1/bookings/{id}/cancel` | customer (own) |
| 3.8 | `POST /v1/{collection}`, `PUT /v1/{collection}/{id}`, `DELETE /v1/{collection}/{id}` | admin |
| 3.9 | `GET /v1/availability` | public |
| 3.10 | `POST /v1/uploads`, `GET /v1/files/{name}` | admin / public |

`{collection}` is one of `treatments`, `categories`, `therapists`, `plans`, `reviews`, `gallery`, `faqs`, `settings`, `bookings`. Any other name is `404 NOT_FOUND`. Go's `ServeMux` routes the fixed paths (`/v1/availability`, `/v1/auth/…`, `/v1/uploads`, `/v1/files/`, `/v1/bookings` add and cancel) ahead of the generic `{collection}` pattern.

### 3.1 `POST /v1/auth/register`

**Purpose** — create a customer account and sign it in. **Traces to** — AUTH-005, AUTH-004, AUTH-009. **Auth** — none (guest). Rate limit: registration counter (§2.8).

**Request body**

```json
{ "name": "Linh Trần", "email": "linh@example.com", "phone": "0905 000 000", "password": "correct horse" }
```

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `name` | string | yes | trimmed, 1–100 characters | Display name |
| `email` | string | yes | trimmed, lower-cased by the server, 3–254, one `@` with text either side | Unique regardless of capitals |
| `phone` | string | no | up to 30; absent or `""` = not given | |
| `password` | string | yes | 8–72 bytes (the hash function's limit); not trimmed | Stored only as a hash |
| `role` | string | no | **ignored**; the account is always `customer` | AUTH-005 AC-8 |

**Success response** — `201`, header `Set-Cookie: st_session=…` (§2.2), `Location: /v1/auth/me`

```json
{ "email": "linh@example.com", "name": "Linh Trần", "phone": "0905 000 000", "role": "customer" }
```

| Field | Type | Nullable | Description |
|---|---|---|---|
| `email` | string | no | lower-case |
| `name` | string | no | |
| `phone` | string | no | `""` when not given |
| `role` | string | no | `customer` |

**Errors**

| Code | HTTP | Trigger |
|---|---|---|
| `RATE_LIMITED` | 429 | 21st registration in an hour from this address; checked before the body is read; no account created |
| `MALFORMED_REQUEST` | 400 | Not a JSON object, wrong `Content-Type`, wrong type, unknown field |
| `VALIDATION_FAILED` | 422 | `details`: `name` `REQUIRED`/`TOO_LONG`; `email` `REQUIRED`/`INVALID_FORMAT`/`TOO_LONG`; `phone` `TOO_LONG`; `password` `REQUIRED`/`TOO_SHORT`/`TOO_LONG`. The first failing field is first in `details`. |
| `CONFLICT` | 409 | `EMAIL_TAKEN`. Discloses that an address is registered — accepted (AUTH SRS §7). |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

**Notes** — Any cookie the request carries is ignored; the new session replaces it in the browser. The `?next=` redirect is the frontend's job; the server never sees it. The unique index decides a race between two registrations of one address (loser: `EMAIL_TAKEN`).

### 3.2 `POST /v1/auth/sign-in`

**Purpose** — start a session for a customer or the owner. One endpoint, one rate counter, two doors. **Traces to** — AUTH-002, AUTH-006, AUTH-004, AUTH-009. **Auth** — none. Rate limit: sign-in counter (§2.8).

**Request body**

```json
{ "email": "owner@example.com", "password": "…", "door": "OWNER" }
```

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `email` | string | yes | any string; trimmed, lower-cased for the lookup | A blank email is a wrong credential, not a format error (AUTH-006 AC-12) |
| `password` | string | yes | any string | Compared with `password.Check` |
| `door` | string | yes | `CUSTOMER` or `OWNER` | Which form sent it. `CUSTOMER` signs in either role (AUTH-006 rule 4). `OWNER` signs in an `admin` only. A closed set, required, so a door is always a deliberate choice. |

**Success response** — `200`, header `Set-Cookie: st_session=…`; same body as register (`email`, `name`, `phone`, `role`).

**Errors**

| Code | HTTP | Trigger |
|---|---|---|
| `RATE_LIMITED` | 429 | 21st attempt in an hour from this address, **before** any password check; even a right password is refused until the window passes |
| `MALFORMED_REQUEST` | 400 | Not a JSON object, wrong `Content-Type`, wrong type, unknown field, `email`/`password`/`door` absent |
| `VALIDATION_FAILED` | 422 | `door` not `CUSTOMER`/`OWNER` (`NOT_ONE_OF`) |
| `UNAUTHENTICATED` | 401 | `INVALID_CREDENTIALS`: unknown email, wrong password, blank email or password — identical status, code and message; no session |
| `PERMISSION_DENIED` | 403 | `NOT_AN_ADMIN`: right credentials of a `customer` at `door: OWNER`; **no session is started**, no cookie is set (AUTH-002 AC-5) |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

**Notes** — An unknown email still runs one `password.Check` against a fixed dummy hash, so timing does not tell which part was wrong. The 403 reveals that the account exists (accepted, AUTH SRS §7). The frontend's `?next=` rule (a single-slash path, never `/admin…`) is not enforced here.

### 3.3 `POST /v1/auth/sign-out`

**Purpose** — end the session. **Traces to** — AUTH-004, AUTH-008, AUTH-003 (rule 5). **Auth** — none required; acts on the cookie if there is one.

**Request body** — none. Any body is `400 MALFORMED_REQUEST`.

**Success response** — `204`, no body; `Set-Cookie: st_session=; Max-Age=0` always, and the session row is deleted when the cookie matched one. A replay of the old cookie is a guest (`401` on `/v1/auth/me`).

**Errors**

| Code | HTTP | Trigger |
|---|---|---|
| `MALFORMED_REQUEST` | 400 | A request body |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | The session row could not be deleted; the cookie is still cleared in the answer |

### 3.4 `GET /v1/auth/me`

**Purpose** — who is signed in; the frontend's `useSession`. **Traces to** — AUTH-004, AUTH-001 AC-5, AUTH-007, SITE-001 (header icon), AUTH-003. **Auth** — any session.

**Success response** — `200`, same body as register (`email`, `name`, `phone`, `role`); never a password, hash, token or user id.

**Errors**

| Code | HTTP | Trigger |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No cookie, unknown, or expired. The frontend treats it as "guest", not as a failure. |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

### 3.5 Reading records: `GET /v1/{collection}` and `GET /v1/{collection}/{id}`

**Purpose** — one paged, filtered, searched, sorted read for every collection, and one record by id. **Traces to** — DATA-002, DATA-003, DATA-007, DATA-008, and every page of the `site` module. **Auth** — none, except `bookings` (§3.5.4).

#### 3.5.1 List — query parameters

| Name | In | Type | Required | Constraints | Description |
|---|---|---|---|---|---|
| `page` | query | integer | no | default 1; below 1 → 1 | |
| `limit` | query | integer | no | default 12; below 1 → 12; above 100 → 100 | §2.4 |
| `<field>` | query | per field | no | any field of the collection's schema (§3.5.5), plus `id` | Equality. Repeat it (`category=facial&category=body`) to match **either**. For a list field (`categories`, `days`, `herbs`…) it matches when **any** element equals the value. An **empty value filters nothing**. A boolean is `true`/`false`. |
| `<field>_from`, `<field>_to` | query | number, price, date, or `updated_at` | no | both ends inclusive; `date` as `YYYY-MM-DD` | Range. A value that does not parse is `422` (`INVALID_FORMAT`) naming the parameter. |
| `q` | query | string | no | up to 200 characters | Every whitespace-separated word must be found, ignoring capitals and accents (`đ`→`d`, via `fold_text`), in the fields of `search`. |
| `search` | query | comma list of text fields | no | each must be a `text`, `longtext` or list field of the schema | Where `q` looks. Absent: every text field. Never a private field for a caller who may not read it. |
| `sort` | query | one field | no | a schema field, `id`, or `updated_at`; `-` prefix = descending | Ties break by `id`. Absent: `position`, then `id`. |

Any other parameter name is `422 VALIDATION_FAILED`, detail `UNKNOWN_FIELD` naming it (`?nonsense=1`). A filter on a **private** field of `bookings` (§3.5.4) is allowed only to a caller who may read that field.

#### 3.5.2 List — response `200`

```json
{
  "items": [
    { "id": "signature-lotus-facial", "category": "facial", "name": "Signature Lotus Facial", "minutes": 60, "price": 450000, "status": "live", "updated_at": "2026-11-20T09:00:00+07:00", "_source": "owner" }
  ],
  "total": 14, "page": 1, "limit": 12
}
```

Each item is the record (§3.5.5). `{"items": [], "total": 0, "page": 1, "limit": 12}` when nothing matches.

#### 3.5.3 One record — `GET /v1/{collection}/{id}`

`200` with the record object itself, not wrapped. `404 NOT_FOUND` for an id that does not exist (no body of the record). No query parameters are defined: any is `400 MALFORMED_REQUEST`.

#### 3.5.4 `bookings` — who reads what (DATA-007)

| Caller | `GET /v1/bookings` | `GET /v1/bookings/{id}` |
|---|---|---|
| Guest | `401 UNAUTHENTICATED` | `401 UNAUTHENTICATED` |
| Customer | **only** rows with `user_id =` the session's user, in every case; a record that is not theirs is `404 NOT_FOUND`, identical to an id that does not exist. The `email` filter is **ignored** for a customer (identity is the session, never a request value), so `?email=<someone else's>` still returns only the customer's own bookings. `customer` and `phone` filters and `q` act on own rows only. | own → `200`; another's or unknown → `404` |
| Admin | all rows; every filter | any row |

Every booking field is private except where the reader is that booking's customer or an admin; no public response contains `customer`, `email`, `phone` or `note` (DATA-007 AC-7). The account page reads its list with `sort=-date` (the response is its own bookings only; "Coming up" / "Earlier visits" are split by the frontend) and loads every page until `items` is shorter than `limit`.

#### 3.5.5 Record shapes — field names are those of `schema.json` and the seed files

`id` (string) and `_source` (`owner` or `assumed`, up to 20) and `updated_at` (instant, read-only) are on every record. `position` is **not** exposed. **R** = required on add; **ro** = read-only (ignored on write); **n** = nullable.

| Collection | Fields (type, rule) |
|---|---|
| `treatments` | `name` string 1–60 **R**; `category` ref `categories` **R**; `summary` ≤110; `image`, `image_back`, `image_detail` URL strings (`""` = none); `minutes` int 60\|90 **R**; `price` price ≥0 **R**; `minutes_long` int 0\|60\|90 (`0` = no longer version; otherwise > `minutes`); `price_long` price (`0` iff `minutes_long` is 0, else > 0); `popular` bool; `tint` int 0–32767 (hidden); `status` `draft`\|`live` (default `draft`); `description` ≤600; `steps`, `herbs`, `good_for` lists of strings; `aftercare` ≤400; `_invented` list |
| `categories` | `name` 1–40 **R**; `blurb` ≤140 |
| `therapists` | `name` 1–60 **R**; `role` ≤60; `bio` ≤400; `joined` int 2000–2100 **n**; `categories` list of category ids (each must exist → else `UNKNOWN_REFERENCE`); `status` `live`\|`away` (default `live`); `days` list from `mon…sun`; `shift_start`, `shift_end` `HH:MM`, end after start (default `09:00`/`21:00`); `days_off` list of `YYYY-MM-DD`; `_invented` |
| `reviews` | `name` 1–40 **R**; `treatment` ref `treatments` **n**; `rating` int 1–5 **R**; `date` `YYYY-MM-DD` (blank on add → the spa's today); `body` 1–320 **R**; `_invented` |
| `plans` | `name` 1–40 **R**; `tagline` ≤110; `visits` int ≥1 **R**; `minutes` int 60\|90 (default 60); `price` price ≥0 **R**; `valid_days` int ≥0 (`0` = no limit); `perks` list; `best_for` ≤110; `featured` bool; `_invented` |
| `gallery` | `image` URL string non-blank **R**; `caption` ≤90; `kind` `treatment`\|`herbs`\|`space` (default `treatment`); `featured` bool; `_invented` |
| `faqs` | `question` 1–120 **R**; `answer` 1–400 **R**; `_invented` |
| `settings` | one record, id `spa`: `open`, `close` `HH:MM` **R** (`close` after `open`); `slot_step` int 5–240; `buffer_minutes` int 0–240; `lead_minutes` int ≥0; `days_ahead` int 1–365; `cancel_hours` int ≥0; `auto_confirm` bool; `_invented` |
| `bookings` | `reference` string **ro** (`ST-1001`); `customer` 1–80 **R**; `email` ≤254 (server-set; see below); `phone` ≤30; `note` ≤300; `treatment` ref **R**; `minutes` int 60\|90; `therapist` ref **R**; `date` `YYYY-MM-DD` **R**; `start` `HH:MM` **R**; `end` `HH:MM` **ro**; `price` price **ro**; `status` `pending`\|`confirmed`\|`completed`\|`cancelled`\|`no_show`; `placed_at` instant **ro**. `user_id` never appears. |

`bookings.email` is the account's email at the moment of booking and is **not** writable by a customer; an admin's `PUT` may change it (the 120-character `schema.json` cap applies only to values the admin types, erd §9). Aggregates the pages need — counts, the reviews average, "most booked" — are computed by the frontend from `total` and from list reads (reviews and treatments are ≤100 rows); the API has no aggregate endpoint.

**Errors (list and one)**

| Code | HTTP | Trigger |
|---|---|---|
| `NOT_FOUND` | 404 | Unknown collection; unknown `{id}`; another customer's booking |
| `UNAUTHENTICATED` | 401 | `bookings` with no session |
| `VALIDATION_FAILED` | 422 | Unknown or unparsable parameter (`UNKNOWN_FIELD`, `INVALID_FORMAT`, `INVALID_TYPE`), unknown `sort` or `search` field |
| `MALFORMED_REQUEST` | 400 | Any query parameter on the by-id read |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

### 3.6 `POST /v1/bookings`

**Purpose** — a signed-in customer confirms a treatment with a therapist at a free time. **Traces to** — BOOK-001, DATA-006, BOOK-002 (rule 7). **Auth** — **customer only**. `401` without a session, `403` for an admin (whatever the choice and the count; nothing is saved and no choice rule runs).

**Request body**

```json
{
  "treatment": "signature-lotus-facial", "minutes": 60, "therapist": "lan-anh",
  "date": "2026-12-18", "start": "14:00",
  "customer": "Linh Trần", "phone": "0905 000 000", "note": "Allergic to nuts."
}
```

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `treatment` | string | yes | an existing treatment id, status `live` | |
| `minutes` | integer | yes | 60 or 90 | Checked against the treatment's lengths in the rules step |
| `therapist` | string | yes | an existing therapist id | "Any available" is resolved by the frontend from `/v1/availability` before sending: the first qualified therapist in team order who is free |
| `date` | string | yes | `YYYY-MM-DD`, a real calendar day | The spa's local day |
| `start` | string | yes | `HH:MM` | One of the offered start times |
| `customer` | string | yes | trimmed 1–80 | The guest's name (may differ from the account's) |
| `phone` | string | yes | trimmed 1–30 | |
| `note` | string | no | up to 300; absent = `""` | Private |
| `id`, `reference`, `status`, `price`, `email`, `end`, `placed_at`, `updated_at`, `_source` | any | no | **accepted and ignored** (§2.5) | The server sets them |

**Success response** — `201`, `Location: /v1/bookings/bk-1001`; the booking record (§3.5.5) as stored:

```json
{
  "id": "bk-1001", "reference": "ST-1001", "customer": "Linh Trần", "email": "linh@example.com",
  "phone": "0905 000 000", "note": "Allergic to nuts.", "treatment": "signature-lotus-facial",
  "minutes": 60, "therapist": "lan-anh", "date": "2026-12-18", "start": "14:00", "end": "15:00",
  "price": 450000, "status": "confirmed", "placed_at": "2026-12-16T10:04:18+07:00",
  "updated_at": "2026-12-16T10:04:18+07:00", "_source": "owner"
}
```

Server-set: `id` and `reference` from **one** `nextval('booking_number_seq')` (`bk-1001`/`ST-1001`, from 1001, never reused — a failed insert leaves a gap); `status` `confirmed` when `settings.auto_confirm` is true, else `pending`; `end` = `start` + `minutes`; `price` = the treatment's price for `minutes` (`price` or `price_long`); `placed_at` and `updated_at` from `bizclock`; `email` and the account from the session.

**Errors** — in the order they are checked

| Code | HTTP | Trigger |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No session |
| `PERMISSION_DENIED` | 403 | Admin session |
| `RATE_LIMITED` | 429 | The customer already **created** 20 bookings in the trailing hour (`placed_at`, counting any status). A refused or failed attempt does not count toward it. `Retry-After` = seconds until the oldest of those leaves the hour. |
| `MALFORMED_REQUEST` | 400 | Not a JSON object, wrong `Content-Type`, wrong type, unknown field |
| `VALIDATION_FAILED` | 422 | `treatment`/`therapist` `REQUIRED` or `UNKNOWN_REFERENCE`; treatment is `draft` → `TREATMENT_NOT_BOOKABLE`; `minutes` `NOT_ONE_OF`; `date` `INVALID_FORMAT`; `start` `INVALID_FORMAT`; `customer`/`phone` `REQUIRED`/`TOO_LONG`; `note` `TOO_LONG` (the field is named) |
| `CONFLICT` | 409 | Exactly one `details[].code` from the rule set, the first that fails in this order: `LENGTH_NOT_OFFERED` (the treatment does not offer `minutes`), `THERAPIST_UNQUALIFIED` (does not give the treatment's kind of care), `THERAPIST_AWAY`, `NOT_WORKING_DAY` (not that weekday), `DAY_OFF`, `TOO_SOON` (before the lead time), `TOO_FAR` (beyond days-ahead), `OUTSIDE_HOURS` (outside opening hours), `OUTSIDE_SHIFT` (beyond the therapist's shift), `NOT_A_START_TIME` (not on the step grid), `TIME_TAKEN` (overlaps a live booking of the therapist, or leaves less than `buffer_minutes` between them) |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

**Notes** — One shared function decides both this endpoint and `/v1/availability`, so a time shown free is accepted at that moment. In one transaction: take `pg_advisory_xact_lock` on the customer (hourly count recheck, authoritative), then on the therapist (always in that order, so two requests never deadlock) → read `settings`, the therapist and live bookings of that therapist for the day → re-check every rule → insert. Of two simultaneous requests for overlapping times of one therapist exactly one is saved; the other is `409 TIME_TAKEN` (AC-9). The exclusion constraint is a backstop (`23P01` → the same 409). A treatment that is draft is `422`, not `409` (BOOK-001 point 4). The Book page shows one line for every `409` ("Somebody has just taken that time…") and refreshes `/v1/availability`; `429` and 5xx have their own lines (BOOK-001, BOOK-002).

### 3.7 `POST /v1/bookings/{id}/cancel`

**Purpose** — a customer cancels their own upcoming booking until the cut-off. **Traces to** — BOOK-005, DATA-006 rule 5. **Auth** — customer; own booking only.

**Path parameters** — `id`, the booking id (`bk-…`). **Request body** — none (a body is `400`). It changes **only** `status` to `cancelled`; there is no way to send any other change.

**Success response** — `200`, the booking record with `status: "cancelled"` and a new `updated_at`. Its time is free in the next availability read.

**Errors** — in order

| Code | HTTP | Trigger |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No session |
| `PERMISSION_DENIED` | 403 | Admin session — an admin changes status with `PUT` and is not bound by the cut-off (BOOK-005 rule 6) |
| `NOT_FOUND` | 404 | Unknown id, **or** a booking of another customer (identical answers); nothing changes |
| `MALFORMED_REQUEST` | 400 | A request body |
| `CONFLICT` | 409 | `NOT_LIVE`: status is already `cancelled`, `completed` or `no_show`. `CUTOFF_PASSED`: status is `pending`/`confirmed` and `starts_at − now < settings.cancel_hours`. Exactly at the cut-off is **allowed**. |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

**Notes** — `SELECT … FOR UPDATE` of the booking row serialises two cancels; the second sees `cancelled` and answers `NOT_LIVE`. `cancel_hours` is read at the request, so the owner's edit applies at once (AC-11). A customer's `PUT` or `DELETE` on `/v1/bookings/{id}` is `403` (§3.8), including `status: "cancelled"`.

### 3.8 Writing records: `POST`, `PUT`, `DELETE` on a collection

**Purpose** — the owner adds, changes and deletes records; nobody else does. **Traces to** — DATA-004, DATA-006 (rules 1, 5), DATA-009, AUTH-003 (rule 4). **Auth** — **admin only**: `401` without a session, `403` for a customer, for every collection and every method here.

| Method and path | Meaning | Success |
|---|---|---|
| `POST /v1/{collection}` | Add. **Not for `bookings`**: a booking is added only by §3.6 (`POST /v1/bookings` is that route, customer-only, and an admin gets `403` there). `POST /v1/settings` is `409 SINGLETON`. | `201`, `Location: /v1/{collection}/{id}`, the record as stored |
| `PUT /v1/{collection}/{id}` | Change one record. **Merge, not replace**: only the keys sent change; an absent key is unchanged; `null` clears a nullable field (`joined`, `reviews.treatment`) and is `REQUIRED`-422 anywhere else. The management form may send the whole record back (read-only keys are ignored, §2.5). Convention deviation recorded: `PUT` is used because the SRS and the frontend's `saveRecord` fix it; it behaves as a partial update. | `200`, the record as stored |
| `DELETE /v1/{collection}/{id}` | Delete one record, no cascade. | `204`, no body |

**Request body (`POST`, `PUT`)** — a JSON object of the collection's fields (§3.5.5). The server makes `id` (a slug of the name or question, with a short random suffix when taken; ≤80 characters), `updated_at` (every write sets it to now) and `position` (largest + 1; `0` on an empty table). Dates left blank on `reviews.date` become the spa's today.

**Validation** — each key must be in the collection's schema (else `422 UNKNOWN_FIELD`, §2.5), have the right JSON type (else `422 INVALID_TYPE`), obey its `max`/range/closed set, and a `ref:` field and each `therapists.categories` entry must name an existing record (`UNKNOWN_REFERENCE`). `treatments`: `minutes_long`/`price_long` pair rule of §3.5.5. `therapists`: `shift_end` after `shift_start`. Nothing is saved when any field fails; `details` lists every failing field, not only the first.

**`bookings` — what `PUT` may change** (admin): `customer`, `email`, `phone`, `note`, `treatment`, `minutes`, `therapist`, `date`, `start`, `status`. `end`, `starts_at`/`ends_at` are re-derived when the time changes; `price` and `reference` stay as stored, whatever is sent (DATA-004 AC-8). The lead time, days-ahead, shift and gap rules are **not** applied to the owner's edit; only "two live bookings of one therapist never overlap" is: a change that would overlap, or that revives a cancelled booking into a taken time, is `409 CONFLICT` (`TIME_TAKEN`).

**Errors** — in the order they are checked

| Code | HTTP | Trigger |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No session; nothing changes |
| `PERMISSION_DENIED` | 403 | Customer session, including any `PUT`/`DELETE` of their own booking |
| `NOT_FOUND` | 404 | Unknown collection; `PUT`/`DELETE` of an id that does not exist |
| `MALFORMED_REQUEST` | 400 | Body not a JSON object, wrong `Content-Type`, body larger than 1 MiB, a body on `DELETE` |
| `VALIDATION_FAILED` | 422 | Any field rule above, naming each field |
| `CONFLICT` | 409 | `IN_USE` — deleting a `categories` record used by a treatment (`field: "treatments"`) or listed by a therapist (`field: "therapists"`), a `treatments` record with bookings (`bookings`) or reviews (`reviews`), a `therapists` record with bookings (`bookings`); nothing is deleted. `SINGLETON` — `POST` or `DELETE` on `settings`. `TIME_TAKEN` — booking edit that overlaps. |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

**Notes** — Two `PUT`s to one record apply in arrival order and the later wins; no version check. A treatment the owner no longer sells is set to `draft`, not deleted. The frontend refetches every list and record of the collection after a write (DATA-008 rule 3); the API does nothing for that.

### 3.9 `GET /v1/availability`

**Purpose** — the free and taken start times, per therapist and day, with no personal data. **Traces to** — BOOK-003, BOOK-002 (steps 2–3), BOOK-007, DATA-009 (rules 4–5). **Auth** — none; a signed-out visitor gets `200`.

**Query parameters**

| Name | In | Type | Required | Constraints | Description |
|---|---|---|---|---|---|
| `minutes` | query | integer | yes | 60 or 90 | The visit length the times are computed for |
| `days` | query | integer | yes | 1–62 | How many days, counted from `from` |
| `from` | query | string | no | `YYYY-MM-DD`; default the spa's today | First day. A day before today is allowed and every time on it is taken |
| `treatment` | query | string | no | an existing treatment id, status `live`, offering `minutes` | When given, only therapists who give its kind of care **and** are taking bookings are included |
| `therapist` | query | string | no | an existing therapist id | When given, only that therapist (with `treatment`, only if qualified; otherwise `422`) |

An empty value for any optional parameter is the same as absent. Any other parameter is `400 MALFORMED_REQUEST` (`UNKNOWN_FIELD`).

**Success response** — `200`, `Cache-Control: no-store`

```json
{
  "minutes": 60,
  "from": "2026-12-16",
  "days": 2,
  "therapists": [
    {
      "therapist": "lan-anh",
      "days": [
        { "date": "2026-12-16", "times": [ { "start": "13:00", "is_free": true }, { "start": "13:30", "is_free": false } ] },
        { "date": "2026-12-17", "times": [] }
      ]
    }
  ]
}
```

| Field | Type | Nullable | Description |
|---|---|---|---|
| `minutes`, `from`, `days` | int, string, int | no | Echo of the query with defaults filled |
| `therapists[]` | array | no | In the team's order (`position`, `id`). With no `treatment`, **every** therapist (an `away` one has empty `times` on every day); with `treatment`, qualified `live` therapists only. May be empty. |
| `therapists[].therapist` | string | no | Therapist id |
| `…days[]` | array | no | Exactly `days` entries, one per consecutive day from `from` |
| `…days[].date` | string | no | `YYYY-MM-DD` |
| `…times[]` | array | no | The offered starts of that therapist and day, ascending. **Empty** when the therapist does not work that weekday, has the day off, or is away |
| `…times[].start` | string | no | `HH:MM` |
| `…times[].is_free` | boolean | no | `true` = bookable right now by `POST /v1/bookings`; `false` = taken |

**The offered starts** of a therapist and day: every `settings.slot_step` minutes from the later of `settings.open` and `shift_start`, up to the last start whose end (`start + minutes`) is at or before the earlier of `settings.close` and `shift_end`. **A start is free** when its day is not before the lead time and not beyond days-ahead, the therapist is `live`, works that weekday and has no day off, and no live booking (`pending`, `confirmed`, `completed`) of that therapist comes within `buffer_minutes` of it on either side; a `cancelled` or `no_show` booking frees its time at once. Days outside the booking window still list their starts, all taken.

The answer holds therapist ids, days, starts and `is_free` **only** — no booking id, reference, name, email, phone, note, price or status (BOOK-003 AC-2).

**Errors**

| Code | HTTP | Trigger |
|---|---|---|
| `MALFORMED_REQUEST` | 400 | Unknown query parameter |
| `VALIDATION_FAILED` | 422 | `minutes` or `days` absent (`REQUIRED`), `minutes` not 60/90 (`NOT_ONE_OF`), `days` outside 1–62 (`OUT_OF_RANGE`), non-integer (`INVALID_TYPE`), `from` not a real date (`INVALID_FORMAT`), unknown `treatment`/`therapist` (`UNKNOWN_REFERENCE`), a draft treatment (`TREATMENT_NOT_BOOKABLE`), a treatment that does not offer `minutes` (`NOT_ONE_OF` on `minutes`), a `therapist` not qualified for `treatment` (`NOT_ONE_OF` on `therapist`). The parameter is named. |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | §2.3 |

**Notes** — One query reads the live bookings of the therapists over the range (`idx_bookings_therapist_date_live`); the rule function is shared with §3.6 and never copied into a handler. The Book page asks `days = days_ahead + 1`; This week asks `days = 7`.

### 3.10 Pictures: `POST /v1/uploads`, `GET /v1/files/{name}`

**Purpose** — the owner uploads a picture and stores its address in a record. **Traces to** — DATA-005. **Auth** — `POST` admin only; `GET` public.

**`POST /v1/uploads`** — `multipart/form-data`, one part `file`, the picture. The upload package (`upload.FromEnv().FromRequest`) converts it to WebP, resizes it and stores it under `UPLOAD_DIR` (or at `STORAGE_URL`).

Success `201`: `{ "url": "/v1/files/3f9c….webp" }` — under `/v1/files/` when `STORAGE_URL` is empty (reached by the browser as `/api/v1/files/…`; the stored value is the one the API returns), otherwise a `STORAGE_URL` address. The image field of a record holds this URL as text.

| Code | HTTP | Trigger |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No session |
| `PERMISSION_DENIED` | 403 | Customer session |
| `MALFORMED_REQUEST` | 400 | Not multipart, no `file` part |
| `VALIDATION_FAILED` | 422 | `NOT_A_PICTURE` (not an image, e.g. a text file); `FILE_TOO_LARGE` (over the package's limit; the body is read through a size cap, never fully buffered). Nothing is stored. |
| `UNAVAILABLE` | 503 | The storage host refuses or times out; nothing is saved and the management notice shows the message |
| `INTERNAL` | 500 | Anything else |

**`GET /v1/files/{name}`** — `200` the stored WebP with long-lived `Cache-Control`; `404 NOT_FOUND` for an unknown name, and for any name that tries to leave the directory (`..`, `%2f`, backslash — `apikit.PathGuard` answers 404, never a redirect). Seeded pictures stay `/images/…` and are served by the frontend, not this route.

## 4. Asynchronous work

| Name | Trigger | Payload | Retry | Backoff | Dead letter | Idempotent |
|---|---|---|---|---|---|---|
| Session purge | At start and hourly (an in-process ticker) | `DELETE FROM sessions WHERE expires_at < now()` | The next tick | — | none | yes |

No queue, no job table, no email, no webhook. The confirmation email is drawn "Coming soon" and **not built** (AFTER LAUNCH: it needs the owner's email account). An online payment is not built either; guests pay at the spa and a booking records no payment.

## 5. External integrations

| System | Purpose | Protocol | Timeout | Retry | On failure | Secrets |
|---|---|---|---|---|---|---|
| PostgreSQL | All state | pgx v5 pool, SQL with `$n` parameters | 5 s per statement (request context); 2 s for `/healthz` ping; start waits for the database | none inside a request (a write is not retried) | `503 UNAVAILABLE` when it refuses the connection, `500 INTERNAL` when a query fails; the page draws as for no records and shows its own line (booking: "We could not save your booking. Please try again, or call us.") | `DATABASE_URL` (injected by the runtime) |
| Picture store (`UPLOAD_DIR` disk, or the host at `STORAGE_URL`) | Uploaded pictures | filesystem write or HTTPS to the storage host, through `internal/upload` | 10 s | none (the owner re-uploads) | `503 UNAVAILABLE`, nothing saved; the management screen's write notice shows the message | none the API holds beyond `STORAGE_URL` (a host, not a key) |
| Agent Team message service | The contact form's messages (SITE-011) | HTTPS, **called by the browser, not by the API** | the form's own | the visitor presses "Send" again | "The message could not be sent. Please try again, or call us." with the fields kept | none |

There are **no cross-service calls** (one service) and no third-party call from the API, so there is no payment, email, SMS, map or sign-in-with-X key to request. The map on the Contact and booking pages is a third-party frame whose own failure is outside this document. The credentials this design needs are the starting sign-ins only (§2.2): `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CUSTOMER_EMAIL`, `CUSTOMER_PASSWORD`, declared and filled by the system. Nothing in this design needs to be registered at a provider (no webhook, no redirect URI).

## 6. Non-functional targets

| Aspect | Target |
|---|---|
| p95 latency (read) | ≤ 200 ms for a collection page or a record; ≤ 300 ms for `/v1/availability` over 62 days × 6 therapists |
| p95 latency (write) | ≤ 500 ms; a booking (two advisory locks, one transaction) ≤ 800 ms |
| Availability | One replica; restart-safe (the session and booking state are in PostgreSQL). `/healthz` is green only after migrations ran and the database answers. |
| Rate limit | §2.8 |
| Payload cap | JSON body 1 MiB; upload body capped by the upload package; list `limit` 100; `days` 62 |
| Timeout (inbound) | 10 s read-header, 30 s per request (60 s for an upload); the request context is cancelled when the client leaves and passed to every query |
| Concurrency | Two bookings for one therapist at overlapping times: exactly one succeeds (§3.6) |

## 7. Observability

- One log line per request: `request_id`, method, path (no query string for `/v1/auth/*`), status, duration, `user_role` (`guest`/`customer`/`admin`). Never the user's email.
- Metrics per route pattern (not the raw path): request rate, error rate by `error.code`, duration histogram; plus counters for `429` and for booking `409` by `details[].code`.
- Never logged: passwords, hashes, session tokens or cookies, request bodies, a booking's `customer`, `email`, `phone` or `note`. A `500`'s cause is logged against the `request_id` and never returned.

## 8. Contract evolution

This is the first version of the contract (`/v1`); there are no existing consumers yet. From here:

| Change | Additive or breaking | Migration path |
|---|---|---|
| New collection, new optional field on a record, new optional query parameter, new endpoint | additive | none; consumers ignore unknown response fields |
| A new value of a record enum (`bookings.status`, `treatments.status`, `gallery.kind`…) or of `door` | **breaking** — the UI maps each value to a label | Ship the frontend that handles it first, then the API |
| A new `details[].code` for an existing condition (e.g. another booking rule) | additive only if the consumer shows the generic line for any `409`/`422` (the Book page does) | none |
| Changing a rule's status (`409`↔`422`), the collection envelope, or the cut-off semantics | breaking | New major version `/v2`; keep `/v1` until the frontend is moved |
| Making `GET /v1/availability`'s `from` required, or changing `days`' limit | breaking | Announce with `Deprecation`, ship the replacement, retire later |

## 9. Open questions

| Question | Owner | Blocking |
|---|---|---|
| **Undefined-field status differs from two SRS lines.** BOOK-001 (point 8 and "Invalid input") says an unknown field on `POST /v1/bookings` is `422`; this contract gives fixed-shape bodies `400 MALFORMED_REQUEST` (the project rule, and what `apikit.Decode` does), and keeps `422` only where the SRS is explicit about a schema-driven field set (record writes and list filters, §2.5). Test cases for the booking and auth bodies expect `400`. | PM (confirm) | no |
| **Starting accounts are create-only.** AUTH-001 AC-3 says a changed `ADMIN_PASSWORD` never overwrites an existing admin, so a password the owner changes in the console after first start does not take effect; the same rule is applied to `CUSTOMER_*`. If the owner expects the console value to win, AUTH-001 must change. | PM / stakeholder | no |
| **`POST /v1/auth/sign-in` takes a required `door`** (`CUSTOMER`/`OWNER`) so the owner's form can refuse a customer **without** starting a session, on the one shared endpoint and counter the SRS asks for. The SRS does not name this field. | PM (confirm) | no |
| The frontend computes the reviews average and "most booked" from list reads (≤100 rows each); fine for a small spa, a second look if reviews pass 100. | TL | no |
| The owner cannot add a booking for a guest who phones (BOOK-001 point 7: `POST /v1/bookings` is a customer's alone); accepted in the SRS. | stakeholder | no |

## 10. Traceability — requirement → endpoint

| Requirement | Endpoint(s) |
|---|---|
| AUTH-001 owner's account at first start | none (a start-up step, §2.2); observable through §3.2 and §3.4 |
| AUTH-002 owner's door | §3.2 (`door: OWNER`), §3.4 |
| AUTH-003 guarded management area | §3.4 (the browser guard), §3.8 and §3.10 (the server's 401/403) |
| AUTH-004 session | §3.1, §3.2, §3.3, §3.4 |
| AUTH-005 register | §3.1 |
| AUTH-006 customer sign-in | §3.2 (`door: CUSTOMER`) |
| AUTH-007 own data only | §3.4, §3.5.4 |
| AUTH-008 sign out | §3.3 |
| AUTH-009 rate limits | §3.1, §3.2 (429), §2.8 |
| BOOK-001 confirm a booking | §3.6 |
| BOOK-002 choose treatment, therapist, time | §3.9, and reads of `treatments`, `categories`, `therapists`, `settings` (§3.5) |
| BOOK-003 free times without names | §3.9 |
| BOOK-004 confirmation page | `GET /v1/bookings/{id}` (§3.5.4), reads of `treatments`, `therapists`, `settings` |
| BOOK-005 cancel | §3.7 |
| BOOK-006 your bookings | `GET /v1/bookings` (§3.5.4), reads of `treatments`, `therapists`, `settings` |
| BOOK-007 this week | §3.9, `GET /v1/therapists` |
| DATA-001 tables seeded | none (migrations and seed, erd §8); observable through §3.5 |
| DATA-002 paged reads | §3.5.1–§3.5.2 |
| DATA-003 one record | §3.5.3 |
| DATA-004 only the owner changes records | §3.8 |
| DATA-005 pictures | §3.10 |
| DATA-006 what visitors make | §3.6, §3.8 (403 for a customer's `PUT`/`DELETE`) |
| DATA-007 a visitor's record is theirs | §3.5.4 |
| DATA-008 front end through the API | none of its own: it consumes §3.5, §3.8, §3.10 (a presentation and client requirement) |
| DATA-009 management area | §3.5, §3.8, §3.10; `settings` (booking rules) and `therapists` (shifts) take effect at the next §3.6/§3.7/§3.9 request |
| SITE-001 header and account link | §3.4 only (the icon) |
| SITE-002 footer | `GET /v1/categories` |
| SITE-003 call and Zalo dock | none — presentation only |
| SITE-004 home | `GET /v1/treatments`, `categories`, `gallery`, `therapists`, `reviews`, `settings` |
| SITE-005 menu | `GET /v1/treatments`, `categories` |
| SITE-006 one treatment | `GET /v1/treatments/{id}`, `treatments`, `categories`, `therapists`, `reviews`, `settings` |
| SITE-007 plans and prices | `GET /v1/plans`, `treatments`, `categories` |
| SITE-008 gallery | `GET /v1/gallery` |
| SITE-009 about us | `GET /v1/therapists`, `categories`, `reviews`, `treatments` |
| SITE-010 contact, map, hours | `GET /v1/faqs`; the numbers, address and hours are `content.json` — presentation |
| SITE-011 message form | none — the browser sends it to Agent Team; the API has no route (§1, §5) |
| SITE-012 policies, not-found | none — presentation only |
| SITE-013 words, colours, titles | none — presentation only |

Every endpoint above traces back to at least one requirement: §3.1 AUTH-005; §3.2 AUTH-002/006; §3.3 AUTH-008; §3.4 AUTH-004; §3.5 DATA-002/003/007; §3.6 BOOK-001; §3.7 BOOK-005; §3.8 DATA-004; §3.9 BOOK-003; §3.10 DATA-005. `GET /healthz` traces to the scaffold's start-up contract (overview §5), not to a requirement.

