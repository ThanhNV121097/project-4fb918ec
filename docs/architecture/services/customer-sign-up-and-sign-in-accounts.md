# Service design extension — Customer sign-up and sign-in: accounts

Story: `docs/auth/stories/customer-sign-up-and-sign-in-accounts.md` · Requirements: AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009 (AUTH-004 reused).

The project contract already specifies every endpoint this story needs — `POST /v1/auth/register` (§3.1), `POST /v1/auth/sign-in` with `door: CUSTOMER` (§3.2), `POST /v1/auth/sign-out` (§3.3), `GET /v1/auth/me` (§3.4) — plus the cookie (§2.2), the error catalog (§2.3), the validation boundary (§2.5), the rate counters (§2.8). **This file adds no endpoint, no error code and no detail code.** It does three things: it pins down the places where the contract was ambiguous for registration, it decides what the frontend changes when the mock goes, and it says which acceptance criteria belong to which owner. Paths are written without `/api`.

## 1. Endpoints used

| Endpoint | Auth | Built by | This story's part |
|---|---|---|---|
| `POST /v1/auth/register` | none | **this story** (handler, store, route) | all of it |
| `POST /v1/auth/sign-in` | none | owner sign-in story | called with `door: "CUSTOMER"`; no server change |
| `POST /v1/auth/sign-out` | none needed | owner sign-in story | called; no server change |
| `GET /v1/auth/me` | any session | owner sign-in story | called; no server change |

No user-list, user-by-id or profile endpoint exists or is added (AUTH-007 AC-2). `users` is not one of the nine `{collection}` names, so `GET /v1/users` and `GET /v1/users/{id}` already answer `404 NOT_FOUND`; the backend adds a test that proves it (SC-31).

## 2. `POST /v1/auth/register` — pinned down

The request, response and error table of project §3.1 stand unchanged. Clarifications, each an **additive refinement** of a sentence in §3.1 that the SRS decides:

| Point | Decision | Why |
|---|---|---|
| Order of work | 1) rate counter (429), before the body is read · 2) `Content-Type` and body shape via `apikit.Decode` (400) · 3) field values (422) · 4) hash · 5) one transaction: insert user, insert session (409 on `uq_users_email`) · 6) cookie and `201` | Story "Check order"; §2.3's check order. Every attempt counts toward the 20/hour, valid or not, as the mock already does. |
| Password **minimum** is counted in characters, **maximum** in bytes | `TOO_SHORT` when `utf8.RuneCountInString(password) < 8`; `TOO_LONG` when `len(password) > 72` | §3.1 says "8–72 bytes". AUTH-005 says "at least 8 characters" and SC-6 tests 7 characters. A 7-character Vietnamese password with accents is 8+ bytes and would pass a byte minimum, contradicting the SRS. 72 stays in bytes because that is the hash function's real limit. The browser's `minLength={8}` and the mock's `.length < 8` agree with the character rule. |
| Email shape | After trimming and lower-casing: no whitespace anywhere, exactly one `@`, text on both sides, 3–254 characters. No dot required in the domain. | Matches the mock's regex (`^[^@\s]+@[^@\s]+$`) so the same strings pass in both worlds; §3.1's "one `@` with text either side" did not say whitespace. |
| Blank checks | `name` and `email` are trimmed first; blank → `REQUIRED`, not `TOO_SHORT`. A missing `password` or `""` → `REQUIRED`; `password` is never trimmed. | §2.3's `REQUIRED` meaning. |
| `details` order | name, email, phone, password. `details[0]` is the first failing field (the one the form focuses). Only one detail per field. | §3.1 "first failing field is first". |
| `phone` | Trimmed, ≤ 30 characters (runes), no format check; blank → stored `''`. Echoed back as `""` when not given. | SC-7, story assumption. |
| `name` limit | 100 **characters** (runes), so 100 is accepted and 101 is `TOO_LONG` (SC-12, SC-14). | §2.5: `max` counts runes. |
| A cookie already on the request | Ignored (no lookup). The new token replaces it in the browser. | §3.1 notes. The old session row, if any, expires by itself. |
| Cookie on failure | A `4xx`/`5xx` never sets or clears `st_session`. | AUTH-005 "no session" (SC-4). |
| Logging | The request id and the outcome code only. Never the email, name, phone, password or hash. | Story privacy rule. |

**Success** — `201`, `Set-Cookie: st_session=<token>; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600` (`Secure` behind HTTPS), `Location: /v1/auth/me`:

```json
{ "email": "linh@example.com", "name": "Linh Trần", "phone": "", "role": "customer" }
```

**Every error this endpoint can answer** (project catalog, no new code):

| HTTP | `error.code` | `details[]` | Trigger |
|---|---|---|---|
| 429 | `RATE_LIMITED` | — (`Retry-After` header) | 21st attempt from the address in an hour; no body read, no account (SC-38) |
| 400 | `MALFORMED_REQUEST` | `UNKNOWN_FIELD` / `INVALID_TYPE` where it applies | not one JSON object, wrong `Content-Type`, wrong JSON type, a field the contract does not define, body over 1 MiB. `role` is *defined*, so it is accepted and discarded (SC-8) |
| 422 | `VALIDATION_FAILED` | `name`: `REQUIRED`, `TOO_LONG` · `email`: `REQUIRED`, `INVALID_FORMAT`, `TOO_LONG` · `phone`: `TOO_LONG` · `password`: `REQUIRED`, `TOO_SHORT`, `TOO_LONG` | any value rule; nothing created (SC-5, SC-6, SC-12, SC-14) |
| 409 | `CONFLICT` | `email`: `EMAIL_TAKEN` | address already registered in any capitals (SC-4); also the loser of a race, and a replay |
| 500 | `INTERNAL` | — | a query, hash or insert failed; the transaction is rolled back so nothing is created |
| 503 | `UNAVAILABLE` | — | database refused the connection |

The `details[].field` of an `EMAIL_TAKEN` is `email` so the form can mark the field. `409`'s `message` is display text; the frontend does not show it (it uses its own words, §4).

## 3. Sign-in, sign-out, me — what the customer door needs from them

No change to the owner story's contract. For the record, how the customer pages use it:

| Screen action | Call | Outcomes the form words |
|---|---|---|
| `/sign-in` submit | `POST /v1/auth/sign-in` `{ email, password, door: "CUSTOMER" }` | `200` → signed in (either role, AUTH-006 rule 4); `401 INVALID_CREDENTIALS` → "Check your email address and password." (wrong password, unknown email and blank-after-trim email are one answer, SC-18/19/27); `429` → "Too many attempts…" (SC-36/37); network failure or `5xx` → "We could not sign you in. Please try again." (SC-29) |
| "Sign out" on `/sign-in`, `/register`, `/account` | `POST /v1/auth/sign-out` (no body) | `204`; the page then drops to guest whatever the answer (AUTH-008 failure row) |
| Page load / reload | `GET /v1/auth/me` | `200` → signed in; `401` → guest (not an error) |

`door: "CUSTOMER"` never answers `403 NOT_AN_ADMIN`. The customer door signs an `admin` in as that user and the form then follows `next`, which `safeNext` guarantees is never `/admin…` (SC-28).

## 4. Frontend: what changes when the mock goes

The UI PR (#16) was reviewed for isolation, not for content; its mock was read here. It is **close to the contract and nothing in it is a reason to change the endpoint**. Where it departs, the departure is below with the frontend change named.

| Mock (UI PR #16) | Contract | Decision and frontend change |
|---|---|---|
| `Account { email, name, role }` | response also carries `phone` (`""` when not given) | Contract wins; the extra field is ignored by the form. Type gains `phone: string`. |
| Reasons `name`, `email`, `short`, `taken`, `credentials`, `rate`, `network` | `422` details, `409 EMAIL_TAKEN`, `401`, `429`, other | Mapped **inside the client module** (table below), so `AuthForm.tsx` keeps its `errorKey` switch. One reason is added: `long` (password over 72 bytes), see below. |
| `password` `maxLength` 72 (UTF-16 units) | max is 72 **bytes** | A password of accented letters can pass the input's limit and be refused by the server. The server answers `422 password TOO_LONG`; the form needs its own words: **add content key `pages.signin.error_long`**: "Your password is too long. Please use a shorter one." Mapped to the password field. This is the one new frontend string. |
| Sign-in mock `signInAccount` | one shared endpoint, `door` required | **Delete `signInAccount`.** The sign-in branch of `AuthForm` calls `signInWithPassword(email, password, "CUSTOMER")` from `src/lib/session.ts` (added by the owner story) and maps its result: `"ok"` → `navigate(next)`; `"invalid"` → reason `credentials` (field `email`, as today); `"limited"` → `rate`; `"unreachable"` → `network`. `"customer"` cannot occur at this door. |
| Register mock sets the session with `signIn(email, name, role)` | the cookie is the session; the browser must not store anything | Keep the call and the name: after the owner story, `session.ts` keeps `signIn(email, name?, role?)` as **in-memory adoption of a user the server just confirmed** (no storage, no password). The BE step makes sure it stays exported and storage-free, and removes the "demo sign-in" comment. It must not be deleted: `AuthForm` still calls it after `registerAccount`. |
| Mock counters (20/hour, 8 characters, case-insensitive duplicate) | server-side | Deleted with the mock. The server owns them; the frontend keeps `minLength={8}` only as a hint (`noValidate` stays so every refusal gets the form's words). |

**New client module** — `src/lib/customer-sign-up-and-sign-in-accounts.ts`, replacing `src/lib/mock/customer-sign-up-and-sign-in-accounts.ts` (deleted). It exports the same names `AuthForm` imports today: `registerAccount`, and the types `AuthField`, `AuthReason` (now with `long`), `AuthResult`, `Account`. It posts `{ name, email, phone, password }` as JSON to `/api/v1/auth/register` with `credentials: "same-origin"`, **never sends `role`**, and maps the answer:

| Answer | `AuthResult` |
|---|---|
| `201` | `{ ok: true, account: { email, name, phone, role } }` |
| `422`, `details[0]` is `name` (any code) | `{ ok: false, reason: "name", field: "name" }` |
| `422`, `email` (`REQUIRED`, `INVALID_FORMAT`, `TOO_LONG`) | `{ reason: "email", field: "email" }` |
| `422`, `password` `REQUIRED` or `TOO_SHORT` | `{ reason: "short", field: "password" }` |
| `422`, `password` `TOO_LONG` | `{ reason: "long", field: "password" }` |
| `422`, `phone` `TOO_LONG` (cannot happen: the input stops at 30; rune count ≤ UTF-16 units) | `{ reason: "network" }` (the generic sign-up failure) |
| `409` | `{ reason: "taken", field: "email" }` |
| `429` | `{ reason: "rate" }` |
| `400`, `5xx`, a non-JSON body, or `fetch` throwing | `{ reason: "network" }` — shown as "We could not create your account. Please try again." and the typed values stay (SC-15) |

The client never throws to the form for an HTTP outcome; `AuthForm`'s existing `catch` still covers a thrown error. No user id, token or hash appears in any client type. `?next=` stays purely client-side (`safeNext`), as the contract says (§3.1 notes); the server never sees it.

`content.json` gains exactly one key (`pages.signin.error_long`) on top of the eight the UI added; no token, no `theme.css` or `index.css` change.

## 5. Which acceptance criteria are proved where

| SC | Proved by |
|---|---|
| SC-1, 4, 5, 6, 7, 8, 11, 12, 14, 38, 40 | backend integration tests on `POST /v1/auth/register` (real Postgres via `TEST_DATABASE_URL`): status, `details`, row contents (`role`, `phone = ''`, hash not equal to the password), `Set-Cookie` flags, one user and one session row after a success, none after a refusal; 429 on the 21st with no row |
| SC-16, 18, 19, 21, 27, 36, 37, 40 | the owner story's sign-in tests, extended here with `door: "CUSTOMER"` cases (capitals, blank-after-trim, admin credentials accepted, the shared counter, 21st refused before any password check) |
| SC-23, 25, 34, 35 | `sign-out` and `me` tests (owner story) plus the browser flow: after sign-out the captured cookie answers `401` on `/v1/auth/me` |
| SC-31 | a test that `GET /v1/users` and `/v1/users/{id}` answer `404 NOT_FOUND` and that no route contains `users` |
| SC-30, 32, 33 | **owned by the bookings stories** (BOOK-004/006, DATA-007): the booking reads take the user from the session only, a guest gets `401`, another customer's booking id is `404`. This story contributes the rule (§2.2 of the contract) and the session guard; it has no private list of its own to test. |
| SC-2, 3, 9, 10, 13, 15, 17, 20, 22, 24, 26, 29, 39 | frontend: `safeNext`, `AuthPage`/`AuthForm` behaviour, the error mapping above, unchanged by the server |

## 6. Rate limiting and addresses

Exactly the contract's §2.8; restated only for what Dev must not get wrong: the registration counter is its **own** `ratelimit` instance (never shared with sign-in); the sign-in counter is the **one** instance the owner story created, taken from the same variable by both doors; the key is the client address as §2.8 defines it. Counters are in memory and reset on restart (single replica, accepted). A `429` counts and answers before the body is read, so a 21st attempt with a malformed body is `429`, not `400`.

## 7. Migration and rollout

No schema change (see the ERD extension §4). Rollout order is fixed by the dependency: the owner sign-in story's migration, endpoints and `session.ts` must be merged first. This story's BE PR adds one route (`POST /v1/auth/register`), one store method, one rate-limiter instance, and swaps the frontend client; rollback is a revert of that PR with no data cleanup (accounts it made remain valid).

## 8. Decisions recorded

| Decision | Rejected alternative | Why |
|---|---|---|
| Password minimum counted in characters, maximum in bytes | Bytes for both, as §3.1 reads literally | The SRS and SC-6 say "characters"; a byte minimum lets a short accented password through |
| Registration inserts user and session in one transaction | Insert user, then session, with the session failure answering `500` and leaving the account | A retry would hit `EMAIL_TAKEN` for an account the visitor was told failed |
| Duplicate decided by the unique index only | `SELECT` first, then insert | Racy anyway; the extra query buys nothing |
| Customer sign-in uses `signInWithPassword(…, "CUSTOMER")`; no customer-specific sign-in client | A second `signInAccount` calling the same endpoint | Two clients for one endpoint would drift on the cookie and the shared counter |
| One new frontend string, `error_long`, for a password over 72 bytes | Pre-limit the input by bytes in the browser, or truncate silently | The browser cannot count UTF-8 bytes in `maxLength`; truncating changes the password the visitor believes they set |
| No password-strength rule beyond length | A character-class rule | Story assumption; the owner did not ask |

## 9. Open points (none blocking)

| Point | Owner |
|---|---|
| Registration confirms an address is already registered (`EMAIL_TAKEN`); anyone can probe whether an address has an account. Accepted in the SRS; mitigated only by the 20/hour counter. | stakeholder (already informed in AUTH SRS §7) |
| Unicode normalisation of passwords is not applied (§ERD 2). | TL, none |
