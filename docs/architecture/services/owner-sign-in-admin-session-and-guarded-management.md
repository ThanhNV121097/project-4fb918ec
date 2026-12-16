# Service design extension — Owner sign-in: admin session and guarded management area

Story: `docs/auth/stories/owner-sign-in-admin-session-and-guarded-management-area.md` · Requirements: AUTH-001, AUTH-002, AUTH-003, AUTH-004 (AUTH-009 as it applies to the shared sign-in endpoint).

The project contract already specifies every endpoint this story needs: `POST /v1/auth/sign-in` (§3.2), `POST /v1/auth/sign-out` (§3.3), `GET /v1/auth/me` (§3.4), the cookie and the guards (§2.2), the error catalog (§2.3), the validation boundary (§2.5) and the sign-in rate counter (§2.8). **This file adds no endpoint, no error code and no detail code.** It does five things: it settles names the task text got differently, pins down what the contract left ambiguous, defines the Go guard that the data story's writes call, decides what the frontend changes when the mock goes, and says which acceptance criterion is proved where. Paths are written without `/api`.

## 1. Names: the contract wins over the task text

The plan item says `POST /v1/auth/login` and `POST /v1/auth/logout`; the story file says "the plan item's login/logout means these". The merged contract names them **`POST /v1/auth/sign-in`** and **`POST /v1/auth/sign-out`**, and the customer story's design and the UI mock already call those. Those are the routes. The story file's remark that the owner's form sends `door: "admin"` and that a missing `door` signs any valid user in is **superseded** by §3.2: `door` is required and is `OWNER` or `CUSTOMER` (upper-case, as the mock already sends it). A missing `door` is `400`, an unknown value `422 NOT_ONE_OF`.

## 2. Endpoints this story builds

| Endpoint | Auth | Used by | Rate limit |
|---|---|---|---|
| `POST /v1/auth/sign-in` | none | `/admin/sign-in` (`door: "OWNER"`); the customer story's `/sign-in` later (`door: "CUSTOMER"`) | the **one** sign-in counter, 20 / hour / client address |
| `POST /v1/auth/sign-out` | none needed | management "Sign out"; the customer story's links | none |
| `GET /v1/auth/me` | any session | `useSession` on every page load | none |

`POST /v1/auth/register` is **not** built here (customer story). No other route is added.

### 2.1 `POST /v1/auth/sign-in` — pinned down

The request, response and error table of project §3.2 stand. Order of work, so tests and the frontend can rely on it:

| Step | Check | Answer |
|---|---|---|
| 1 | Rate counter for the client address (`ratelimit.ClientIP`), **before the body is read** and before any password work. Every attempt counts, whatever it turns out to be. | `429 RATE_LIMITED`, `Retry-After` |
| 2 | `Content-Type: application/json`, one JSON object, no unknown field, `email`, `password`, `door` all present and strings (`apikit.Decode` into a struct with `*string` members, so *absent* and *empty* differ). | `400 MALFORMED_REQUEST` (+ `UNKNOWN_FIELD` / `INVALID_TYPE` detail where it applies). An absent `email`, `password` or `door` is `400`; an **empty string** is not (step 4). |
| 3 | `door` is `OWNER` or `CUSTOMER`. | `422 VALIDATION_FAILED`, detail `{field:"door", code:"NOT_ONE_OF"}` |
| 4 | Lookup by `strings.ToLower(strings.TrimSpace(email))`. **Always run one `password.Check`**: against the user's hash if found, against a fixed dummy bcrypt hash of the same cost (built once at start with `password.Hash`) if not found or the email is blank. A blank email or password never short-circuits. | — |
| 5 | Check failed (unknown email, wrong password, blank email or password). | `401 UNAUTHENTICATED`, detail `INVALID_CREDENTIALS`, message `Check your email address and password.` — byte-identical for every cause (AUTH-002 AC-3/AC-4) |
| 6 | Password right, `door = OWNER`, `role = customer`. **No session row, no cookie.** | `403 PERMISSION_DENIED`, detail `NOT_AN_ADMIN`, message `This door is for the owner and the admins.` |
| 7 | Password right (and role `admin`, or `door = CUSTOMER`). Insert the session, set the cookie. | `200` with `{ email, name, phone, role }` |

Why the password is checked before the door: step 6 must only be reachable with the **right** password. Telling a stranger "this account is a customer" for a *wrong* password would let anyone list which addresses are customers; with the right password it reveals nothing the caller did not already hold (accepted in AUTH SRS §7).

**Cookie** (every success, project §2.2): `st_session=<43-char base64url of 32 random bytes from crypto/rand>; Path=/; Max-Age=1209600; HttpOnly; SameSite=Lax`, plus `Secure` when `X-Forwarded-Proto` is `https`. A cookie that the request already carries is **ignored and never reused** (session fixation); the new session simply replaces it in the browser. A `4xx` or `5xx` never sets or clears `st_session`.

**Response body** — `{ "email": "owner@example.com", "name": "Owner", "phone": "", "role": "admin" }`. `phone` is `""` when none. Never the id, the hash, the token or the expiry. Header `Cache-Control: no-store`.

**Every error this endpoint can answer** (project catalog, no new code):

| HTTP | `error.code` | `details[]` | Trigger |
|---|---|---|---|
| 429 | `RATE_LIMITED` | — (`Retry-After`) | the 21st attempt in an hour; no body read, no password check; the right password is still refused until the window passes |
| 400 | `MALFORMED_REQUEST` | `UNKNOWN_FIELD` / `INVALID_TYPE` | wrong `Content-Type`, not a JSON object, over 1 MiB, unknown field, wrong type, `email` / `password` / `door` absent |
| 422 | `VALIDATION_FAILED` | `door`: `NOT_ONE_OF` | `door` is neither `OWNER` nor `CUSTOMER` |
| 401 | `UNAUTHENTICATED` | `INVALID_CREDENTIALS` | step 5 |
| 403 | `PERMISSION_DENIED` | `NOT_AN_ADMIN` | step 6 |
| 500 | `INTERNAL` | — | the lookup, hash check or session insert failed (logged with the request id; nothing created) |
| 503 | `UNAVAILABLE` | — | the database refused the connection |

### 2.2 `POST /v1/auth/sign-out`

As project §3.3. Pinned down: any request body (`Content-Length > 0` or a chunked body that is not empty) is `400 MALFORMED_REQUEST` and does **not** clear the cookie; otherwise the answer is `204` and `Set-Cookie: st_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` on every path — no cookie, a malformed cookie, an unknown or already-ended session all answer the same `204`. When the cookie decodes, `DELETE FROM sessions WHERE token_hash = $1` runs; if that fails the cookie is **still cleared in the same response** and the answer is `500 INTERNAL` (`503` for a refused connection), as §3.3 states. The frontend drops to guest whatever the status (AUTH-008's failure row).

### 2.3 `GET /v1/auth/me`

As project §3.4. `200 { email, name, phone, role }` for a live session; `401 UNAUTHENTICATED` for no cookie, a malformed cookie, an unknown session or an expired one (identical bodies). A database failure while resolving a cookie is `500`/`503`, **not** `401`: an outage must not look like "you are signed out". The frontend nevertheless treats any failure to ask as a guest (see §5), because a guest sees the door and can retry.

## 3. The guard — the contract the data story's writes call

The project contract (§2.2) names one middleware and three guards. This story builds them in `internal/auth` so that every other story imports exactly one thing. Names are fixed here so the data and booking stories can code against them before this PR merges.

```go
package auth

// User is the signed-in caller. ID is the user's uuid in canonical text form
// (id::text); it is for SQL scoping on the server and is never serialised.
type User struct {
    ID, Email, Name, Phone, Role string
}

// Middleware resolves the st_session cookie on EVERY request (query 4 of the
// ERD extension) and stores the outcome in the request context. It never
// rejects: a guest, an expired cookie and an unknown cookie all pass through
// as "no user". A database failure while resolving is stored as the error and
// surfaces only where a guard or /me asks for the user, so a public read with a
// stale cookie still works during an outage.
func (s *Store) Middleware(next http.Handler) http.Handler

// FromContext is the user the middleware resolved, if any. It does not touch
// the database and is safe to call in a handler that allows guests.
func FromContext(ctx context.Context) (User, bool)

// RequireUser, RequireAdmin and RequireCustomer answer the failure themselves
// (through apikit.Fail) and report false; the handler returns at once.
//   no session                      -> 401 UNAUTHENTICATED
//   resolving failed                -> 500 INTERNAL / 503 UNAVAILABLE
//   RequireAdmin, role != admin     -> 403 PERMISSION_DENIED
//   RequireCustomer, role != customer -> 403 PERMISSION_DENIED
func RequireUser(w http.ResponseWriter, r *http.Request) (User, bool)
func RequireAdmin(w http.ResponseWriter, r *http.Request) (User, bool)
func RequireCustomer(w http.ResponseWriter, r *http.Request) (User, bool)
```

Rules the guard keeps:

- **First in the handler.** Per the check order of §2.2 — `401`, `403`, `429`, `400`, `422`, `409` — the guard runs before the body is read, before a rate limiter and before any lookup of the record: a stranger learns nothing about whether `PUT /v1/treatments/x` exists (`404` comes only after the guard, §2.2). A handler that calls `auth.RequireAdmin` after parsing its body is a review block.
- **The guard is the only place a role is read.** A handler never compares `user.Role` itself, and no handler reads a role, user id or email from the request as authority (§2.2 "Roles").
- **Wired in `server.Handler`**: `apikit.RequestID(apikit.PathGuard(store.Middleware(mux)))`. The data story's generic write layer calls `auth.RequireAdmin` in its `POST`/`PUT`/`DELETE` handlers and the booking stories call `RequireCustomer`/`RequireUser`; until they do, the data story's writes refuse everything (overview §6), which stays safe.
- **This story's own proof of the guard** is a test-only route in `internal/server` tests (`POST /v1/_guarded` mounted by the test, **never** by `routes`) — see §6. It proves 401/403/200 without waiting for the data story, and nothing guarded ships that is not a real feature.

### 3.1 Owner bootstrap (AUTH-001)

`auth.Bootstrap(ctx, pool, cfg)` is called from `cmd/api/main.go` **after** `migrate.Up` and **before** `ListenAndServe`, so the first request after `/healthz` is green already finds the owner. It returns an error only for a database failure (start-up fails, as for a failed migration); every configuration problem is a logged line and a normal start.

| Condition | Result | Log line (no email password, never the hash) |
|---|---|---|
| `ADMIN_EMAIL` and `ADMIN_PASSWORD` both set, no `admin` row | One admin created (query 1): email lower-cased, name = `ADMIN_NAME` else the part before `@`, truncated to 100 characters | `owner account created` |
| Either value empty | none created; the server starts | `no owner account: ADMIN_EMAIL and ADMIN_PASSWORD are not both set` (AC-4) |
| An `admin` row exists | nothing, whatever the values (no overwrite, no rehash) | `owner account already exists; configuration ignored` (AC-2, AC-3) |
| `ADMIN_PASSWORD` shorter than 8 characters or longer than 72 bytes (`password.Hash` refuses it) | none created; the server starts | `no owner account: ADMIN_PASSWORD does not meet the password rules` |
| `ADMIN_EMAIL` has no `@` or is over 254 characters or the name over 100 | none created; the server starts | `no owner account: ADMIN_EMAIL is not a valid address` |
| `ADMIN_EMAIL` already belongs to a **customer** | none created; never promoted | `no owner account: ADMIN_EMAIL is already a customer's address` |

The expired-session purge (`DELETE … WHERE expires_at < now()`) runs once right after bootstrap and then hourly in a goroutine stopped by the start-up context; a failure is logged and tried again next hour.

## 4. Where code lives

| File | Contents |
|---|---|
| `internal/auth/store.go` | `Store` (pgx pool): `UserByEmail`, `CreateSession`, `Resolve`, `DeleteSession`, `PurgeExpired`, `CreateAdminIfNone`; the token generation and hashing |
| `internal/auth/guard.go` | `Middleware`, `FromContext`, `RequireUser/Admin/Customer` |
| `internal/auth/bootstrap.go` | `Bootstrap`, the hourly purge |
| `internal/server/auth.go` | the three handlers and `routes` registration (one added line in `server.routes`); owns the **one** sign-in `*ratelimit.Limiter` (`ratelimit.New(20, time.Hour)`) and exposes it for the customer story to reuse, never a second instance |
| `migrations/20261216091000_accounts.{up,down}.sql`, `…091100_bookings_user.{up,down}.sql` | see the ERD extension §4 |
| `.env.example`, `config` | `ADMIN_*` already present; nothing new |

The three auth routes are registered with explicit methods (`mux.Handle("POST /v1/auth/sign-in", …)`), ahead of the generic `{collection}` pattern, so `/v1/auth/me` is never read as a collection named `auth`.

## 5. Frontend: what changes when the mock goes

The UI PR (#15) was reviewed for isolation, not for content; its mock `src/lib/mock/owner-sign-in-admin-session-and-guarded-management.ts` was read here. **Its shape matches the contract** (`AuthUser { email, name, phone, role }`, `Door = "OWNER" | "CUSTOMER"`, outcomes `ok | invalid | not_admin | limited`), so the swap is one module plus two lines in `session.ts`. Where it departs, the departure is below with the frontend change named.

| Mock | Contract | Decision and frontend change |
|---|---|---|
| Session kept in `localStorage` (`agentteam:session`) by `keepUser`, read by `fetchMe` | The cookie is the session; AUTH-004 AC-7: nothing in browser storage | **Deleted with the mock.** `session.ts` no longer imports `keepUser`. Its demo `signIn(email, name?, role?)` becomes **in-memory adoption** of a user the server just confirmed (`set(toSession(…))`, no storage, no password) — it must stay exported because `AuthPage` still calls it after registration until the customer story's BE swaps in the real sign-in (customer story design §4 says the same); the "demo sign-in" comment is removed. A reload after it shows the visitor as the server knows them. |
| `fetchMe` never fails | `GET /v1/auth/me` is `200` or `401` or a failure | The real `fetchMe` returns the user on `200`, `null` on `401`, and **throws** on anything else or a network error. `session.ts` already maps a throw to a guest (`.then(…, () => set(null))`), so no change there; the cost is that a database outage during a reload sends an owner to the door, which is accepted: the door is drawn and a retry works. |
| `postSignIn` returns `{kind:"ok"|"invalid"|"not_admin"|"limited"}` and never throws for an HTTP outcome | `200` / `401` / `403` / `429` / `5xx` | **The new client keeps this exact return type.** Mapping inside the module: `200` → `ok` (body is the user); `401` → `invalid`; `403` with a detail `NOT_AN_ADMIN` → `not_admin` (any other `403` → throws, shown as "unreachable"); `429` → `limited`; `5xx`, an unreadable body, or `fetch` throwing → **throws**, which `signInWithPassword` already turns into `"unreachable"` ("We could not sign you in. Please try again."). `SignInForm` and `session.ts` are therefore unchanged. |
| The mock's 20-attempt counter, demo accounts, demo password | server | Deleted. The 21st attempt is the server's `429`. |
| `postSignOut` clears local state | `POST /v1/auth/sign-out`, `204` | The new client posts with no body and no `Content-Type`, and **never throws**: a failed request still resolves, so `signOut()` ends with `set(null)` regardless (AUTH-008's failure row). |
| Name shown after sign-in | server's `name` | The owner's name is `ADMIN_NAME` or the email's first part; `DashboardLayout` shows `session.name`. No change. |

**New client module** — `src/lib/owner-sign-in-admin-session-and-guarded-management.ts`, replacing `src/lib/mock/owner-sign-in-admin-session-and-guarded-management.ts` (deleted). Exports `fetchMe`, `postSignIn`, `postSignOut` and the types `AuthUser`, `Door`, `SignInOutcome` (`keepUser` is gone). Every call uses the data client's base (`import.meta.env.VITE_API_URL ?? "/api"`, trailing slash trimmed, then `/v1/auth/…`) and `credentials: "include"`, as the data story's client does, so the cookie travels on the same terms as the reads. The sign-in call sends `{ email, password, door }` as JSON (`Content-Type: application/json`); the form trims nothing the user typed — the server trims and lower-cases the email. No user id, token or hash appears in any client type. The password is held in component state only for the call and cleared on any refusal (already so).

**Files the BE PR touches in the frontend** (and no others): the new client module; the deleted mock; `src/lib/session.ts` (import path, the two `keepUser` calls, the comment); nothing in `App.tsx`, `SignInPage.tsx`, `content.json` (the five new keys are the UI PR's), `theme.css` or `index.css`.

**The browser's guard is a courtesy, the server's is the rule.** `OwnerOnly`/`RequireRole` decide what is drawn; the management screens' writes are refused by `auth.RequireAdmin` (§3) whatever the browser does. A customer opening `/admin` makes **no** management request, because `OwnerOnly` draws the notice before its children mount (AUTH-003 AC-2).

**Another tab.** A tab reads `/me` once, at load. Signing out in tab A leaves tab B drawn as signed in until its next load or until a write answers `401`; reload (AC) is the specified behaviour ("opening the site in another tab shows the same user" is about a new tab). Not built: a focus re-check — nothing in the SRS asks for it.

## 6. Which acceptance criteria are proved where

| SC | Proved by |
|---|---|
| SC-1, 2, 3, 4, 6 | `auth.Bootstrap` tests with a real Postgres (`TEST_DATABASE_URL`): empty DB + config → one admin, email lower-cased, name rule; second run → still one and the first password still checks; different password → first checks, second does not; empty config → no row and a log line; a customer already on `ADMIN_EMAIL` → no promotion; a 7-character password → no row, server still starts |
| SC-5, 27, 29, 30, 31, 32 (server half) | sign-in / me / sign-out handler tests: `password_hash` is a bcrypt string not equal to the password; the three bodies hold exactly `email, name, phone, role`; `Set-Cookie` carries `HttpOnly`, `SameSite=Lax`, `Max-Age=1209600` (and `Secure` with `X-Forwarded-Proto: https`); the `sessions` row holds a 32-byte hash that is not the cookie value; a replay of the cookie after sign-out is `401` on `/me`; an unknown, malformed and expired cookie (row aged with `UPDATE … SET expires_at`, `created_at` moved back to keep the CHECK) are `401` |
| SC-9, 10, 11, 15, 16 | sign-in handler tests: wrong password and unknown email give an identical status, code and body and no `Set-Cookie`; a customer at `door: OWNER` gets `403 NOT_AN_ADMIN` and no `Set-Cookie`, no `sessions` row; `Owner@Example.com` signs in; the 21st attempt is `429` before the body is read (a malformed 21st body is still `429`) and a right password after the limit is refused — the limiter is built with a short test window or a fake clock, never by waiting an hour |
| SC-21, 22, 23, 26 | **guard tests** on a test-only route (§3): no cookie → `401`; customer cookie → `403`; admin cookie → `200`; an expired cookie → `401`. The same assertions on the data story's real `PUT /v1/treatments/{id}` become the integration check once both PRs are on `main`; until then the test-only route proves the guard |
| SC-7, 8, 12, 13, 14, 17, 18, 19, 20, 24, 25, 28, 33 | browser flows at Verify (run local): sign in as the configured owner and land on `/admin`; Enter submits; the empty-email message; the generic line, the customer refusal with its link, the rate line (a tester sets `RATELIMIT_TEST_WINDOW`), and the unreachable line (backend stopped); each of the eleven management addresses draws for the owner; signed out → `/admin/bookings` lands on `/admin/sign-in`; customer session → the notice (the verifying run signs in a customer only once the customer story or `CUSTOMER_*` provides one); "Sign out" lands on `/admin/sign-in`; reload and a second tab stay signed in; browser storage holds nothing |

SC-19's customer session cannot exist until a customer account does. This story does not build `CUSTOMER_*` or registration (the ERD extension §5); the notice is proved against the mock-era UI review and re-proved by the customer story's Verify. That is stated here so Verify does not report it as a failure of this story.

## 7. Rollout and rollback

1. Merge order: the data story's BE PR (migrations 1–4) → **this** BE PR (migrations 5–6, auth package, routes, frontend swap) → the customer story's BE PR (registration; no migration). The migration guard in `…091100_bookings_user` turns a wrong order into a readable start-up failure.
2. The owner supplies `ADMIN_EMAIL` and `ADMIN_PASSWORD` (and optionally `ADMIN_NAME`) in Agent Team before the first run; the pipeline declares them with `request_secret`. Until then nobody can sign in to the management area and the log says why (SC-4). Choosing a password later and restarting works only while **no admin row exists**; changing it afterwards needs the project team (SRS open question), and a wrong first value is fixed by deleting the admin row, not by editing configuration.
3. Rollback is a revert of the BE PR plus the two `down` files in reverse order (ERD extension §4). Accounts and sessions are lost on a `down`; the owner is recreated at the next start.

## 8. Decisions recorded

| Decision | Rejected alternative | Why |
|---|---|---|
| Routes are `sign-in` / `sign-out`, `door` is a required upper-case enum | `login` / `logout` of the plan text; the story file's lower-case optional `door` | The merged contract, the customer story's design and the UI mock already use the former; a second spelling would be two contracts for one endpoint. A required `door` means a form can never sign in at the wrong door by omission. |
| Password checked **before** the door decision; always one bcrypt compare, even for an unknown or blank email | Refuse a customer at the owner's door by looking at the role first; skip the hash for a blank email | The first reveals which addresses are customers to anyone who guesses; the second makes "unknown" measurably faster than "wrong password". |
| The guard is functions that answer their own failure (`RequireAdmin(w, r) (User, bool)`), in one package every story imports | A wrapper `auth.Admin(handler)`; per-handler checks of `user.Role` | A wrapper cannot run in the middle of the generic write layer's per-collection logic (e.g. "add a booking is not an owner action"); per-handler role comparisons drift. One function, one place that reads the role. |
| A failed session lookup is `500`/`503` at the guard and `/me`, never a silent guest | Treat any lookup error as "no user" | An outage would sign everyone out and look like a wrong password; a `401` that is really a `500` hides the fault from the owner and the logs. |
| Bootstrap creates the owner with one `INSERT … WHERE NOT EXISTS`, never promotes an existing customer, never updates | Upsert by email; promote the customer who owns `ADMIN_EMAIL` | An upsert would overwrite a password on restart (AUTH-001 AC-3); promotion turns a public sign-up into an admin. |
| One sign-in `Limiter` instance, created in `internal/server/auth.go` and reused by the customer story | One per door | AUTH-009: the two forms share one counter. |
| The session cookie value is the base64url token; the hash is of the **bytes** | Hash of the base64 text | A single canonical input; a malformed cookie is refused without a query. |
| No sliding renewal, no "log out everywhere", no admin creation endpoint | Any of them | SRS §3 and contract §2.2: fixed 14 days; admins come from configuration. |

## 9. Open points (none blocking)

| Point | Owner |
|---|---|
| Forgotten owner password has no self-service path (AUTH SRS §7 open question; the proposed default stands). | stakeholder |
| `RATELIMIT_TEST_WINDOW` shortens every limiter in the process, including the sign-in one, on runs the workspace tests; production never sets it. | none |
| The in-memory limiter resets at restart and does not span replicas (contract §2.8; one replica). | TL, none |
