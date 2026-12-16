# Story — Customer sign-up and sign-in: accounts

Module: `auth` · Requirements: AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009 (AUTH-004 session behaviour is reused from the owner sign-in story)

## User story

As a **guest** of Sen Trắng Spa, I want to create my own account and sign in with email and password, so that my bookings are kept under my name and I can see and cancel them later. As a **customer**, I want nobody else to read my data and to be able to sign out.

## In scope

- `/register` and `/sign-in` (pages `Register`, `SignIn`, shared `components/AuthPage.tsx`) call the real session instead of the mock one: sign-up, sign-in, already-signed-in state, sign-out link.
- `POST /v1/auth/register` (name, email, phone optional, password): role always `customer`, email unique case-insensitively, password at least 8 characters, hashed with `password.Hash`, session cookie set on success.
- Use of the shared `POST /v1/auth/sign-in`, `POST /v1/auth/sign-out`, `GET /v1/auth/me` from the owner sign-in story, as the customer's door.
- `?next=` handling: same-site paths only; never `/admin…`; fallback `/account`.
- Rate limit: registration 20/hour/address with its own counter; the sign-in counter is the one shared with `/admin/sign-in`.
- New error words in `content.json`: duplicate email, short password, too many attempts, cannot reach server.
- Rule that a customer reads only their own account data (`/v1/auth/me` is the only source; no user-list endpoint).

## Out of scope

- Owner sign-in, bootstrap of the owner account, `users`/`sessions` tables, sign-in/sign-out/me endpoints, management guard — story "Owner sign-in: admin session and guarded management area" (this story depends on it).
- Which bookings a customer sees or cancels (BOOK-004, BOOK-006, DATA-007) — "Your account" story; here only the account's identity is enforced.
- Password reset, email change, account deletion, third-party sign-in, email verification — not drawn, need owner decisions or keys.
- Creating admins from the site.
- Account page content beyond the redirect target `/account`.

## UI scope

Screens `/register` and `/sign-in` as drawn: photograph frame ("Your bookings, kept."), heading, lead, fields, submit, switch link, three perks. States: default, error line (one per refusal reason, above the button, first invalid field focused), already signed in ("You are signed in as <email>", "Continue", "Sign out"), sending. Header icon state follows the session (owned by the owner sign-in story). No new tokens; error line uses the existing design error style.

## Acceptance criteria

SC-1 [AUTH-005 AC-1]: A guest submitting a valid name, email, phone and an 8-character password gets an account with role `customer`, is signed in and lands on `/account`.
SC-2 [AUTH-005 AC-2]: `/register?next=%2Fbook%3Ftreatment%3Dsignature-lotus-facial` lands on `/book?treatment=signature-lotus-facial` after success.
SC-3 [AUTH-005 AC-3]: `next` of `https://evil.example`, `//evil.example` or `/admin` lands on `/account` after registration.
SC-4 [AUTH-005 AC-4]: Registering `LINH@example.com` when `linh@example.com` exists shows an "already in use" error on the form; no second account and no session.
SC-5 [AUTH-005 AC-5]: Submitting `not-an-email` shows an error on the form and creates nothing.
SC-6 [AUTH-005 AC-6]: A 7-character password shows an error saying at least 8 characters are needed; nothing is created.
SC-7 [AUTH-005 AC-7]: Leaving phone empty creates the account without a phone.
SC-8 [AUTH-005 AC-8]: A register request carrying `"role":"admin"` creates a `customer`.
SC-9 [AUTH-005 AC-9]: A signed-in visitor opening `/register` sees "You are signed in as <email>" with "Continue" and "Sign out" instead of the form.
SC-10 [AUTH-005 AC-10]: `/register` shows the photograph frame, heading, lead, four fields, "Create account", "Already have one?" with "Sign in", and the three perks.
SC-11 [AUTH-005 AC-11]: The stored record holds only a password hash, never the password.
SC-12 [AUTH-005 AC-12]: The name field stops at 100 characters and the server refuses 101.
SC-13 [AUTH-005 Behaviour 5]: The "Sign in" link on `/register` keeps `?next=`.
SC-14 [AUTH-005 failure]: An empty name or email, or any refusal, shows the error above the button and focuses the first invalid field; a name of exactly 100 and a password of exactly 8 are accepted.
SC-15 [AUTH-005 failure]: With the server unreachable the form keeps what was typed and shows "We could not create your account. Please try again."
SC-16 [AUTH-006 AC-1]: A customer's right email and password sign them in and land on `/account`.
SC-17 [AUTH-006 AC-2]: `/sign-in?next=%2Fbook%3Ftreatment%3Dx%26time%3D14%3A00` lands on `/book?treatment=x&time=14:00`.
SC-18 [AUTH-006 AC-3]: A wrong password shows "Check your email address and password." and signs nobody in.
SC-19 [AUTH-006 AC-4]: An unknown email shows the same line with the same status as SC-18.
SC-20 [AUTH-006 AC-5]: `next=/admin` or `//evil.example` lands on `/account` after sign-in.
SC-21 [AUTH-006 AC-6]: An email differing from the stored one only in capitals signs in.
SC-22 [AUTH-006 AC-7]: `/sign-in` shows the heading, lead, two fields, "Sign in", "No account yet?" with "Create one", three perks and the photograph frame.
SC-23 [AUTH-006 AC-8, AUTH-008 Behaviour 1]: A signed-in visitor sees "You are signed in as <email>" with "Continue" and "Sign out"; "Sign out" ends the session on the server.
SC-24 [AUTH-006 AC-9]: "Create one" on `/sign-in?next=/book` opens `/register?next=%2Fbook`.
SC-25 [AUTH-006 AC-10, AUTH-004 AC-2]: After sign-in, reloading keeps the customer signed in.
SC-26 [AUTH-006 AC-11]: An empty email or one without `@` shows the browser's own field message, sends nothing and does not show the generic line.
SC-27 [AUTH-006 AC-12]: An email of only spaces signs nobody in and shows the generic line.
SC-28 [AUTH-006 behaviour 4]: The owner's or an admin's credentials on `/sign-in` sign in and land on `/account`-or-`next`, never `/admin` by this form.
SC-29 [AUTH-006 failure]: With the server unreachable the form shows "We could not sign you in. Please try again."
SC-30 [AUTH-007 AC-1]: Customer A asking for bookings carrying B's email as a parameter gets only A's own (or none).
SC-31 [AUTH-007 AC-2]: No endpoint listing users exists for a customer.
SC-32 [AUTH-007 AC-3]: A guest requesting a private list gets 401.
SC-33 [AUTH-007 failure]: A customer naming another customer's id gets 404.
SC-34 [AUTH-008 AC-1]: "Sign out" on `/account` ends the session and goes to `/sign-in?next=/account`.
SC-35 [AUTH-008 AC-2]: The cookie captured before sign-out is treated as a guest afterwards (401 on `/v1/auth/me`).
SC-36 [AUTH-009 AC-1]: 20 sign-in attempts per hour from one address are processed; the 21st answers 429.
SC-37 [AUTH-009 AC-2]: After the limit, the right password is still refused until the window passes, and a refused attempt is never checked against the password.
SC-38 [AUTH-009 AC-3]: The 21st registration in an hour answers 429 and creates no account.
SC-39 [AUTH-009 AC-4]: A 429 shows "Too many attempts. Please try again later." on the form.
SC-40 [AUTH-004 AC-1 (customer)]: A successful registration or sign-in sets an HttpOnly, SameSite cookie expiring in 14 days, and nothing session-related is kept in browser storage.

## Dependencies

- Depends on "Owner sign-in: admin session and guarded management area": `users`, `sessions`, sign-in/sign-out/me endpoints, `src/lib/session.ts`, the shared limiter.
- Uses `internal/password`, `internal/ratelimit`, `apikit` from the scaffold.
- Check order on register: rate 429 → fields 422 → duplicate 409.
- No external accounts or keys.

## Assumptions

- Minimum password length 8 (the mock allowed 4; corrected here).
- Duplicate-email error reveals that an address is registered; accepted so the guest knows why registration failed.
- A password is not checked for strength beyond length.
- Email trimmed and lower-cased before storage and comparison; max 254 characters.
- Phone trimmed, up to 30 characters, no format check.
