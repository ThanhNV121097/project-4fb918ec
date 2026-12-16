# Story: Owner sign-in: admin session and guarded management area

Module: `auth` · Requirements: AUTH-001, AUTH-002, AUTH-003, AUTH-004 (AUTH-009 only as it applies to the shared sign-in endpoint)

## User story

As the **owner or an admin** of Sen Trắng Spa, I want to sign in at `/admin/sign-in` with my email and password and land in the management area, so that I can run the spa while nobody else can open or change it.

## Decisions made (assumptions)

- Endpoint names follow the architecture document and SRS: `POST /v1/auth/sign-in`, `POST /v1/auth/sign-out`, `GET /v1/auth/me` (the plan item's "login/logout" means these).
- One sign-in endpoint serves both doors. The owner's form sends `door: "admin"`; a customer's correct credentials on that door answer 403 with a distinct code and start no session. Without `door`, any valid user is signed in (used later by the customer story).
- The sign-in endpoint and its 20-per-hour-per-address limiter are built here because the owner's door needs them; the customer pages `/sign-in` and `/register` and `POST /v1/auth/register` belong to "Customer sign-up and sign-in: accounts".
- The `users` and `sessions` tables are created here. A starting customer account from `CUSTOMER_*` (architecture) is not part of this story.
- The reusable server guard (`RequireSession` / `RequireAdmin`: 401 without a session, 403 for a customer) is built here and exposed for every write; wiring it onto each collection's writes is done by "Site data from the database" (DATA-004). This story proves the guard on a write route that exists once both land, and by unit/handler tests on the guard itself.
- Owner credentials are `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (optional); requested from the owner with `request_secret` by the pipeline, never written in code.

## In scope

- Backend: migrations for `users` (email unique case-insensitive, name, phone, role, password hash, created at) and `sessions` (token hash, user, expiry); owner bootstrap at start; `POST /v1/auth/sign-in`, `POST /v1/auth/sign-out`, `GET /v1/auth/me`; the 14-day HttpOnly SameSite=Lax cookie; the admin/session guard middleware; the sign-in rate limiter.
- Frontend: rewrite `src/lib/session.ts` behind the same exports (`useSession`, `signIn`, `signOut`, `useRole`, `allowed`) so it reads `/v1/auth/me` and stores nothing in browser storage; rewire the `SignInForm` in `components/admin/SignInPage.tsx` on `pages/AdminSignIn.tsx` to the real endpoint with its error states; `RequireRole`/`OwnerOnly` in `App.tsx` and the management "Sign out" use the real session; the guest-side "You do not have access to this area" notice for a customer.

## Out of scope

- `/register`, `/sign-in` (customer) pages and `POST /v1/auth/register` — customer accounts story (AUTH-005, AUTH-006, AUTH-008, AUTH-009 registration counter).
- AUTH-007 (customer sees only own data) — enforced per collection by the data and booking stories.
- The management screens' content and what they write — `data` module; only that they draw for an admin is proven here.
- Attaching the guard to each collection's write routes — the data story (DATA-004); this story supplies the guard.
- Admin creation screens, password reset, email verification, third-party sign-in — not built (SRS §3).
- Removing the mock session's other users (`src/lib/demo.ts`) beyond what the session rewrite needs; guest-page edits.

## UI scope

Screens from the approved design: `/admin/sign-in` (default, generic-refusal error, customer-refusal error with link to `/sign-in`, empty-email inline error, rate-limit line, network-failure line, signed-in "Signed in as … Continue"); the management guard (redirect when signed out, "You do not have access to this area" notice inside the guest header/footer for a customer, management page for an admin); the management "Sign out" button; the footer "Staff sign-in" link. New words (rate-limit and network-failure lines, customer-refusal line) are added to `content.json`.

## Acceptance criteria

**Owner account and storage**

- SC-1 [AUTH-001 AC-1]: With an empty database and `ADMIN_EMAIL`/`ADMIN_PASSWORD` set, after start exactly one user exists with that email lower-cased and role `admin`, and signing in with that password works.
- SC-2 [AUTH-001 AC-2]: Starting a second time leaves one such user and the first password still signs in.
- SC-3 [AUTH-001 AC-3]: Starting with a different `ADMIN_PASSWORD` when an admin exists keeps the first password working and the new one refused.
- SC-4 [AUTH-001 AC-4]: With no owner configuration and no admin the server starts, creates no admin, and logs a message saying why.
- SC-5 [AUTH-001 AC-5]: The stored password is a hash (not the password), and `GET /v1/auth/me` and every sign-in response never contain the password or hash.
- SC-6 [AUTH-001 AC-1]: `ADMIN_NAME` is used as the name when given; otherwise the part of the email before `@`.

**Owner's door**

- SC-7 [AUTH-002 AC-1]: Entering the owner's right email and password on `/admin/sign-in` and pressing "Sign in" lands the browser on `/admin` with the Overview drawn.
- SC-8 [AUTH-002 AC-2]: Pressing Enter in the password field does the same as SC-7.
- SC-9 [AUTH-002 AC-3]: A wrong password shows "Check your email address and password." on the form, the visitor stays on `/admin/sign-in`, no session cookie is set, and the password field is cleared.
- SC-10 [AUTH-002 AC-4]: An email with no account shows the very same line and the same HTTP status as SC-9.
- SC-11 [AUTH-002 AC-5]: A customer account's right credentials are refused with a line saying this door is for the owner and admins, with a link to `/sign-in`; no session cookie is set and `/admin` stays closed.
- SC-12 [AUTH-002 AC-6, AC-7 behaviour 7]: The page shows the photograph, the spa's name, the three lines, the title "Owner sign-in", its description, "Email" and "Password" fields, "Sign in" and "For the owner and the admins only."
- SC-13 [AUTH-002 AC-7]: Pressing "Sign in" with an empty email shows "An email address is needed" under Email and sends no request.
- SC-14 [AUTH-002 AC-8]: When an admin is already signed in, opening `/admin/sign-in` shows "Signed in as <email>." and "Continue", which opens `/admin`.
- SC-15 [AUTH-002 AC-9]: `Owner@Example.com` signs in to the account `owner@example.com`.
- SC-16 [AUTH-002 rate limit, AUTH-009 AC-1]: The 21st sign-in attempt in an hour from one address answers 429 without checking the password, and the form shows "Too many attempts. Please try again later."; the right password still fails until the window passes.
- SC-17 [AUTH-002 upstream failure]: When the server cannot be reached the form stays and shows "We could not sign you in. Please try again.", not the wrong-password line.

**Guarded management area**

- SC-18 [AUTH-003 AC-1]: Signed out, opening `/admin/bookings` (or any `/admin…` address except `/admin/sign-in`) lands on `/admin/sign-in`.
- SC-19 [AUTH-003 AC-2]: With a customer session, `/admin` shows "You do not have access to this area" with "Signed in as <email>", "Your account" (to `/account`) and "Owner sign-in" (to `/admin/sign-in`) inside the guest header and footer; no management page is drawn and no management data is requested.
- SC-20 [AUTH-003 AC-3]: With the owner signed in, each of the eleven management addresses (Overview, Bookings, Treatments, a treatment's page, Kinds of care, Therapists, Plans, Reviews, Gallery, Questions, Booking rules) draws.
- SC-21 [AUTH-003 AC-4]: A `PUT`, `POST` or `DELETE` behind the admin guard without a session answers 401 and changes nothing.
- SC-22 [AUTH-003 AC-5]: The same write with a customer's session answers 403 and changes nothing.
- SC-23 [AUTH-003 AC-6]: The same write with the owner's session is allowed through the guard.
- SC-24 [AUTH-003 AC-7, AUTH-004 AC-3]: Pressing "Sign out" in the management area ends the session, lands on `/admin/sign-in`, and `/admin` then redirects there.
- SC-25 [AUTH-003 AC-8]: The footer's "Staff sign-in" opens `/admin`, which becomes `/admin/sign-in` when signed out.
- SC-26 [AUTH-003 expired session]: When the cookie has expired, the next guarded write answers 401 and reloading a management page goes to `/admin/sign-in`.

**Session**

- SC-27 [AUTH-004 AC-1]: A successful sign-in sets a session cookie that is HttpOnly, SameSite=Lax, and expires in 14 days (`Secure` when served over HTTPS).
- SC-28 [AUTH-004 AC-2]: Reloading a page, or opening another tab, keeps the owner signed in.
- SC-29 [AUTH-004 AC-4]: A cookie value captured before sign-out is answered as a guest (401 on `/v1/auth/me`) after sign-out, because the session row is deleted.
- SC-30 [AUTH-004 AC-5]: `GET /v1/auth/me` without a session, with an unknown cookie or with an expired one answers 401 and the page treats the visitor as a guest.
- SC-31 [AUTH-004 AC-6]: `GET /v1/auth/me` for a signed-in user returns email, name and role only.
- SC-32 [AUTH-004 AC-7]: After sign-in, `localStorage` and `sessionStorage` hold no session or credential; the database stores only a hash of the session token.
- SC-33 [AUTH-004 behaviour 2]: `useSession`, `signIn`, `signOut`, `useRole` and `allowed` keep their names and meanings; the header account icon reads "Sign in" for a guest and "Your account" when signed in.

## Dependencies

- Needs the scaffold's `internal/password`, `internal/ratelimit`, `internal/apikit` and the migration runner.
- "Site data from the database" (DATA-004) attaches this story's guard to collection writes; the two can merge in either order.
- Owner values `ADMIN_EMAIL`, `ADMIN_PASSWORD` (and optional `ADMIN_NAME`) must be supplied by the owner in Agent Team; until then nobody can sign in to the management area (SC-4).
- Customer story depends on this one (shared endpoint, tables, session).
