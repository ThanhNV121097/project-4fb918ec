# SRS — Accounts and sign-in

Module: `auth`
Design: [View the approved design](http://localhost:9400)
Design system: `design/design-system.md`

## 1. Purpose

Two doors and one session. Customers create their own account and sign in so that their bookings are kept and can be cancelled; the owner and the admins sign in at a separate door to run the spa. Without it the management area is open to anyone, and a booking has no owner.

## 2. Actors

| Actor | Who they are | What they may do in this module |
|---|---|---|
| Guest | Not signed in | Register, sign in as a customer, open the owner's sign-in page; is sent to sign in from guarded pages |
| Customer | Signed-in account holder (role `customer`) | Everything a guest may; stays signed in across reloads; sees only their own data; signs out. Refused at the management area |
| Owner / admin | The spa's owner or an admin (role `admin`) | Signs in at the owner's door, opens the management area, signs out |

The owner's account exists from the first start (AUTH-001); admins are further accounts with the role `admin`. There is no screen for creating admins: the brief gives "the owner and admins only" the management area, and no way to add one is drawn.

## 3. Scope

**In scope** — by plan title:

- Owner sign-in: admin session and guarded management area
- Customer sign-up and sign-in: accounts

**Out of scope**

- Which bookings a customer sees and may cancel — the `booking` module; the rule that a customer is given only their own records is stated for every collection in the `data` module (DATA-007).
- The management area's screens and what they write — the `data` module.
- Password reset, email change, account deletion, sign-in with Google or Facebook — not drawn in the approved design and not in the brief; sign-in with a third party would need the owner's keys and is a later, separate decision.
- Email verification of an address — not drawn; a registered address is trusted as typed.
- Creating or removing admins from the site — deliberately not built; admins are created by the project's owner configuration.

## 4. Functional requirements

### 4.1 Owner sign-in: admin session and guarded management area

**Requirement AUTH-001 — The owner's account exists from first start**

*As the* owner, *I want* my account to exist the first time the site runs, *so that* I can sign in without anyone writing my password into code.

Behaviour:

1. At start, if no user with the role `admin` exists, the server creates the owner's account from the email and password given in its environment configuration (variable names are fixed in the architecture document; the owner supplies the values in Agent Team).
2. If no configuration is given the server starts without an owner account and logs why; nobody can sign in to the management area.
3. If an admin already exists, start does nothing: a changed configuration value never overwrites an existing password.
4. A password is stored only as a hash made by the project's password package; no response, log line or record ever contains the password or the hash.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | An empty database and the owner's email and password configured | The server starts | One user exists with that email (lower-cased) and the role `admin` |
| AC-2 | The same configuration | The server starts a second time | Still one such user, and signing in with the first password still works |
| AC-3 | A different password configured at the second start | The server starts | The first password still signs in; the new one does not |
| AC-4 | No owner configuration and no admin | The server starts | It starts, no admin exists and a message says why |
| AC-5 | The owner's account | Its stored record is read | The password is a hash, not the password; `GET /v1/auth/me` never returns it |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Missing configuration | No owner email or password | Server starts without an owner (AC-4) |
| Not applicable | Concurrent edit | Not applicable: one start-up step |

**Data touched**

| Field | Type | Required | Rule |
|---|---|---|---|
| email | text | yes | unique, case-insensitive, up to 254 characters |
| name | text | yes | up to 100 characters; the owner's is taken from configuration, or the email's first part |
| phone | text | no | up to 30 characters |
| role | `admin` or `customer` | yes | a customer cannot become an admin through any endpoint |
| password hash | text | yes | never returned |
| created at | timestamp | yes | set by the server |

**Requirement AUTH-002 — The owner's door: /admin/sign-in**

*As the* owner or an admin, *I want to* sign in with my email and password and land in the management area, *so that* I can run the spa.

Behaviour:

1. `/admin/sign-in` shows, at the left, a photograph with the spa's name and three lines ("Today's bookings and who is on shift", "Treatments, prices and plans", "Therapists' days and the booking rules"); at the right a card titled "Owner sign-in", "Run the spa: bookings, the menu and the team.", the fields "Email" (placeholder `you@example.com`) and "Password", the button "Sign in" and the note "For the owner and the admins only."
2. Pressing "Sign in" (or Enter in either field) sends the email and password. With the right credentials of a user with the role `admin`, the browser lands on `/admin` (Overview) and the session persists (AUTH-004).
3. A wrong email or wrong password shows one generic line on the form — the same words whichever of the two was wrong — and signs nobody in. The password field is cleared.
4. Credentials that belong to a customer account are refused on this form: no session is started by this form, and the form says that this door is for the owner and admins and that customers sign in on the main sign-in page (a link to `/sign-in`).
5. An empty email shows "An email address is needed" under the Email field and nothing is sent.
6. When a user is already signed in, the card also shows "Signed in as <email>." with a "Continue" button to `/admin`.
7. The photograph, the name and the three lines are always shown.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | The owner's account | The owner enters the right email and password and presses "Sign in" | The browser lands on `/admin` and the Overview is shown |
| AC-2 | The owner's account | The owner presses Enter in the password field | The same as AC-1 |
| AC-3 | The owner's account | A wrong password is entered | A generic line ("Check your email address and password.") shows on the form, the visitor stays on `/admin/sign-in`, and no session cookie is set |
| AC-4 | No account with that email | The same email is entered with any password | The very same generic line shows (the form does not say which part was wrong) |
| AC-5 | A customer account | Its right email and password are entered | The form refuses it with the line that this door is for the owner and admins, with a link to `/sign-in`; `/admin` stays closed to that visitor |
| AC-6 | The page | It loads | The photograph, the spa's name, the three lines, the card title "Owner sign-in", its description, both fields, "Sign in" and "For the owner and the admins only." are all present |
| AC-7 | The email empty | "Sign in" is pressed | "An email address is needed" shows under Email and no request is sent |
| AC-8 | A signed-in owner | `/admin/sign-in` is opened | "Signed in as <email>." and "Continue" show; "Continue" opens `/admin` |
| AC-9 | The email has capitals | The owner types `Owner@Example.com` for the account `owner@example.com` | Sign-in succeeds |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Invalid input | Empty email | Inline "An email address is needed" (AC-7) |
| Wrong credentials | Wrong password or unknown email | One generic message; no hint which (AC-3, AC-4) |
| Not permitted | Customer credentials | Refused with the owner-and-admins message, no session (AC-5) |
| Rate limit | More than 20 sign-in attempts (successful or not) from one address in an hour, counted together with every other attempt at the shared sign-in endpoint, so this form and `/sign-in` use one counter (AUTH-009) | Further attempts are refused with "Too many attempts. Please try again later." on the form, and the right password does not work until the window passes (see AUTH-009) |
| Upstream failure | The server cannot be reached | The form stays, nothing is signed in, and the line "Check your email address and password." is not shown for a network failure; the visitor sees "We could not sign you in. Please try again." |

**Requirement AUTH-003 — The management area is guarded**

*As the* owner, *I want* every management page and every write to be closed to anyone who is not an admin, *so that* nobody else can change my menu, prices or bookings.

Behaviour:

1. Signed out, opening any `/admin…` address except `/admin/sign-in` sends the visitor to `/admin/sign-in`.
2. Signed in as a customer, the same addresses show the guest-side notice "You do not have access to this area" inside the guest's header and footer, with "Signed in as <email>", the buttons "Your account" (to `/account`) and "Owner sign-in" (to `/admin/sign-in`), and the line "This side of Sen Trắng Spa is for the owner and the admins. Your bookings, and the way to cancel one, are in your account." The management page itself is never drawn.
3. Signed in as an admin, every management page draws: Overview, Bookings, Treatments (and a treatment's page), Kinds of care, Therapists, Plans, Reviews, Gallery, Questions, Booking rules.
4. The server repeats the check: every write (`POST`, `PUT`, `DELETE`) on a management collection answers 401 without a session and 403 for a signed-in customer; reading a collection that holds private data (bookings) follows DATA-007. A check in the browser alone is not enough.
5. The management area's sign-out button ("Sign out") ends the session and returns to `/admin/sign-in`.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Signed out | `/admin/bookings` is opened | The browser lands on `/admin/sign-in` |
| AC-2 | A customer signed in | `/admin` is opened | The notice "You do not have access to this area" shows with the customer's email, "Your account" and "Owner sign-in"; no management data is requested or drawn |
| AC-3 | The owner signed in | Each of the eleven management addresses is opened | Each page draws |
| AC-4 | No session | `PUT /v1/treatments/<id>` is sent | The answer is 401 and the record is unchanged |
| AC-5 | A customer's session | `PUT`, `POST` or `DELETE` on `/v1/treatments` is sent | The answer is 403 and nothing changes |
| AC-6 | The owner's session | The same write is sent | The write succeeds |
| AC-7 | The owner signed in | "Sign out" is pressed in the management area | The session ends and the browser lands on `/admin/sign-in`; `/admin` then redirects there |
| AC-8 | The footer on any page | "Staff sign-in" is pressed | The browser opens `/admin`, then `/admin/sign-in` when signed out |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not signed in | No session | Redirect in the browser, 401 on the server (AC-1, AC-4) |
| Not permitted | Customer session | Notice in the browser, 403 on the server (AC-2, AC-5) |
| Expired session | The cookie has expired while a management page is open | The next write answers 401; the page shows its write-failed notice; reloading goes to `/admin/sign-in` |

**Data touched** — the session's role (read).

**Requirement AUTH-004 — The session: cookie, who am I, sign out**

*As a* signed-in user, *I want* to stay signed in across reloads and to end my session when I choose, *so that* I do not sign in again on every page and my account is safe on a shared device.

Behaviour:

1. A successful sign-in or registration sets a session cookie that the page's scripts cannot read, is sent only to this site, and expires after 14 days.
2. The browser reads who is signed in from the server (their email, name and role) and the site's `useSession`, `signIn`, `signOut`, `useRole` and `allowed` keep their names and meanings, so no page changes. Nothing about the session is kept in browser storage.
3. Reloading the page keeps the user signed in; opening the site in another tab shows the same user.
4. Signing out ends the session on the server: the cookie is cleared and the old cookie value no longer signs anybody in. The page returns to the guest state at once (header icon "Sign in").
5. An expired or unknown cookie is treated as signed out.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A user signs in | The response is read | A session cookie is set, flagged HttpOnly and same-site, expiring in 14 days |
| AC-2 | A signed-in user | The page is reloaded | The user is still signed in (header "Your account", or `/admin` for an admin) |
| AC-3 | A signed-in user | "Sign out" is pressed and the page is reloaded | The user is a guest; the header icon reads "Sign in" |
| AC-4 | The cookie value captured before sign-out | It is sent after sign-out | The server answers as for a guest (401 on `/v1/auth/me`) |
| AC-5 | Signed out | `GET /v1/auth/me` is sent | The answer is 401 and the page treats the visitor as a guest |
| AC-6 | A signed-in user | `GET /v1/auth/me` is sent | The answer holds email, name and role and no password or hash |
| AC-7 | Browser storage is searched after sign-in | — | No session or credential is kept there |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Expired session | The cookie is older than 14 days | Treated as signed out (AC-5) |
| Not applicable | Concurrent edit | Not applicable: no shared editable record |

**Data touched** — the session (user, expiry), read through the user's email, name and role.

### 4.2 Customer sign-up and sign-in: accounts

**Requirement AUTH-005 — Create an account: /register**

*As a* guest, *I want to* create an account with my name, email, phone and a password, *so that* my bookings are kept and I can cancel them.

Behaviour:

1. `/register` shows the photograph with its frame ("Your bookings, kept." with "See every booking" and "Cancel online"), the heading "Create your account", the line "One account for every booking: see them, cancel them, book again.", the fields "Your name", "Email", "Phone (optional)" and "Password", the button "Create account", "Already have one?" with the link "Sign in", and three perks: "See every booking you have made", "Cancel online, up to the spa's cut-off" and "Book faster next time".
2. On a successful registration the account is created with the role `customer`, the visitor is signed in at once (AUTH-004) and the browser lands on the page named in `?next=`, or on `/account` when there is none. Only a path on this site is followed: an address that does not start with a single `/`, or that begins with `/admin`, is ignored and `/account` is used.
3. The email is unique regardless of capitals. A second registration with an address already in use is refused with an error on the form and signs nobody in.
4. A malformed email is refused with an error on the form. A password shorter than 8 characters is refused with an error on the form. The name is required.
5. The link "Sign in" keeps `?next=` so the visitor returns to the same place.
6. A visitor who is already signed in sees "You are signed in as <email>" with "Continue" and "Sign out" instead of the form.
7. Registration never creates an `admin`: the role is set by the server and a role sent by the browser is ignored.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A guest | Valid name, email, phone and a password of 8 characters are submitted | An account with the role `customer` exists, the visitor is signed in and lands on `/account` |
| AC-2 | `/register?next=%2Fbook%3Ftreatment%3Dsignature-lotus-facial` | Registration succeeds | The browser lands on `/book?treatment=signature-lotus-facial` |
| AC-3 | `?next=https://evil.example`, `?next=//evil.example` or `?next=/admin` | Registration succeeds | The browser lands on `/account` |
| AC-4 | An account for `linh@example.com` | A registration is made with `LINH@example.com` | The form shows an error that the address is already in use; no second account and no session is made |
| AC-5 | The form | The email `not-an-email` is submitted | An error shows on the form and nothing is created |
| AC-6 | The form | A password of 7 characters is submitted | An error says the password needs at least 8 characters; nothing is created |
| AC-7 | The form | Phone is left empty | The account is created without a phone |
| AC-8 | A request that sends `"role":"admin"` | The server handles it | The account is created as `customer` |
| AC-9 | A signed-in visitor | `/register` is opened | "You are signed in as <email>" with "Continue" and "Sign out" shows instead of the form |
| AC-10 | The page | It loads | The photograph frame, heading, lead, the four fields, "Create account", "Already have one?" with "Sign in", and the three perks are all present |
| AC-11 | Registration succeeds | The password is looked for in the stored record | Only a hash is stored |
| AC-12 | A name of 101 characters | It is submitted | The field stops typing at 100 characters; the server refuses a longer name |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Invalid input | Empty name or email, malformed email, password under 8 | An error on the form, in the place the design draws its error (above the button), and the first invalid field is focused; nothing is saved |
| Conflict | Email already used (any capitals) | An error naming the address as already in use; no second account; no session |
| Boundary | Password of exactly 8 characters; name of exactly 100 | Accepted; one past the limit refused |
| Rate limit | More than 20 registrations in an hour from one address | The form shows "Too many attempts. Please try again later." (AUTH-009) |
| Unsafe redirect | `next` is not a path on this site | Ignored; `/account` (AC-3) |
| Upstream failure | The server cannot be reached | The form stays with what was typed and shows "We could not create your account. Please try again." |

**Data touched** — user: name, email, phone, password (stored as a hash), role `customer`, created at (see AUTH-001's table).

**Requirement AUTH-006 — Customer sign-in: /sign-in**

*As a* customer, *I want to* sign in with my email and password, *so that* I can see, change or cancel my bookings.

Behaviour:

1. `/sign-in` shows the same layout as `/register`, with the heading "Sign in", the line "See your bookings, cancel one, or book again without typing your details.", the fields "Email" and "Password", the button "Sign in", "No account yet?" with the link "Create one", and the same three perks.
2. With a registered customer's right email and password, the visitor is signed in and the browser lands on `?next=` (a path on this site, never `/admin…`), or on `/account` when there is none.
3. A wrong password, or an email that has no account, shows the generic line "Check your email address and password." and signs nobody in. The line is the same for both.
4. The owner's or an admin's credentials entered here sign in as that user and land on `/account`-or-`next`; the management area stays reachable only through its own guard (AUTH-003).
5. The page also serves a guest who was sent here from a booking: after signing in they return to the same half-made booking (BOOK-001).
6. A visitor who is already signed in sees "You are signed in as <email>" with "Continue" and "Sign out".

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A customer account | The right email and password are submitted | The visitor is signed in and lands on `/account` |
| AC-2 | `/sign-in?next=%2Fbook%3Ftreatment%3Dx%26time%3D14%3A00` | Sign-in succeeds | The browser lands on `/book?treatment=x&time=14:00` |
| AC-3 | A customer account | A wrong password is submitted | "Check your email address and password." shows and nobody is signed in |
| AC-4 | No such account | Any password is submitted | The same line shows |
| AC-5 | `?next=/admin` or `?next=//evil.example` | Sign-in succeeds | The browser lands on `/account` |
| AC-6 | Capital letters differ from the stored email | Sign-in is submitted | It succeeds |
| AC-7 | The page | It loads | The heading, lead, two fields, "Sign in", "No account yet?" with "Create one", the three perks and the photograph frame ("Your bookings, kept.", "See every booking", "Cancel online") are present |
| AC-8 | A signed-in visitor | `/sign-in` is opened | "You are signed in as <email>" with "Continue" and "Sign out" shows; "Sign out" ends the session |
| AC-9 | The link "Create one" on `/sign-in?next=/book` | It is pressed | `/register?next=%2Fbook` opens |
| AC-10 | A customer is signed in | The page is reloaded | The customer is still signed in |
| AC-11 | The form | The email is empty, or is typed without an `@` (for example `abc`) | The browser's own field message shows, the submit is blocked and nothing is sent; the generic line does not show |
| AC-12 | The form | The email holds only spaces (blank after trimming) and the form is submitted | Nothing is signed in and the form's one generic line "Check your email address and password." shows |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Wrong credentials | Wrong password or unknown email | One generic line (AC-3, AC-4) |
| Invalid input | Empty or malformed email / email blank after trimming | The browser's field message only, nothing sent (AC-11) / the form's generic error line (AC-12) |
| Rate limit | More than 20 attempts in an hour from one address | "Too many attempts. Please try again later." (AUTH-009) |
| Unsafe redirect | `next` is not a path on this site | `/account` (AC-5) |
| Upstream failure | The server cannot be reached | "We could not sign you in. Please try again." |

**Data touched** — user: email, password hash (compared, never returned), name, role.

**Requirement AUTH-007 — A customer sees only their own data**

*As a* customer, *I want* nobody else to be able to read my account or bookings, *so that* my name, phone and appointments stay private.

Behaviour:

1. What a signed-in customer reads or changes is matched on their account on the server, never on an email, name or id the request carries.
2. The customer's own details come from `/v1/auth/me`; no endpoint returns another user's details to a customer.
3. A guest is given nothing private: private lists answer 401.
4. How this applies to bookings is specified in `booking` (BOOK-004, BOOK-006) and `data` (DATA-007).

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Two customers A and B | A asks for bookings carrying B's email as a parameter | The answer holds only A's bookings, or none |
| AC-2 | A customer | A request asks for a list of users | There is no such endpoint available to a customer |
| AC-3 | A guest | A private list is requested | 401 |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | A customer names another customer's id | Answered as if it did not exist (404) |

**Requirement AUTH-008 — Sign out, from the account page and the sign-in pages**

*As a* customer, *I want to* sign out from my account page, *so that* my account is closed on this device.

Behaviour:

1. The account page's "Sign out" link, the sign-in pages' "Sign out" link and the management area's "Sign out" button all end the session on the server.
2. After sign out, `/account` redirects to `/sign-in?next=/account`; the header icon reads "Sign in".

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A signed-in customer on `/account` | "Sign out" is pressed | The session ends and the browser goes to `/sign-in?next=/account` |
| AC-2 | The same customer | The previous cookie is replayed | The server treats it as a guest |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| — | — | Not applicable: sign-out has no failure state in the approved design; the cookie is cleared even if the server cannot be reached |

**Requirement AUTH-009 — Registration and sign-in are rate limited**

*As the* owner, *I want* repeated sign-in and registration attempts from one address to be slowed, *so that* passwords cannot be guessed at speed and accounts cannot be mass-created.

Behaviour:

1. Registration and sign-in each allow 20 attempts (successful or not) per hour from one client address. The customer's `/sign-in` and the owner's `/admin/sign-in` share the same endpoint and therefore one sign-in counter; registration has a counter of its own; the 21st attempt in the window is refused with the status "too many requests" and the form shows "Too many attempts. Please try again later."
2. A refused attempt is never checked against the password.
3. The limit applies to guests only; it does not affect an already signed-in session's other requests.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | One address | 20 sign-in attempts are made in an hour | They are processed; the 21st is refused with 429 |
| AC-2 | The same address after the limit | The right password is sent | It is still refused until the window passes |
| AC-3 | The 21st registration in an hour from one address | It is sent | 429 and no account is created |
| AC-4 | The form | A 429 is received | "Too many attempts. Please try again later." shows on the form |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Rate limit | Limit reached | Refused with 429 (AC-1, AC-3) |

## 5. Screens

| Screen | Section in the design | Functions it serves | States that must exist |
|---|---|---|---|
| Owner sign-in (`/admin/sign-in`) | The owner's door | AUTH-002 | default; form error (generic refusal, customer-account refusal, empty email); signed-in ("Signed in as … Continue") |
| Management area guard | Redirect; "You do not have access to this area" | AUTH-003 | redirect (signed out), refused notice (customer), management page (admin) |
| Sign in (`/sign-in`) | Sign in | AUTH-006, AUTH-008 | default, error line, already signed in |
| Create an account (`/register`) | Create an account | AUTH-005 | default, error line (one per refusal reason), already signed in |
| Header account icon | Header | AUTH-004 | signed out, customer, owner (see SITE-001) |

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Security | Passwords are stored only as salted hashes; the session cookie is HttpOnly, same-site and expires after 14 days; a refused sign-in gives the same words and the same status for an unknown email and a wrong password |
| Rate limit | 20 sign-in attempts and 20 registrations per client address per hour; the 21st answers 429 |
| Accessibility | Every field has a label; the error line is announced; the first invalid field is focused after a failed submit |
| Localisation | Copy in English, set in `content.json` and editable in the Studio |
| Privacy | Stored per account: name, email, phone (optional), password hash, role; used to hold the customer's bookings and to sign them in; shown only to the account's owner and to the spa's owner and admins |

## 7. Dependencies and assumptions

- **Depends on:** `data` for the shared write guard (DATA-004) and for the users' records the bookings point at; `booking` for what an account page lists.
- **Assumption:** a session lasts 14 days; the owner's door uses the same session cookie and the same endpoint as customers, with the role deciding what opens.
- **Assumption:** a customer signing in on the owner's form is refused without a session, and the refusal says the credentials were right but not for this door. This reveals that the account exists; accepted so a customer who wandered in is helped.
- **Assumption:** the duplicate-email error on registration reveals that an address is registered; accepted because the form must tell a guest why registration failed. ⚠️ Accepted for the owner: anyone can test whether an address has an account.
- **Assumption:** the design's single error line "Check your email address and password." covers a malformed email or a wrong password; the duplicate-email, short-password, too-many-attempts and cannot-reach-the-server lines are new words added to `content.json` by the story, drawn in the same place and style as the existing error.
- **Assumption:** the minimum password length is 8 (the plan's rule); the design's form currently allows 4 and is corrected by the story.
- **Assumption:** the owner's email and password are supplied as environment configuration in Agent Team at the first run; until they are, nobody can sign in to the management area.

| Open question | Proposed default | Who decides |
|---|---|---|
| How does the owner reset a forgotten password? | Not built; the owner changes the configured value and restarts with a fresh admin account only if none exists, otherwise asks the project team | Stakeholder |

## 8. Traceability

| Plan item | Requirement ids | Test cases |
|---|---|---|
| Owner sign-in: admin session and guarded management area | AUTH-001, AUTH-002, AUTH-003, AUTH-004 | `test-cases/owner-sign-in-admin-session-and-guarded-management-area.md` |
| Customer sign-up and sign-in: accounts | AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009 | `test-cases/customer-sign-up-and-sign-in-accounts.md` |
