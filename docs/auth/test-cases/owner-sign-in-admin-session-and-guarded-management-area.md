# Test cases — Owner sign-in: admin session and guarded management area

Module: `auth` · Story: `docs/auth/stories/owner-sign-in-admin-session-and-guarded-management-area.md` · Requirements: AUTH-001, AUTH-002, AUTH-003, AUTH-004 (AUTH-009 as it applies to the shared sign-in endpoint)

Risk level: **high**. This item decides who may open and change the management area and who holds an owner session, so every denial and every refusal is covered.

## Conventions used by these cases

- Endpoints (from the story's decisions): `POST /v1/auth/sign-in` (body `email`, `password`, optional `door`), `POST /v1/auth/sign-out`, `GET /v1/auth/me`.
- The owner's door sends `door: "admin"`. A customer's correct credentials on that door are refused and start no session.
- Owner values: `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (optional). The test owner's values are set in the test environment and are never written in these cases; the case refers to them as "the owner's configured email and password".
- A request field the contract does not define is refused with 400 `MALFORMED_REQUEST`.
- Refused write without a session: 401 `UNAUTHENTICATED`. Customer session on a write: 403 `PERMISSION_DENIED`. Refused sign-in attempt over the limit: 429 `RATE_LIMITED`.
- Wording of the page's lines is checked word for word against the design.
- The guarded write used in these cases is `PUT /v1/treatments/<id>` (and `POST` and `DELETE` on `/v1/treatments`), the write route the story proves the guard on. Its existence depends on the data story's collection routes; see `## Not checked here`.

## Owner account and storage (AUTH-001)

**Scenario**: Owner account is created at first start from configuration (SC-1)
**Given**: an empty `users` table and `ADMIN_EMAIL` set to the owner's email in mixed case, with `ADMIN_PASSWORD` set
**When**: the server starts
**Then**: exactly one `users` row exists whose email is the configured address lower-cased and whose role is `admin`; `fetch_url` `POST /v1/auth/sign-in` with that email and password answers 200
Traces: SC-1 (AUTH-001 AC-1)
Check: fetch_url

**Scenario**: A second start leaves one owner and the first password still works (SC-2)
**Given**: the owner account from the previous case exists and the configuration is unchanged
**When**: the server is restarted
**Then**: still exactly one `users` row with role `admin` for that email; `fetch_url` `POST /v1/auth/sign-in` with the same email and password answers 200
Traces: SC-2 (AUTH-001 AC-2)
Check: fetch_url

**Scenario**: A changed password at a later start does not overwrite the existing one (SC-3)
**Given**: an admin already exists with password P1 and `ADMIN_PASSWORD` is changed to P2 in the configuration
**When**: the server is restarted
**Then**: `fetch_url` `POST /v1/auth/sign-in` with P1 answers 200; with P2 it answers 401 `UNAUTHENTICATED` with the same body as a wrong password
Traces: SC-3 (AUTH-001 AC-3)
Check: fetch_url

**Scenario**: No owner configuration and no admin: the server starts with no admin and says why (SC-4)
**Given**: an empty `users` table and `ADMIN_EMAIL` and `ADMIN_PASSWORD` both unset
**When**: the server starts
**Then**: `fetch_url` `GET /health` (or the service's root) answers 200 — the server runs; no `users` row has role `admin`; the start log holds one line stating that no owner account was created because the owner configuration is missing
Traces: SC-4 (AUTH-001 AC-4 and the Missing configuration row)
Check: fetch_url

**Scenario**: The stored password is a hash and no response carries the password or the hash (SC-5)
**Given**: the owner account exists, created from `ADMIN_PASSWORD` set to a known value
**When**: the `users` row is read, a successful `POST /v1/auth/sign-in` is sent, and `GET /v1/auth/me` is sent with the session cookie
**Then**: the stored `password_hash` is not equal to the configured password and is not a substring of the response bodies; the sign-in body and the `/v1/auth/me` body contain neither the password nor the hash
Traces: SC-5 (AUTH-001 AC-5)
Check: fetch_url

**Scenario**: The owner's name comes from `ADMIN_NAME`, or from the email's first part when it is not set (SC-6)
**Given**: a first start with `ADMIN_EMAIL=owner@example.com`, `ADMIN_NAME="Chủ spa"`; then a fresh empty database and a first start with the same email and no `ADMIN_NAME`
**When**: `GET /v1/auth/me` is sent after signing in each time
**Then**: the first answer holds `"name":"Chủ spa"`; the second holds `"name":"owner"`
Traces: SC-6 (AUTH-001 AC-1, name rule)
Check: fetch_url

## Owner's door: /admin/sign-in (AUTH-002)

**Scenario**: The owner signs in with the right credentials and lands on the Overview (SC-7)
**Given**: the owner account exists; the browser has no session; the page `/admin/sign-in` is open
**When**: the owner types the configured email into "Email", the configured password into "Password", and presses "Sign in"
**Then**: the browser address is `/admin`; the page shows the Overview heading drawn for an admin; the response to the sign-in request set a session cookie
Traces: SC-7 (AUTH-002 AC-1)
Check: interact_page

**Scenario**: Enter in the password field signs in the same way (SC-8)
**Given**: the owner account exists; `/admin/sign-in` is open with no session
**When**: the owner types the configured email into "Email", the configured password into "Password", and presses Enter in the password field
**Then**: the browser address is `/admin` and the Overview is shown
Traces: SC-8 (AUTH-002 AC-2)
Check: interact_page

**Scenario**: A wrong password shows the generic line, stays on the page, sets no cookie and clears the password field (SC-9)
**Given**: the owner account exists; `/admin/sign-in` is open with no session
**When**: the owner types the configured email and the password "wrong-password-123" and presses "Sign in"
**Then**: the text "Check your email address and password." shows on the form; the address stays `/admin/sign-in`; the "Password" field's value is empty; the response carries no `Set-Cookie` for the session; `fetch_url` of `POST /v1/auth/sign-in` with the same body answers 401 `UNAUTHENTICATED`
Traces: SC-9 (AUTH-002 AC-3)
Check: interact_page

**Scenario**: An unknown email gets the very same line and the same status as a wrong password (SC-10)
**Given**: no account exists for `nobody@example.com`; `/admin/sign-in` is open
**When**: the visitor types `nobody@example.com`, the password "any-password-123", and presses "Sign in"; then `fetch_url` `POST /v1/auth/sign-in` with `{"email":"nobody@example.com","password":"any-password-123","door":"admin"}`
**Then**: the form shows exactly "Check your email address and password."; the HTTP status is 401 and the response body is byte-identical to the body of a wrong-password sign-in for the owner
Traces: SC-10 (AUTH-002 AC-4)
Check: interact_page

**Scenario**: A customer's right credentials on the owner's door are refused with the owner-and-admins line and a link, and no session starts (SC-11)
**Given**: a customer account `guest@example.com` with a known password exists; `/admin/sign-in` is open
**When**: the customer's email and password are entered and "Sign in" is pressed; then `fetch_url` `POST /v1/auth/sign-in` with `{"email":"guest@example.com","password":"<its password>","door":"admin"}`
**Then**: the form shows the line that this door is for the owner and admins, with a link whose target is `/sign-in`; the address stays `/admin/sign-in`; the response is 403 `PERMISSION_DENIED`, sets no session cookie; `fetch_url` `GET /v1/auth/me` with no cookie answers 401; `/admin` stays closed to this visitor
Traces: SC-11 (AUTH-002 AC-5, Not permitted row)
Check: interact_page

**Scenario**: The owner's door shows its photograph, name, three lines, title, description, fields, button and note (SC-12)
**Given**: no session; `/admin/sign-in` is open
**When**: the page loads
**Then**: the visible text contains, in this order: "Owner sign-in"; "Run the spa: bookings, the menu and the team."; the labels "Email" and "Password"; the placeholder `you@example.com` on the email field; the button "Sign in"; "For the owner and the admins only."; the three lines "Today's bookings and who is on shift", "Treatments, prices and plans" and "Therapists' days and the booking rules"; the spa's name "Sen Trắng Spa"; and the photograph element is present
Traces: SC-12 (AUTH-002 AC-6, behaviour 7)
Check: render_url

**Scenario**: An empty email shows the inline line and sends no request (SC-13)
**Given**: `/admin/sign-in` is open with no session; the Email field is empty
**When**: "Sign in" is pressed
**Then**: "An email address is needed" shows under the Email field; no request is sent to `POST /v1/auth/sign-in` (the browser's network log holds none for this press); the Password field keeps what was typed
Traces: SC-13 (AUTH-002 AC-7, Invalid input row)
Check: interact_page

**Scenario**: An admin already signed in sees "Signed in as" and Continue, which opens /admin (SC-14)
**Given**: the owner is signed in with a valid session cookie
**When**: `/admin/sign-in` is opened and "Continue" is pressed
**Then**: the page shows "Signed in as <the owner's email>." and the button "Continue"; after pressing "Continue" the address is `/admin` and the Overview is shown
Traces: SC-14 (AUTH-002 AC-8)
Check: interact_page

**Scenario**: Capitals in the email do not block sign-in (SC-15)
**Given**: the owner account is stored as the configured email in lower case
**When**: the owner types the configured email with its first letter capitalised and a capital in the domain, `Owner@Example.com`, and the configured password, and presses "Sign in"
**Then**: the browser address is `/admin` and the Overview is shown
Traces: SC-15 (AUTH-002 AC-9)
Check: interact_page

**Scenario**: The 21st sign-in attempt from one address in an hour is refused with 429 before the password is checked (SC-16)
**Given**: 20 sign-in attempts (any result) have been made from one client address within the hour; the next attempt is made from the same address
**When**: `fetch_url` `POST /v1/auth/sign-in` with the owner's right email and password and `door: "admin"` is sent; then the same form is submitted on `/admin/sign-in` in the browser
**Then**: the response is 429 `RATE_LIMITED` with a `Retry-After` header; the form shows "Too many attempts. Please try again later."; the right password still does not sign in until the window passes
Traces: SC-16 (AUTH-002 Rate limit row, AUTH-009 AC-1, AC-2)
Check: interact_page

**Scenario**: With the server unreachable the form shows the network line and not the wrong-password line (SC-17)
**Given**: `/admin/sign-in` is open with no session; the backend is stopped (the gateway answers 502)
**When**: the owner types the configured email and password and presses "Sign in"
**Then**: the form stays with the typed email; the text "We could not sign you in. Please try again." shows; the text "Check your email address and password." does not show; no session cookie is set
Traces: SC-17 (AUTH-002 Upstream failure row)
Check: interact_page

## Guarded management area (AUTH-003)

**Scenario**: Signed out, a management address goes to the sign-in page (SC-18)
**Given**: no session cookie
**When**: `/admin/bookings` is opened in the browser
**Then**: the browser address becomes `/admin/sign-in` and the owner's sign-in form is shown
Traces: SC-18 (AUTH-003 AC-1)
Check: interact_page

**Scenario**: A customer opening the management area sees the guest-side refusal and no management data (SC-19)
**Given**: a customer `guest@example.com` is signed in
**When**: `/admin` is opened
**Then**: the page shows "You do not have access to this area", "Signed in as guest@example.com", the buttons "Your account" and "Owner sign-in", and the line "This side of Sen Trắng Spa is for the owner and the admins. Your bookings, and the way to cancel one, are in your account."; the management Overview heading is not shown; the "Your account" button targets `/account` and "Owner sign-in" targets `/admin/sign-in`
Traces: SC-19 (AUTH-003 AC-2)
Check: render_url

**Scenario**: The owner opens each of the eleven management pages and each draws (SC-20)
**Given**: the owner is signed in
**When**: each of the eleven management pages is opened in turn — Overview, Bookings, Treatments, a treatment's page, Kinds of care, Therapists, Plans, Reviews, Gallery, Questions, Booking rules — at the route App.tsx gives it
**Then**: each page's heading is visible text of that page and the browser stays on that page's address; no page redirects to `/admin/sign-in`
Traces: SC-20 (AUTH-003 AC-3)
Check: render_url

**Scenario**: A write without a session is refused with 401 and changes nothing (SC-21)
**Given**: a treatment exists with a known id and name; no cookie is sent
**When**: `fetch_url` `PUT /v1/treatments/<id>` with `{"name":"Changed without session"}` is sent, then `fetch_url` `GET /v1/treatments/<id>`
**Then**: the PUT answers 401 `UNAUTHENTICATED`; the GET shows the treatment's name unchanged
Traces: SC-21 (AUTH-003 AC-4)
Check: fetch_url

**Scenario**: A customer's POST, PUT and DELETE on the collection are refused with 403 and change nothing (SC-22)
**Given**: a customer session cookie; a treatment exists with a known id
**When**: `fetch_url` `POST /v1/treatments` with a valid body, `PUT /v1/treatments/<id>` with `{"name":"Changed by customer"}`, and `DELETE /v1/treatments/<id>` are sent with that cookie; then `fetch_url` `GET /v1/treatments/<id>`
**Then**: each write answers 403 `PERMISSION_DENIED`; the treatment is unchanged and still exists; no new treatment was created
Traces: SC-22 (AUTH-003 AC-5)
Check: fetch_url

**Scenario**: The same write with the owner's session passes the guard (SC-23)
**Given**: the owner's session cookie; a treatment exists with a known id
**When**: `fetch_url` `PUT /v1/treatments/<id>` with `{"name":"Changed by owner"}` is sent with the owner's cookie, then `fetch_url` `GET /v1/treatments/<id>`
**Then**: the PUT answers 200; the GET shows the name "Changed by owner"
Traces: SC-23 (AUTH-003 AC-6)
Check: fetch_url

**Scenario**: "Sign out" in the management area ends the session and returns to the sign-in page (SC-24)
**Given**: the owner is signed in and the Overview is shown
**When**: the management area's "Sign out" button is pressed; then `/admin` is opened
**Then**: the browser address is `/admin/sign-in` after the press; after opening `/admin` the browser address is `/admin/sign-in`; `fetch_url` `GET /v1/auth/me` with the previous cookie answers 401
Traces: SC-24 (AUTH-003 AC-7, AUTH-004 AC-3)
Check: interact_page

**Scenario**: The footer's "Staff sign-in" opens /admin, then the sign-in page when signed out (SC-25)
**Given**: no session cookie; the home page is open
**When**: "Staff sign-in" in the footer is pressed
**Then**: the browser address becomes `/admin/sign-in`, after `/admin` redirects; the owner's sign-in form is shown
Traces: SC-25 (AUTH-003 AC-8)
Check: interact_page

**Scenario**: An expired session gets 401 on the next write and a redirect on reload (SC-26)
**Given**: the owner signed in on `/admin/treatments`; the session row's expiry is set to a moment in the past (the session has expired)
**When**: a write is sent from the open page (a "Save" on the treatment's form), then the page is reloaded
**Then**: the write is answered 401 `UNAUTHENTICATED`, and the page shows its write-failed notice; after the reload the browser address is `/admin/sign-in`
Traces: SC-26 (AUTH-003 Expired session row)
Check: interact_page

## Session (AUTH-004)

**Scenario**: A successful sign-in sets an HttpOnly, SameSite=Lax session cookie that lasts 14 days (SC-27)
**Given**: the owner account exists
**When**: `fetch_url` `POST /v1/auth/sign-in` with the owner's email, password and `door: "admin"` is sent
**Then**: the response answers 200; the `Set-Cookie` header names the session cookie, carries `HttpOnly`, carries `SameSite=Lax`, and its `Max-Age` is 1209600 (14 days) or its `Expires` is 14 days after the response; `Secure` is present when the request came over HTTPS
Traces: SC-27 (AUTH-004 AC-1)
Check: fetch_url

**Scenario**: Reloading the page and opening another tab keep the owner signed in (SC-28)
**Given**: the owner is signed in on `/admin`
**When**: the page is reloaded; then `/admin` is opened in a second tab
**Then**: both show the Overview and the header reads "Your account"; the address stays `/admin`
Traces: SC-28 (AUTH-004 AC-2, behaviour 3)
Check: interact_page

**Scenario**: The cookie captured before sign-out is answered as a guest afterwards (SC-29)
**Given**: the owner is signed in; the session cookie value is recorded; the owner presses the management "Sign out"
**When**: `fetch_url` `GET /v1/auth/me` is sent with the recorded cookie value
**Then**: the answer is 401 `UNAUTHENTICATED`; the sessions table holds no row for that token's hash
Traces: SC-29 (AUTH-004 AC-4)
Check: fetch_url

**Scenario**: `/v1/auth/me` is 401 without a session, with an unknown cookie and with an expired one (SC-30)
**Given**: three requests are prepared: no cookie; a cookie value that was never issued; a cookie of a session whose expiry is in the past
**When**: `fetch_url` `GET /v1/auth/me` is sent with each of the three
**Then**: each answers 401 `UNAUTHENTICATED`; the page `/admin/sign-in` loaded in the browser with no cookie treats the visitor as a guest and shows the sign-in form
Traces: SC-30 (AUTH-004 AC-5, Expired session row)
Check: fetch_url

**Scenario**: `/v1/auth/me` returns email, name and role and nothing secret (SC-31)
**Given**: the owner is signed in with a configured name `Chủ spa`
**When**: `fetch_url` `GET /v1/auth/me` is sent with the owner's cookie
**Then**: the answer is 200 with a body holding exactly the keys `email` (the owner's lower-cased address), `name` ("Chủ spa") and `role` ("admin"); the body holds no `password`, no `password_hash` and no session token
Traces: SC-31 (AUTH-004 AC-6)
Check: fetch_url

**Scenario**: Browser storage holds no session or credential after sign-in (SC-32)
**Given**: the owner has signed in on `/admin/sign-in` and is on `/admin`
**When**: the page's `localStorage` and `sessionStorage` are read after sign-in
**Then**: neither holds a key or value containing the session token, the owner's password or the owner's email; the session token's stored form in the `sessions` table is a hash, not the token that the cookie holds
Traces: SC-32 (AUTH-004 AC-7)
Check: interact_page

**Scenario**: The header account icon reads "Sign in" for a guest and "Your account" for the owner (SC-33)
**Given**: no session, then the owner signed in
**When**: the home page is loaded in each state
**Then**: with no session the header icon reads "Sign in"; with the owner's session it reads "Your account"; after "Sign out" it reads "Sign in" again
Traces: SC-33 (AUTH-004 behaviour 2, behaviour 4)
Check: render_url

## Contract rules for the sign-in endpoint

**Scenario**: A request field the contract does not define is refused with 400 (not ignored)
**Given**: the owner account exists
**When**: `fetch_url` `POST /v1/auth/sign-in` with `{"email":"<owner email>","password":"<owner password>","door":"admin","remember":true}` is sent
**Then**: the answer is 400 `MALFORMED_REQUEST`; no session cookie is set
Traces: contract (POST /v1/auth/sign-in — unknown field rule)
Check: fetch_url

**Scenario**: A sign-in body that is not valid JSON is refused with 400
**Given**: the owner account exists
**When**: `fetch_url` `POST /v1/auth/sign-in` with the body `{"email":` is sent
**Then**: the answer is 400 `MALFORMED_REQUEST`; no session cookie is set
Traces: contract (POST /v1/auth/sign-in — malformed request)
Check: fetch_url

**Scenario**: The sign-out endpoint ends the session and answers as the contract's success shape
**Given**: the owner is signed in with a valid cookie
**When**: `fetch_url` `POST /v1/auth/sign-out` is sent with that cookie, then `fetch_url` `GET /v1/auth/me` with the same cookie
**Then**: the sign-out answers 200 and sets the session cookie with an empty value and an expiry in the past; the following `GET /v1/auth/me` answers 401 `UNAUTHENTICATED`
Traces: contract (POST /v1/auth/sign-out)
Check: fetch_url

## Not checked here

- The customer account's sign-up and sign-in pages, `POST /v1/auth/register`, and the 20-per-hour registration counter — the customer sign-up story (AUTH-005, AUTH-006, AUTH-008, AUTH-009 registration rows).
- AUTH-007 (a customer sees only their own records) — the booking story (BOOK-004, BOOK-006) and the data story (DATA-007).
- Guard coverage on every management collection's writes — the data story (DATA-004). The cases above prove the guard on `/v1/treatments`; the other collections are that story's cases.
- The management pages' content and what they write — the data module.
- Whether the rate-limit counter is per client address behind a proxy: the cases use one address; no case forces a second.

## Coverage check

| Criterion | Case(s) |
|---|---|
| SC-1 | owner account created at first start |
| SC-2 | second start |
| SC-3 | changed password at second start |
| SC-4 | no configuration, no admin |
| SC-5 | hash, no password in responses |
| SC-6 | `ADMIN_NAME` and email fallback |
| SC-7 | right credentials lands on /admin |
| SC-8 | Enter in password field |
| SC-9 | wrong password, generic line, cookie absent, field cleared |
| SC-10 | unknown email same line and status |
| SC-11 | customer refused on owner door |
| SC-12 | page content |
| SC-13 | empty email inline line |
| SC-14 | already signed in, Continue |
| SC-15 | capitals in email |
| SC-16 | 21st attempt 429 |
| SC-17 | server unreachable line |
| SC-18 | signed-out redirect |
| SC-19 | customer notice |
| SC-20 | eleven management pages draw |
| SC-21 | 401 on write without session |
| SC-22 | 403 on customer writes |
| SC-23 | owner write allowed |
| SC-24 | management sign out |
| SC-25 | footer "Staff sign-in" |
| SC-26 | expired session |
| SC-27 | cookie flags and 14 days |
| SC-28 | reload and another tab |
| SC-29 | old cookie after sign-out |
| SC-30 | `/v1/auth/me` 401 cases |
| SC-31 | `/v1/auth/me` body shape |
| SC-32 | browser storage empty |
| SC-33 | header icon states |

Count: 33 of 33 story criteria have at least one case. Contract cases: 3 (unknown field 400, malformed JSON 400, sign-out).

Sources of unverified risk: none declared at write time. The cases that need a route owned by another story (SC-20 pages, SC-21 to SC-23 writes, SC-26 expired write) can answer UNVERIFIED if that route is not yet merged; the case itself is not weakened.
