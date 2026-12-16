# Test cases — Customer sign-up and sign-in: accounts

Module: `auth` · Story: Customer sign-up and sign-in: accounts · Requirements: AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009 (AUTH-004 session behaviour reused from the owner sign-in story)

Risk level: **high**. The feature creates accounts, starts sessions and guards private data (bookings, the only private list), so every failure path named in the requirements has its own case and every criterion SC-1…SC-40 is covered.

## Conventions used below

- Base URL is the running story. API paths are written as the backend mounts them (`/v1/…`); the browser reaches them as `/api/v1/…`.
- Every test creates its own customer with a unique email (`case-<name>-<n>@example.com`) so cases do not share state. Where a case says "a customer account exists", the Given creates it through `POST /v1/auth/register` first.
- The rate-limit counters are per client address (last `X-Forwarded-For` entry). Cases that use many attempts send their own `X-Forwarded-For` value (for example `10.1.0.<n>`) so they do not spend the counter of another case. The counters reset when the backend restarts.
- The owner account is the one configured through `ADMIN_EMAIL` / `ADMIN_PASSWORD`; the customer seed through `CUSTOMER_EMAIL` / `CUSTOMER_PASSWORD` may also be used.
- Copy written in the requirements is checked word for word. Where the requirements do not fix the wording of a line (duplicate email, short password), the case checks the meaning the requirement names and the ambiguity is listed at the end.
- The `Check:` line names one of: `fetch_url` (status, body, headers), `render_url` (visible text after scripts), `measure_styles` (computed values), `interact_page` (the page operated: typing, clicking, Enter, Tab, reload; then the element read back), `manual`.

## Cases

### Account creation (AUTH-005)

**Scenario**: Guest registers with valid details and is signed in on /account
**Given**: A guest with no session. The email `case-register-1@example.com` has no account.
**When**: In `/register`, the guest types "Linh Trần" in "Your name", `case-register-1@example.com` in "Email", `0905 123 456` in "Phone (optional)", `correct horse` in "Password" (12 characters) and presses "Create account".
**Then**: The browser lands on `/account`. The header shows "Your account" (signed in). `GET /v1/auth/me` with the new cookie answers `200` with `role` `customer`, `email` `case-register-1@example.com`, `name` `Linh Trần`.
Traces: SC-1 (AUTH-005 AC-1)
Check: interact_page

**Scenario**: Registration answers 201 with a customer role and a session cookie
**Given**: A guest with no session. The email `case-register-api-1@example.com` has no account.
**When**: `POST /v1/auth/register` is sent with `Content-Type: application/json` and the body `{"name":"Linh Trần","email":"case-register-api-1@example.com","phone":"0905 123 456","password":"correct horse"}`.
**Then**: The answer is `201`. The body is `{"email":"case-register-api-1@example.com","name":"Linh Trần","phone":"0905 123 456","role":"customer"}`. The `Set-Cookie` header sets `st_session` and the response carries `Location: /v1/auth/me`.
Traces: SC-1 (AUTH-005 AC-1), contract (POST /v1/auth/register 3.1)
Check: fetch_url

**Scenario**: A successful registration lands on the page named in ?next=
**Given**: A guest opens `/register?next=%2Fbook%3Ftreatment%3Dsignature-lotus-facial`. The email `case-next-1@example.com` has no account.
**When**: The guest fills name "Linh Trần", the email, password `correct horse` and presses "Create account".
**Then**: The browser URL path and query are `/book?treatment=signature-lotus-facial`. The page is not `/account`.
Traces: SC-2 (AUTH-005 AC-2)
Check: interact_page

**Scenario**: next pointing off-site or at /admin falls back to /account after registration
**Given**: Three guests, each with a new unique email, each opening `/register?next=` with the values `https://evil.example`, `//evil.example` and `/admin` in turn.
**When**: Each guest completes the form with valid details and presses "Create account".
**Then**: Each browser lands on `/account` on this site. No browser leaves the site and none opens `/admin`.
Traces: SC-3 (AUTH-005 AC-3)
Check: interact_page

**Scenario**: Registering an address already in use, with other capitals, is refused on the form
**Given**: An account exists for `linh@example.com` (created by `POST /v1/auth/register` with that email). The visitor has no session.
**When**: In `/register`, the visitor types the name "Linh Trần", the email `LINH@example.com`, the password `correct horse` and presses "Create account".
**Then**: An error line naming the address as already in use shows above the "Create account" button. The visitor stays on `/register`, the form still holds the typed name and email, and the header still reads "Sign in" (no session).
Traces: SC-4 (AUTH-005 AC-4)
Check: interact_page

**Scenario**: Duplicate registration answers 409 EMAIL_TAKEN and sets no cookie
**Given**: An account exists for `linh@example.com`.
**When**: `POST /v1/auth/register` is sent with the body `{"name":"Linh","email":"LINH@example.com","password":"correct horse"}`.
**Then**: The answer is `409`, body `error.code` `CONFLICT`, `error.details[0].code` `EMAIL_TAKEN`, and the response has no `Set-Cookie` header for `st_session`.
Traces: SC-4 (AUTH-005 AC-4), contract (POST /v1/auth/register errors)
Check: fetch_url

**Scenario**: A malformed email is refused with an error on the form and nothing is created
**Given**: A guest with no session.
**When**: In `/register`, the guest types "Linh Trần" and `not-an-email` in "Email", the password `correct horse`, and presses "Create account".
**Then**: An error shows on the form above the button naming the email. The page stays on `/register`. The header still reads "Sign in". A later `POST /v1/auth/sign-in` with `door` `CUSTOMER` for `not-an-email` answers `401` `INVALID_CREDENTIALS`, so no account was created with that address.
Traces: SC-5 (AUTH-005 AC-5)
Check: interact_page

**Scenario**: Malformed email on the register API answers 422 INVALID_FORMAT and creates nothing
**Given**: A guest with no session.
**When**: `POST /v1/auth/register` is sent with the body `{"name":"Linh","email":"not-an-email","password":"correct horse"}`.
**Then**: The answer is `422`, `error.code` `VALIDATION_FAILED`, and `error.details` contains `{"field":"email","code":"INVALID_FORMAT"}`. No `Set-Cookie` header for `st_session` is returned.
Traces: SC-5 (AUTH-005 AC-5), contract (POST /v1/auth/register errors)
Check: fetch_url

**Scenario**: A 7-character password is refused with an error that says 8 characters are needed
**Given**: A guest with no session. The email `case-short-1@example.com` has no account.
**When**: In `/register`, the guest types name "Linh Trần", the email, the password `abcdefg` (7 characters) and presses "Create account".
**Then**: An error line on the form above the button says that at least 8 characters are needed (the text contains "8 characters"). The page stays on `/register`, the password field still holds `abcdefg`, and the header reads "Sign in".
Traces: SC-6 (AUTH-005 AC-6)
Check: interact_page

**Scenario**: A 7-character password on the register API answers 422 TOO_SHORT and creates nothing
**Given**: A guest with no session. The email `case-short-api-1@example.com` has no account.
**When**: `POST /v1/auth/register` is sent with the body `{"name":"Linh","email":"case-short-api-1@example.com","password":"abcdefg"}`.
**Then**: The answer is `422`, `error.details` contains `{"field":"password","code":"TOO_SHORT"}`, and `POST /v1/auth/sign-in` with that email and `abcdefg` answers `401` `INVALID_CREDENTIALS`, so no account was created.
Traces: SC-6 (AUTH-005 AC-6), contract (POST /v1/auth/register errors)
Check: fetch_url

**Scenario**: Leaving phone empty creates the account without a phone
**Given**: A guest with no session. The email `case-phone-1@example.com` has no account.
**When**: `POST /v1/auth/register` is sent with the body `{"name":"Linh Trần","email":"case-phone-1@example.com","password":"correct horse"}` (no `phone` key).
**Then**: The answer is `201` and the body has `"phone":""` and `"role":"customer"`. A form-level check: in `/register` with phone left empty the account is created and the browser lands on `/account`.
Traces: SC-7 (AUTH-005 AC-7)
Check: fetch_url

**Scenario**: A request carrying role admin creates a customer
**Given**: A guest with no session. The email `case-role-1@example.com` has no account.
**When**: `POST /v1/auth/register` is sent with the body `{"name":"Linh Trần","email":"case-role-1@example.com","password":"correct horse","role":"admin"}`.
**Then**: The answer is `201` and the body has `"role":"customer"`. `GET /v1/auth/me` with the new cookie answers `200` with `"role":"customer"`. The `role` value sent was ignored, not used.
Traces: SC-8 (AUTH-005 AC-8), contract (POST /v1/auth/register, declared-and-ignored `role`)
Check: fetch_url

**Scenario**: A signed-in visitor opening /register sees the signed-in state instead of the form
**Given**: The customer `case-signedin-1@example.com` is signed in (account created and session started in this browser).
**When**: The visitor opens `/register`.
**Then**: The text "You are signed in as case-signedin-1@example.com" shows with the buttons "Continue" and "Sign out". The fields "Your name", "Email", "Phone (optional)", "Password" and the button "Create account" are not shown.
Traces: SC-9 (AUTH-005 AC-9)
Check: interact_page

**Scenario**: /register shows the photograph frame, heading, lead, four fields, submit, switch link and three perks
**Given**: A guest with no session.
**When**: The visitor opens `/register`.
**Then**: The page shows the frame text "Your bookings, kept.", "See every booking", "Cancel online"; the heading "Create your account"; the lead "One account for every booking: see them, cancel them, book again."; the labels "Your name", "Email", "Phone (optional)", "Password"; the button "Create account"; the text "Already have one?" with the link "Sign in"; and the perks "See every booking you have made", "Cancel online, up to the spa's cut-off", "Book faster next time".
Traces: SC-10 (AUTH-005 AC-10)
Check: render_url

**Scenario**: The stored account holds a password hash, never the password
**Given**: The account `case-hash-1@example.com` was registered with the password `correct horse`.
**When**: The stored `users` record for that email is read.
**Then**: The `password` column is not `correct horse`. It holds a hash produced by `internal/password.Hash`. Neither the register answer nor `GET /v1/auth/me` contains the password or the hash.
Traces: SC-11 (AUTH-005 AC-11, AUTH-001 AC-4)
Check: manual
Why manual: no listed instrument reads the `users` table. The API half (no password or hash in the register answer or in `/v1/auth/me`) is checked by fetch_url in the case "Register answer and /me carry no password or hash" below; the stored value itself needs a database read this pipeline does not offer.

**Scenario**: Register answer and /me carry no password or hash
**Given**: The customer `case-nohash-1@example.com` registered with `correct horse`, and the cookie from that answer is kept.
**When**: `GET /v1/auth/me` is sent with that cookie.
**Then**: The answer is `200` and neither body contains `correct horse`, the word `password`, or a `$2`/`$argon2` hash prefix; the body has exactly the keys `email`, `name`, `phone`, `role`.
Traces: SC-11 (AUTH-005 AC-11), contract (GET /v1/auth/me 3.4)
Check: fetch_url

**Scenario**: The name field stops at 100 characters in the browser
**Given**: A guest on `/register`.
**When**: The guest types a 101-character name into "Your name" and reads the field back.
**Then**: The field value has exactly 100 characters; the 101st character is not kept.
Traces: SC-12 (AUTH-005 AC-12)
Check: interact_page

**Scenario**: A 101-character name on the register API answers 422 TOO_LONG
**Given**: A guest with no session. The email `case-name101-1@example.com` has no account.
**When**: `POST /v1/auth/register` is sent with `name` set to 101 characters ("a" repeated 101 times), the email, and the password `correct horse`.
**Then**: The answer is `422`, `error.details` contains `{"field":"name","code":"TOO_LONG"}`, and no account exists for that email (sign-in with it answers `401` `INVALID_CREDENTIALS`).
Traces: SC-12 (AUTH-005 AC-12), contract (POST /v1/auth/register errors)
Check: fetch_url

**Scenario**: The "Sign in" link on /register keeps ?next=
**Given**: A guest opens `/register?next=%2Fbook`.
**When**: The guest presses the link "Sign in" under "Already have one?".
**Then**: The browser path is `/sign-in` and its `next` query value decodes to `/book`.
Traces: SC-13 (AUTH-005 Behaviour 5)
Check: interact_page

**Scenario**: Empty name on submit shows the error above the button and focuses the name field
**Given**: A guest on `/register` with every field empty.
**When**: The guest presses "Create account".
**Then**: An error line shows above the "Create account" button. The field "Your name" has focus (its `document.activeElement` is the name input). The typed-in values are none, and the page stays on `/register`. No account exists for an empty email.
Traces: SC-14 (AUTH-005 failure: invalid input)
Check: interact_page

**Scenario**: Empty name on the register API answers 422 REQUIRED
**Given**: A guest with no session.
**When**: `POST /v1/auth/register` is sent with the body `{"name":"","email":"case-blank-1@example.com","password":"correct horse"}`.
**Then**: The answer is `422`, `error.details` contains `{"field":"name","code":"REQUIRED"}`, and nothing is created for that email.
Traces: SC-14 (AUTH-005 failure), contract (POST /v1/auth/register errors)
Check: fetch_url

**Scenario**: A name of exactly 100 characters and a password of exactly 8 characters are accepted
**Given**: A guest with no session. The email `case-boundary-1@example.com` has no account.
**When**: `POST /v1/auth/register` is sent with `name` of exactly 100 characters, the email, and the password `abcdefgh` (exactly 8 characters).
**Then**: The answer is `201` with `"role":"customer"`.
Traces: SC-14 (AUTH-005 boundary)
Check: fetch_url

**Scenario**: Server unreachable on register keeps the typed values and shows the cannot-create line
**Given**: The API is stopped, so the gateway answers `502` to the register request. The guest is on `/register`.
**When**: The guest types "Linh Trần", `case-offline-1@example.com`, `correct horse` and presses "Create account".
**Then**: The line "We could not create your account. Please try again." shows on the form. The name field still holds "Linh Trần", the email field still holds `case-offline-1@example.com`, and the browser stays on `/register`.
Traces: SC-15 (AUTH-005 failure: upstream failure)
Check: interact_page

**Scenario**: Register with the API stopped answers through the gateway and not with a session
**Given**: The API is stopped.
**When**: `POST /v1/auth/register` is sent with a valid body.
**Then**: The answer is a gateway error (`502`), no `Set-Cookie` header for `st_session` is returned, and after the API is started again `POST /v1/auth/sign-in` for that email answers `401` `INVALID_CREDENTIALS`.
Traces: SC-15 (AUTH-005 failure: upstream failure)
Check: fetch_url

**Scenario**: Unknown field on register is refused with 400 MALFORMED_REQUEST
**Given**: A guest with no session.
**When**: `POST /v1/auth/register` is sent with the body `{"name":"Linh","email":"case-unknown-1@example.com","password":"correct horse","nickname":"L"}`.
**Then**: The answer is `400`, `error.code` `MALFORMED_REQUEST`, and `error.details` contains `{"field":"nickname","code":"UNKNOWN_FIELD"}`. Nothing is created.
Traces: contract (POST /v1/auth/register, §2.5 undefined field)
Check: fetch_url

**Scenario**: Register without a JSON content type answers 400 MALFORMED_REQUEST
**Given**: A guest with no session.
**When**: `POST /v1/auth/register` is sent with `Content-Type: text/plain` and a valid JSON body.
**Then**: The answer is `400` with `error.code` `MALFORMED_REQUEST`, and no account is created.
Traces: contract (§2.1 content type; POST /v1/auth/register errors)
Check: fetch_url

**Scenario**: Fourth registration from one address is not refused, the 21st is refused with 429 and creates nothing
**Given**: A client address `10.1.0.21` (sent as `X-Forwarded-For`) that has made no registration in the last hour.
**When**: `POST /v1/auth/register` is sent 21 times from that address, each with a different unique email and a valid body. The 21st request uses the email `case-reg21-1@example.com`.
**Then**: The first 20 answers are `201`. The 21st answer is `429` with `error.code` `RATE_LIMITED` and a `Retry-After` header in seconds. Sign-in with `case-reg21-1@example.com` from a different address (`X-Forwarded-For: 10.1.0.99`) answers `401` `INVALID_CREDENTIALS`, so no account was created by the 21st attempt.
Traces: SC-38 (AUTH-009 AC-3), contract (§2.8 registration counter)
Check: fetch_url

**Scenario**: A 429 on registration shows the too-many-attempts line on the form
**Given**: The client address of the browser has made 20 registrations in the last hour (sent with `X-Forwarded-For` set to the browser's address, as in the case above). The guest is on `/register`.
**When**: The guest types valid details and presses "Create account".
**Then**: The line "Too many attempts. Please try again later." shows on the form. No session is started and the header reads "Sign in".
Traces: SC-39 (AUTH-009 AC-4)
Check: interact_page

### Customer sign-in (AUTH-006)

**Scenario**: Customer signs in with right email and password and lands on /account
**Given**: The customer `case-signin-1@example.com` with password `correct horse` exists (created by `POST /v1/auth/register`). The visitor has no session.
**When**: The visitor opens `/sign-in`, types `case-signin-1@example.com` in "Email" and `correct horse` in "Password", and presses "Sign in".
**Then**: The browser lands on `/account`. The header shows "Your account".
Traces: SC-16 (AUTH-006 AC-1)
Check: interact_page

**Scenario**: Customer sign-in with the right credentials answers 200 with the customer role and a cookie
**Given**: The customer `case-signin-api-1@example.com` with password `correct horse` exists.
**When**: `POST /v1/auth/sign-in` is sent with the body `{"email":"case-signin-api-1@example.com","password":"correct horse","door":"CUSTOMER"}`.
**Then**: The answer is `200`, the body is `{"email":"case-signin-api-1@example.com","name":"…","phone":"…","role":"customer"}` with no password or hash, and `Set-Cookie` sets `st_session`.
Traces: SC-16 (AUTH-006 AC-1), contract (POST /v1/auth/sign-in 3.2)
Check: fetch_url

**Scenario**: Sign-in with next set to /book keeps the same half-made booking path
**Given**: The customer `case-next-signin-1@example.com` exists. The visitor opens `/sign-in?next=%2Fbook%3Ftreatment%3Dx%26time%3D14%3A00`.
**When**: The visitor types the customer's email and password and presses "Sign in".
**Then**: The browser lands on `/book?treatment=x&time=14:00`.
Traces: SC-17 (AUTH-006 AC-2)
Check: interact_page

**Scenario**: Wrong password shows the generic line and signs nobody in
**Given**: The customer `case-wrongpw-1@example.com` with password `correct horse` exists. The visitor has no session.
**When**: The visitor types the email and the password `wrong horse` on `/sign-in` and presses "Sign in".
**Then**: The line "Check your email address and password." shows on the form. The browser stays on `/sign-in`. The header reads "Sign in" (no session). The password field is not required to be cleared by this flow; the URL does not change.
Traces: SC-18 (AUTH-006 AC-3)
Check: interact_page

**Scenario**: Wrong password answers 401 INVALID_CREDENTIALS with no cookie
**Given**: The customer `case-wrongpw-api-1@example.com` with password `correct horse` exists.
**When**: `POST /v1/auth/sign-in` is sent with `{"email":"case-wrongpw-api-1@example.com","password":"wrong horse","door":"CUSTOMER"}`.
**Then**: The answer is `401`, `error.code` `UNAUTHENTICATED`, `error.details[0].code` `INVALID_CREDENTIALS`, and no `Set-Cookie` header for `st_session` is returned.
Traces: SC-18 (AUTH-006 AC-3), contract (POST /v1/auth/sign-in errors)
Check: fetch_url

**Scenario**: An unknown email gets the same line and the same status as a wrong password
**Given**: The customer `case-known-1@example.com` exists. The address `case-unknown-9@example.com` has no account.
**When**: On `/sign-in` the visitor submits `case-unknown-9@example.com` with `correct horse`, and then `case-known-1@example.com` with `wrong horse`. Also, via API, `POST /v1/auth/sign-in` is sent for each of the two.
**Then**: Each form shows exactly "Check your email address and password." and nobody is signed in. Both API answers are `401` with `error.code` `UNAUTHENTICATED`, `error.details[0].code` `INVALID_CREDENTIALS` and the same `error.message`.
Traces: SC-19 (AUTH-006 AC-4)
Check: fetch_url

**Scenario**: next set to /admin or //evil.example lands on /account after sign-in
**Given**: The customer `case-nextbad-1@example.com` exists. The visitor opens `/sign-in?next=/admin`. A second visitor opens `/sign-in?next=//evil.example`.
**When**: Each visitor signs in with the right credentials.
**Then**: The first browser lands on `/account`, not `/admin`. The second lands on `/account` on this site, not on `evil.example`.
Traces: SC-20 (AUTH-006 AC-5)
Check: interact_page

**Scenario**: Email with different capitals from the stored one signs in
**Given**: The customer `case-caps-1@example.com` with password `correct horse` exists.
**When**: On `/sign-in` the visitor types `Case-Caps-1@Example.com` in "Email", `correct horse` in "Password", and presses "Sign in".
**Then**: The browser lands on `/account` and the header shows "Your account".
Traces: SC-21 (AUTH-006 AC-6)
Check: interact_page

**Scenario**: /sign-in shows the heading, lead, two fields, submit, create link, perks and the photograph frame
**Given**: A guest with no session.
**When**: The visitor opens `/sign-in`.
**Then**: The page shows the heading "Sign in"; the lead "See your bookings, cancel one, or book again without typing your details."; the labels "Email" and "Password"; the button "Sign in"; the text "No account yet?" with the link "Create one"; the perks "See every booking you have made", "Cancel online, up to the spa's cut-off", "Book faster next time"; and the frame text "Your bookings, kept.", "See every booking", "Cancel online".
Traces: SC-22 (AUTH-006 AC-7)
Check: render_url

**Scenario**: Signed-in visitor opening /sign-in sees the signed-in state and Sign out ends the session
**Given**: The customer `case-signedin-signin-1@example.com` is signed in.
**When**: The visitor opens `/sign-in`, reads the card, then presses "Sign out" on the card.
**Then**: Before the press the text "You are signed in as case-signedin-signin-1@example.com" with "Continue" and "Sign out" shows. After the press the header reads "Sign in" and the card returns to the sign-in form.
Traces: SC-23 (AUTH-006 AC-8, AUTH-008 Behaviour 1)
Check: interact_page

**Scenario**: Sign-out from the signed-in card ends the session on the server
**Given**: The customer `case-signout-server-1@example.com` is signed in and its cookie value `C` is recorded before sign-out.
**When**: The visitor presses "Sign out" on `/sign-in`, then `GET /v1/auth/me` is sent with cookie `C`.
**Then**: `GET /v1/auth/me` answers `401` `UNAUTHENTICATED`. `POST /v1/auth/sign-out` with cookie `C` (sent before the press) answered `204` with `Set-Cookie: st_session=; Max-Age=0`.
Traces: SC-23 (AUTH-006 AC-8, AUTH-008 Behaviour 1), contract (POST /v1/auth/sign-out 3.3)
Check: fetch_url

**Scenario**: "Create one" on /sign-in?next=/book opens /register?next=%2Fbook
**Given**: A guest opens `/sign-in?next=/book`.
**When**: The guest presses the link "Create one".
**Then**: The browser path is `/register` and its `next` query value is `/book` (encoded as `%2Fbook`).
Traces: SC-24 (AUTH-006 AC-9)
Check: interact_page

**Scenario**: Signed-in customer stays signed in after reloading the page
**Given**: The customer `case-reload-1@example.com` has signed in and the browser is on `/account`.
**When**: The visitor reloads the page.
**Then**: The page still shows "Your account" in the header and does not show the sign-in form.
Traces: SC-25 (AUTH-006 AC-10, AUTH-004 AC-2)
Check: interact_page

**Scenario**: Empty email on sign-in is stopped by the browser and nothing is sent
**Given**: A guest on `/sign-in` with the "Email" field empty and the "Password" field holding `correct horse`.
**When**: The guest presses "Sign in".
**Then**: The browser's own field message shows on the "Email" field (the field's `validationMessage` is not empty and the field is the invalid one). The URL stays `/sign-in`. The generic line "Check your email address and password." does not show.
Traces: SC-26 (AUTH-006 AC-11)
Check: interact_page

**Scenario**: Email typed without an @ is stopped by the browser and the generic line does not show
**Given**: A guest on `/sign-in` with the "Email" field holding `abc` and "Password" holding `correct horse`.
**When**: The guest presses "Sign in".
**Then**: The browser's field message shows on "Email" because the value lacks an `@` (the field is reported invalid), the URL stays `/sign-in`, and "Check your email address and password." does not show.
Traces: SC-26 (AUTH-006 AC-11)
Check: interact_page

**Scenario**: An email of only spaces signs nobody in and shows the generic line
**Given**: A guest on `/sign-in` with the "Email" field holding three spaces and "Password" holding `correct horse`.
**When**: The guest presses "Sign in".
**Then**: The line "Check your email address and password." shows on the form. The header reads "Sign in" (nobody signed in). The browser stays on `/sign-in`.
Traces: SC-27 (AUTH-006 AC-12)
Check: interact_page

**Scenario**: Owner credentials on the customer door sign in and land on /account, not /admin
**Given**: The owner account from `ADMIN_EMAIL` and `ADMIN_PASSWORD` exists. The visitor is a guest.
**When**: The visitor types the owner's email and password on `/sign-in` (no `next`) and presses "Sign in".
**Then**: The browser lands on `/account`, not `/admin`. Through `POST /v1/auth/sign-in` with `door` `CUSTOMER` the same credentials answer `200` with `"role":"admin"`.
Traces: SC-28 (AUTH-006 behaviour 4)
Check: interact_page

**Scenario**: Customer sign-in with the API stopped shows the cannot-sign-in line
**Given**: The API is stopped, so the gateway answers `502`. The guest is on `/sign-in`.
**When**: The guest types the email `case-offline-signin-1@example.com`, the password `correct horse` and presses "Sign in".
**Then**: The line "We could not sign you in. Please try again." shows on the form. The typed email is still in the "Email" field. The header reads "Sign in".
Traces: SC-29 (AUTH-006 failure: upstream failure)
Check: interact_page

**Scenario**: Sign-in with a door that is not CUSTOMER or OWNER answers 422 NOT_ONE_OF
**Given**: A customer account `case-door-1@example.com` exists.
**When**: `POST /v1/auth/sign-in` is sent with `{"email":"case-door-1@example.com","password":"correct horse","door":"ADMIN"}`.
**Then**: The answer is `422`, `error.code` `VALIDATION_FAILED`, `error.details` contains `{"field":"door","code":"NOT_ONE_OF"}`, and no cookie is set.
Traces: contract (POST /v1/auth/sign-in validation)
Check: fetch_url

**Scenario**: Sign-in with an undefined field answers 400 MALFORMED_REQUEST
**Given**: A customer account `case-unknown-signin-1@example.com` exists.
**When**: `POST /v1/auth/sign-in` is sent with `{"email":"case-unknown-signin-1@example.com","password":"correct horse","door":"CUSTOMER","remember":true}`.
**Then**: The answer is `400`, `error.code` `MALFORMED_REQUEST`, `error.details` contains `{"field":"remember","code":"UNKNOWN_FIELD"}`, and no cookie is set.
Traces: contract (POST /v1/auth/sign-in, §2.5 undefined field)
Check: fetch_url

**Scenario**: Sign-in with no door answers 400 MALFORMED_REQUEST
**Given**: A customer account `case-nodoor-1@example.com` exists.
**When**: `POST /v1/auth/sign-in` is sent with `{"email":"case-nodoor-1@example.com","password":"correct horse"}`.
**Then**: The answer is `400` with `error.code` `MALFORMED_REQUEST`, and no cookie is set.
Traces: contract (POST /v1/auth/sign-in 3.2, `door` required)
Check: fetch_url

### Sign-out and the session (AUTH-004, AUTH-008)

**Scenario**: Sign-out on /account ends the session and goes to /sign-in?next=/account
**Given**: The customer `case-acct-out-1@example.com` is signed in and is on `/account`. The account page is built by the "Your account" story; if it is not live this case is UNVERIFIED with that reason.
**When**: The visitor presses "Sign out" on `/account`.
**Then**: The browser lands on `/sign-in?next=/account`. The header reads "Sign in".
Traces: SC-34 (AUTH-008 AC-1)
Check: interact_page

**Scenario**: The cookie captured before sign-out is treated as a guest afterwards
**Given**: The customer `case-replay-1@example.com` signed in and its cookie value `C` was captured. The visitor then signed out (`POST /v1/auth/sign-out` with `C` answered `204`).
**When**: `GET /v1/auth/me` is sent with cookie `C`.
**Then**: The answer is `401` with `error.code` `UNAUTHENTICATED`. The page treats the visitor as a guest.
Traces: SC-35 (AUTH-008 AC-2, AUTH-004 AC-4)
Check: fetch_url

**Scenario**: A successful sign-in or registration sets an HttpOnly, SameSite cookie for 14 days
**Given**: The customer `case-cookie-1@example.com` with password `correct horse` exists.
**When**: `POST /v1/auth/sign-in` is sent with `{"email":"case-cookie-1@example.com","password":"correct horse","door":"CUSTOMER"}`.
**Then**: The answer is `200` and its `Set-Cookie` header names `st_session`, carries `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=1209600` (14 days). The `Secure` attribute is present only when the request carried `X-Forwarded-Proto: https`.
Traces: SC-40 (AUTH-004 AC-1, customer), contract (§2.2 cookie)
Check: fetch_url

**Scenario**: The session is kept in no browser storage after sign-in
**Given**: The customer `case-storage-1@example.com` signed in through `/sign-in` in the browser.
**When**: The browser's `localStorage` and `sessionStorage` are read after the sign-in has completed.
**Then**: Neither store holds any entry whose key or value names the session (no `st_session`, no token). The header reads "Your account".
Traces: SC-40 (AUTH-004 AC-7, customer)
Check: interact_page

**Scenario**: The /v1/auth/me answer for a customer holds email, name and role only
**Given**: The customer `case-me-1@example.com` is signed in with its cookie.
**When**: `GET /v1/auth/me` is sent with that cookie.
**Then**: The answer is `200` with exactly the keys `email`, `name`, `phone`, `role`, and `role` is `customer`.
Traces: SC-40 (AUTH-004 AC-6), contract (GET /v1/auth/me 3.4)
Check: fetch_url

### Customer data isolation (AUTH-007)

**Scenario**: A customer asking for bookings with another customer's email gets only their own, or none
**Given**: Customer A `case-iso-a@example.com` is signed in. Customer B `case-iso-b@example.com` exists and has at least one booking. The booking collection read is served by the "Your account" and "booking" stories; if the bookings list is not live this case is UNVERIFIED with that reason.
**When**: A sends `GET /v1/bookings?email=case-iso-b@example.com` with A's cookie.
**Then**: The answer contains no booking that belongs to B. Because the contract defines no `email` filter for `bookings`, the answer is `422` with `error.details` containing `{"field":"email","code":"UNKNOWN_FIELD"}`, or `200` with only A's own bookings. Either way B's booking reference does not appear in the body.
Traces: SC-30 (AUTH-007 AC-1), contract (§2.5 list query, §2.2 scope)
Check: fetch_url

**Scenario**: No user-list endpoint exists for a customer
**Given**: Customer A `case-nolist-1@example.com` is signed in.
**When**: A sends `GET /v1/users` and `GET /v1/users?email=case-nolist-2@example.com` with A's cookie.
**Then**: Both answers are `404` with `error.code` `NOT_FOUND`, because `users` is not one of the collections in the contract. No user email other than A's appears in either body.
Traces: SC-31 (AUTH-007 AC-2), contract (§3 collection names)
Check: fetch_url

**Scenario**: A guest gets 401 when a private list is requested
**Given**: No session cookie.
**When**: `GET /v1/bookings` is sent without a cookie.
**Then**: The answer is `401` with `error.code` `UNAUTHENTICATED`, and the body holds no booking.
Traces: SC-32 (AUTH-007 AC-3), contract (§3.5.4 bookings private)
Check: fetch_url

**Scenario**: A customer naming another customer's booking id gets 404
**Given**: Customer A `case-iso-404-a@example.com` is signed in. Customer B `case-iso-404-b@example.com` has a booking whose id is `B_ID`. The bookings read is served by another story; if it is not live this case is UNVERIFIED with that reason.
**When**: A sends `GET /v1/bookings/B_ID` with A's cookie.
**Then**: The answer is `404` with `error.code` `NOT_FOUND`, the same answer as for an id that does not exist, and no field of B's booking appears in the body.
Traces: SC-33 (AUTH-007 failure: another customer's id)
Check: fetch_url

### Sign-in and registration rate limit (AUTH-009)

**Scenario**: The 21st sign-in attempt from one address is refused with 429 and the first 20 are processed
**Given**: The client address `10.2.0.1` (sent as `X-Forwarded-For`) has made no sign-in attempt in the last hour. The customer `case-rl-1@example.com` with password `correct horse` exists.
**When**: `POST /v1/auth/sign-in` is sent 21 times from that address with the wrong password `wrong horse` for the first 20 attempts. The 21st is sent with the same wrong password.
**Then**: Attempts 1 to 20 each answer `401` `INVALID_CREDENTIALS`. Attempt 21 answers `429` with `error.code` `RATE_LIMITED` and a `Retry-After` header in seconds.
Traces: SC-36 (AUTH-009 AC-1), contract (§2.8 sign-in counter)
Check: fetch_url

**Scenario**: After the limit the right password is still refused until the window passes
**Given**: The address `10.2.0.1` has reached the sign-in limit (previous case). The customer `case-rl-1@example.com` has the password `correct horse`.
**When**: `POST /v1/auth/sign-in` is sent from that address with `correct horse` and `door` `CUSTOMER`, and then the same request is sent from the same address with `wrong horse`.
**Then**: Both answers are `429` `RATE_LIMITED`. Neither answer is `200` nor `401`, which shows the refused attempt was not checked against the password. No `Set-Cookie` header for `st_session` is returned.
Traces: SC-37 (AUTH-009 AC-2, AUTH-009 behaviour 2)
Check: fetch_url

**Scenario**: The sign-in limit is shared by the customer door and the owner's door
**Given**: The address `10.2.0.2` has made 20 sign-in attempts with `door` `CUSTOMER` (wrong password each time).
**When**: The 21st attempt is sent from that address with `door` `OWNER` and the owner's right credentials.
**Then**: The answer is `429` `RATE_LIMITED`, so the owner's door draws on the same counter.
Traces: SC-36 (AUTH-009 AC-1, shared counter), contract (§2.8)
Check: fetch_url

**Scenario**: A 429 on sign-in shows the too-many-attempts line on the form
**Given**: The browser's client address has made 20 sign-in attempts in the last hour (sent from that address, for example through `X-Forwarded-For` set to the browser's address). The customer `case-rl-ui-1@example.com` exists.
**When**: The visitor types `case-rl-ui-1@example.com` and `correct horse` on `/sign-in` and presses "Sign in".
**Then**: The line "Too many attempts. Please try again later." shows on the form. The header reads "Sign in" (no session).
Traces: SC-39 (AUTH-009 AC-4)
Check: interact_page

## Coverage check

Every SC-n of the story plan is traced by at least one case above. The mapping:

| SC | Case(s) |
|---|---|
| SC-1 | Guest registers with valid details and is signed in on /account; Registration answers 201 with a customer role and a session cookie |
| SC-2 | A successful registration lands on the page named in ?next= |
| SC-3 | next pointing off-site or at /admin falls back to /account after registration |
| SC-4 | Registering an address already in use, with other capitals, is refused on the form; Duplicate registration answers 409 EMAIL_TAKEN and sets no cookie |
| SC-5 | A malformed email is refused with an error on the form; Malformed email on the register API answers 422 INVALID_FORMAT |
| SC-6 | A 7-character password is refused; A 7-character password on the register API answers 422 TOO_SHORT |
| SC-7 | Leaving phone empty creates the account without a phone |
| SC-8 | A request carrying role admin creates a customer |
| SC-9 | A signed-in visitor opening /register sees the signed-in state |
| SC-10 | /register shows the photograph frame, heading, lead, four fields, submit, switch link and three perks |
| SC-11 | The stored account holds a password hash (manual); Register answer and /me carry no password or hash |
| SC-12 | The name field stops at 100 characters; A 101-character name on the register API answers 422 TOO_LONG |
| SC-13 | The "Sign in" link on /register keeps ?next= |
| SC-14 | Empty name on submit shows the error above the button; Empty name on the register API answers 422 REQUIRED; A name of exactly 100 and a password of exactly 8 are accepted |
| SC-15 | Server unreachable on register keeps the typed values; Register with the API stopped |
| SC-16 | Customer signs in with right email and password; sign-in answers 200 with the customer role |
| SC-17 | Sign-in with next set to /book keeps the same half-made booking path |
| SC-18 | Wrong password shows the generic line; Wrong password answers 401 INVALID_CREDENTIALS with no cookie |
| SC-19 | An unknown email gets the same line and the same status as a wrong password |
| SC-20 | next set to /admin or //evil.example lands on /account after sign-in |
| SC-21 | Email with different capitals from the stored one signs in |
| SC-22 | /sign-in shows the heading, lead, two fields, submit, create link, perks and frame |
| SC-23 | Signed-in visitor on /sign-in and Sign out ends the session; Sign-out from the signed-in card ends the session on the server |
| SC-24 | "Create one" on /sign-in?next=/book opens /register?next=%2Fbook |
| SC-25 | Signed-in customer stays signed in after reloading the page |
| SC-26 | Empty email on sign-in is stopped by the browser; Email typed without an @ |
| SC-27 | An email of only spaces signs nobody in and shows the generic line |
| SC-28 | Owner credentials on the customer door sign in and land on /account |
| SC-29 | Customer sign-in with the API stopped shows the cannot-sign-in line |
| SC-30 | A customer asking for bookings with another customer's email |
| SC-31 | No user-list endpoint exists for a customer |
| SC-32 | A guest gets 401 when a private list is requested |
| SC-33 | A customer naming another customer's booking id gets 404 |
| SC-34 | Sign-out on /account ends the session and goes to /sign-in?next=/account |
| SC-35 | The cookie captured before sign-out is treated as a guest afterwards |
| SC-36 | The 21st sign-in attempt from one address is refused with 429; sign-in limit shared by both doors |
| SC-37 | After the limit the right password is still refused |
| SC-38 | The 21st registration from one address is refused with 429 and creates nothing |
| SC-39 | A 429 on registration shows the line; A 429 on sign-in shows the line |
| SC-40 | Cookie attributes; no session in browser storage; /v1/auth/me holds email, name and role only |

## Not checked here

- **Stored password hash (SC-11)** — the stored `users` row cannot be read by any listed instrument; recorded `manual` in its case. The API half is checked.
- **Owner sign-in, owner account bootstrap, management guard** — story "Owner sign-in: admin session and guarded management area". Only the shared endpoints are exercised here.
- **Which bookings a customer may cancel** — "Your account" and "Make a booking" stories (BOOK-004, BOOK-006, DATA-007).
- **Account page content** beyond the redirect target `/account` — "Your account" story. Cases that press "Sign out" on `/account` (SC-34) depend on that page being live.
- **Password reset, email change, account deletion, third-party sign-in, email verification** — not in the brief or the design; out of scope.
- **Timing** of the unknown-email path (AUTH SRS 3.2 dummy hash) — no instrument measures timing; the observable rule (same status, code and message) is covered in its case.

## Ambiguities found in the requirements

1. **Email as a bookings filter (SC-30).** AUTH-007 AC-1 says a request "carrying B's email as a parameter" answers only A's bookings or none. The contract defines no `email` filter on `bookings`, and §2.5 refuses an undefined name with `422 UNKNOWN_FIELD`. The case accepts either refusal or A-only data and rejects any B booking. The contract should state which one applies.
2. **Exact copy of two lines.** AUTH-005 and the story name the duplicate-email line ("an error naming the address as already in use") and the short-password line ("at least 8 characters") without fixed wording. The cases check the meaning and the words "already in use" and "8 characters". The owner should fix the wording in `content.json`.
3. **Network failure versus gateway error (SC-15, SC-29).** The requirements say "the server cannot be reached". With the API stopped the gateway answers `502`, which the browser receives as a response, not a network failure. The cases expect the cannot-reach line for that state; the Dev should treat any gateway or network failure the same way.
4. **Rate-limit wording.** AUTH-009 says "too many requests"; the contract gives `429 RATE_LIMITED`. Both are checked.
