# Test cases — Your account: your bookings and cancelling

Module: `booking` · Story: `docs/booking/stories/your-account-your-bookings-and-cancelling.md` · Requirements: BOOK-005, BOOK-006 (`docs/booking/SRS.md` §4.2) · Contract: `docs/architecture/services.md` §3.5.4, §3.7, §3.8, §2.3, §2.5

Risk level: **high**. The story reads and changes customer-owned records, and its rules decide who may see and cancel a booking. Every role named by the SRS (guest, customer, owner/admin) has an allowed and a denied case.

## Conventions

- The clock is the business clock. Each case that depends on "today" or on a notice window names its moment in its `Given`. Unless a case says otherwise, the moment is **Given the business's clock reads 2026-12-16T10:00:00+07:00**.
- Money is whole VND as JSON numbers; times are the spa's local clock.
- Error bodies are checked against the contract envelope (§2.3): `error.code`, and `details[].code` where listed.
- Customer A is `linh@example.com` (name "Linh Trần"). Customer B is `minh@example.com` (name "Minh Đức"). The owner/admin account is the `ADMIN_EMAIL` account. Passwords come from the tester's secret store and are never written into a case.
- Booking rows are arranged with `set_db_state`; this story does not create bookings through `POST /v1/bookings`, which belongs to "Make a booking".

## Fixtures

- **F1 — Linh's bookings.** Linh (customer A) holds five bookings, all with `user_id` = Linh:
  - `bk-2001`, `confirmed`, 2026-12-19 10:00–11:00, 60 min, treatment "Signature Lotus Facial", therapist Lan Anh.
  - `bk-2002`, `pending`, 2026-12-20 15:00–16:30, 90 min, therapist "Any available" resolved to Hương.
  - `bk-2003`, `completed`, 2026-12-10 10:00–11:00.
  - `bk-2004`, `cancelled`, 2026-12-12 14:00–15:00.
  - `bk-2005`, `no_show`, 2026-12-14 16:00–17:00.
  Each has the treatment's seeded price for its length.
- **F2 — Minh's booking.** Minh (customer B) holds `bk-3001`, `confirmed`, 2026-12-19 11:00–12:00, 60 min.
- **F3 — Admin.** The owner/admin account exists (seeded from `ADMIN_EMAIL`).

## Reading bookings

**Scenario**: Customer sees her coming-up and earlier bookings with the welcome line, email and counts
**Given**: F1 exists; Linh is signed in in the browser; the business's clock reads 2026-12-16T10:00:00+07:00
**When**: the visitor opens `/account`
**Then**: the page shows the text "Welcome back, Trần." (the last word of "Linh Trần"), the text "linh@example.com", "Coming up" with the count 2 and exactly two cards (`bk-2001`, `bk-2002`), and "Earlier visits" with exactly three rows (`bk-2003`, `bk-2004`, `bk-2005`).
Traces: SC-1 (BOOK-006 AC-1)
Check: render_url

**Scenario**: Another customer's bookings never appear on the account page
**Given**: F1 and F2 exist; Linh is signed in
**When**: she opens `/account`
**Then**: the rendered page contains no text of `bk-3001` (its reference, its time "11:00" on 2026-12-19, or Minh's name); the coming-up count is 2 and the earlier rows are 3, as in SC-1.
Traces: SC-2 (BOOK-006 AC-2)
Check: render_url

**Scenario**: The bookings list ignores an email filter aimed at another customer
**Given**: F1 and F2 exist; Linh is signed in (session cookie of Linh)
**When**: `GET /v1/bookings?email=minh@example.com` is requested
**Then**: the answer is `200`; `items` holds exactly the five ids `bk-2001`, `bk-2002`, `bk-2003`, `bk-2004`, `bk-2005`; `total` is 5; no item carries `bk-3001` and no item carries Minh's email.
Traces: SC-3 (BOOK-006 AC-3); contract (GET /v1/bookings, §3.5.4 "the email filter is ignored for a customer")
Check: fetch_url

**Scenario**: A guest opening the account page is sent to sign-in, and the bookings list refuses him
**Given**: no session cookie in the browser
**When**: the visitor opens `/account`; then `GET /v1/bookings` is requested without a cookie
**Then**: the address becomes `/sign-in?next=/account`; the list answers `401` with `error.code` `UNAUTHENTICATED`.
Traces: SC-4 (BOOK-006 AC-6)
Check: interact_page (open `/account`, read the address); fetch_url (`GET /v1/bookings`)

**Scenario**: Pressing "Sign out" ends the session
**Given**: Linh is signed in and `/account` is open
**When**: she presses "Sign out"
**Then**: the browser leaves the account page (it shows the guest state, the address is no longer `/account`), and `GET /v1/auth/me` with the same cookie answers `401` with `error.code` `UNAUTHENTICATED`.
Traces: SC-5 (BOOK-006 AC-7)
Check: interact_page (press "Sign out", read the address); fetch_url (`GET /v1/auth/me`)

**Scenario**: A pending future booking is under "Coming up" with a "Cancel" button
**Given**: F1; Linh is signed in; the clock reads 2026-12-16T10:00:00+07:00
**When**: she opens `/account`
**Then**: the card for `bk-2002` (status Waiting) is inside the "Coming up" section and contains a button whose visible text is "Cancel".
Traces: SC-6 (BOOK-006 AC-4)
Check: interact_page (open `/account`, read the button of the card for `bk-2002`)

**Scenario**: Coming-up cards are sorted soonest first and each card shows its parts
**Given**: F1; the clock reads 2026-12-16T10:00:00+07:00
**When**: Linh opens `/account`
**Then**: the first card is `bk-2001` (19 Dec) and the second is `bk-2002` (20 Dec); each card shows a calendar tile with weekday, month and day; `bk-2001` reads "Signature Lotus Facial", "10:00–11:00 · 60 min · Lan Anh", "<reference> · <price> to pay at the spa" with the seeded price of 60 minutes.
Traces: SC-7 (BOOK-006 AC-1)
Check: render_url

**Scenario**: "View" on a card opens the booking's confirmation page
**Given**: F1; Linh is signed in; `/account` is open
**When**: she presses "View" on the card of `bk-2001`
**Then**: the address becomes `/booking/bk-2001`.
Traces: SC-8 (BOOK-006 AC-8)
Check: interact_page (press "View", read the address)

**Scenario**: A booking from yesterday is under "Earlier visits", not "Coming up"
**Given**: a booking `bk-2006`, status `pending`, dated 2026-12-15 10:00–11:00 for Linh, and F1; the clock reads 2026-12-16T10:00:00+07:00
**When**: Linh opens `/account`
**Then**: `bk-2006` is a row in "Earlier visits" and is not a card in "Coming up"; the coming-up count stays 2.
Traces: SC-9 (BOOK-006 AC-12)
Check: render_url

**Scenario**: A confirmed and a pending booking whose time passed yesterday read as Confirmed and Waiting in the past list
**Given**: bookings `bk-2007` (status `confirmed`, 2026-12-15 15:00–16:00) and `bk-2008` (status `pending`, 2026-12-15 17:00–18:00) for Linh, and F1; the clock reads 2026-12-16T10:00:00+07:00
**When**: Linh opens `/account`
**Then**: "Earlier visits" holds a row reading "Confirmed" for `bk-2007` and a row reading "Waiting" for `bk-2008`; neither is a card in "Coming up".
Traces: SC-10 (BOOK-006 AC-14)
Check: render_url

**Scenario**: No-show, completed and cancelled bookings read Missed, Completed and Cancelled
**Given**: F1 (`bk-2003` completed, `bk-2004` cancelled, `bk-2005` no_show)
**When**: Linh opens `/account`
**Then**: the row for `bk-2005` reads "Missed"; the row for `bk-2003` reads "Completed"; the row for `bk-2004` reads "Cancelled".
Traces: SC-11 (BOOK-006 AC-13)
Check: render_url

**Scenario**: "Earlier visits" is a table with the five columns, newest first, and Therapist shows from 768px
**Given**: F1; Linh is signed in
**When**: she opens `/account` at the default desktop width
**Then**: the "Earlier visits" block is a `table` whose header cells read, in order, "When", "Treatment", "Therapist", "Status", "Price"; the body rows are `bk-2005` (14 Dec), `bk-2004` (12 Dec), `bk-2003` (10 Dec); the column whose header is "Therapist" is displayed (`measure_styles` on `table th:nth-child(3)`, `display` not `none`).
Traces: SC-12 (BOOK-006 AC-1)
Check: render_url (headers and row order); measure_styles (selector `table th:nth-child(3)`)

**Scenario**: A customer with no earlier booking does not see "Earlier visits"
**Given**: a customer, Dan (`dan@example.com`), with one upcoming `confirmed` booking 2026-12-19 10:00 and no other booking; the clock reads 2026-12-16T10:00:00+07:00
**When**: Dan opens `/account`
**Then**: the text "Earlier visits" does not appear on the page; "Coming up" shows count 1.
Traces: SC-13 (BOOK-006 AC-10)
Check: render_url

**Scenario**: A customer with 130 bookings can read all of them through the paged list
**Given**: a customer, Erin (`erin@example.com`), with 130 bookings of her own, none upcoming (all dated 2026-11-01 onward and completed)
**When**: `GET /v1/bookings?page=1&limit=100` and then `GET /v1/bookings?page=2&limit=100` are requested with Erin's cookie
**Then**: page 1 answers `200` with 100 items and `total` 130; page 2 answers `200` with 30 items and `total` 130; the union of the two pages is 130 distinct booking ids, all of them Erin's; and the account page for Erin renders the earlier table with 130 rows (the page keeps loading until the list is shorter than the limit).
Traces: SC-14 (BOOK-006 AC-9); contract (GET /v1/bookings, §2.4 paging, §3.5.4 "loads every page until `items` is shorter than `limit`")
Check: fetch_url (both pages); render_url (the table rows read on the account page)

**Scenario**: "Book again" shows up to four treatment cards when treatments exist
**Given**: at least five "Bookable" treatments exist in the seeded data; Linh has `bk-2003` (completed) for "Signature Lotus Facial"; the clock reads 2026-12-16T10:00:00+07:00
**When**: Linh opens `/account`
**Then**: the "Book again" section shows exactly four treatment cards, the first being "Signature Lotus Facial" (her most-booked treatment).
Traces: SC-15 (BOOK-006 AC-11)
Check: render_url

**Scenario**: With nothing coming up the page shows the empty panel and a button to `/book`
**Given**: Mai (`mai@example.com`) has only earlier bookings (one completed, dated 2026-12-10) and no upcoming booking; the clock reads 2026-12-16T10:00:00+07:00
**When**: Mai opens `/account`, then presses "Book a treatment"
**Then**: the page shows "Nothing booked yet.", "Pick a treatment, a therapist and a time. It takes about two minutes.", and a "Book a treatment" button; after the press the address is `/book`.
Traces: SC-16 (BOOK-006 AC-5)
Check: render_url (the two lines); interact_page (press "Book a treatment", read the address)

## Record access (server)

**Scenario**: Customer reads her own booking and gets the same 404 for another's and for an unknown id
**Given**: F1 and F2 exist; Linh's cookie is held by the tester
**When**: `GET /v1/bookings/bk-2001` is requested with Linh's cookie; then `GET /v1/bookings/bk-3001` and `GET /v1/bookings/bk-9999` are requested with the same cookie
**Then**: the first answers `200` with the record of `bk-2001` (`status` `confirmed`); the second and third answer `404` with `error.code` `NOT_FOUND`, and their two bodies are identical to each other apart from `error.request_id`.
Traces: SC-17 (BOOK-006 AC-2, DATA-007)
Check: fetch_url

**Scenario**: The list and the single record never include another account's rows, whatever parameters are sent
**Given**: F1 and F2 exist; Linh's cookie is held by the tester
**When**: `GET /v1/bookings?customer=Đức` and `GET /v1/bookings?phone=0905` are requested with Linh's cookie; then `GET /v1/bookings?user_id=2` is requested with the same cookie
**Then**: the first two answer `200` with `items` empty and `total` 0 (the customer and phone filters act only on her own rows, and none of her rows match); the third answers `422` with `error.code` `VALIDATION_FAILED` and `details` holding `field` `user_id` with code `UNKNOWN_FIELD`; no response contains `bk-3001` or Minh's email.
Traces: SC-18 (BOOK-006 AC-3); contract (GET /v1/bookings, §2.5 list query rule, §3.5.4)
Check: fetch_url

**Scenario**: A customer's PUT or DELETE on a booking is refused, including a status change to cancelled
**Given**: F1; Linh's cookie is held by the tester; `bk-2001` is `confirmed`
**When**: `PUT /v1/bookings/bk-2001` with the body `{"status":"cancelled"}` (`Content-Type: application/json`) is requested; then `DELETE /v1/bookings/bk-2001` is requested, both with Linh's cookie; then `GET /v1/bookings/bk-2001` is requested
**Then**: the PUT and the DELETE each answer `403` with `error.code` `PERMISSION_DENIED`; the final read shows `bk-2001` still with `status` `confirmed` and its `updated_at` unchanged.
Traces: SC-19 (BOOK-005 AC-10); contract (§3.8, §2.2 check order 403 before 404)
Check: fetch_url

## Cancelling

**Scenario**: "Cancel" on a confirmed booking three days away asks the question with two buttons
**Given**: F1; Linh is signed in; the clock reads 2026-12-16T10:00:00+07:00; `bk-2001` is `confirmed` and 2026-12-19 10:00 is three days away
**When**: she presses "Cancel" on the card of `bk-2001`
**Then**: the question reads "Cancel Signature Lotus Facial, <date> <time>?" with the date and time of `bk-2001` as the card shows them; the question has the buttons "Keep it" and "Cancel booking".
Traces: SC-20 (BOOK-005 AC-1)
Check: interact_page (press "Cancel", read the question and the two button labels)

**Scenario**: "Keep it" closes the question and changes nothing
**Given**: the question of `bk-2001` is open (as in the previous case)
**When**: she presses "Keep it"
**Then**: the question is no longer shown; the card of `bk-2001` is still in "Coming up" with its "Cancel" button; `GET /v1/bookings/bk-2001` answers `200` with `status` `confirmed` and the `updated_at` it had before.
Traces: SC-21 (BOOK-005 AC-3)
Check: interact_page (press "Keep it", read the card); fetch_url (`GET /v1/bookings/bk-2001`)

**Scenario**: "Cancel booking" moves the booking from "Coming up" to "Earlier visits" as Cancelled
**Given**: F1; Linh is signed in; the question of `bk-2001` is open
**When**: she presses "Cancel booking"
**Then**: the "Coming up" count reads 1 and only `bk-2002` is a card; "Earlier visits" holds a row for `bk-2001` reading "Cancelled"; `GET /v1/bookings/bk-2001` answers `200` with `status` `cancelled`.
Traces: SC-22 (BOOK-005 AC-1)
Check: interact_page (press "Cancel booking", read the counts and the row); fetch_url (`GET /v1/bookings/bk-2001`)

**Scenario**: After a cancel the time is free in the next availability read
**Given**: `bk-2001` (Lan Anh, 2026-12-19 10:00–11:00, 60 min) has been cancelled by Linh as in the previous case
**When**: the availability read is requested for Lan Anh, 60 minutes, on 2026-12-19 (the read defined by "Make a booking", services §3.9)
**Then**: the 10:00 start of Lan Anh on 2026-12-19 is reported free, not taken.
Traces: SC-23 (BOOK-005 AC-2)
Check: fetch_url

**Scenario**: Cancelling the last upcoming booking shows the empty panel
**Given**: Dan (`dan@example.com`) has one upcoming `confirmed` booking `bk-4001` for 2026-12-19 10:00 and no earlier booking; the clock reads 2026-12-16T10:00:00+07:00; Dan is signed in
**When**: he presses "Cancel" on `bk-4001`, then "Cancel booking"
**Then**: "Coming up" is no longer shown as a list; the panel reads "Nothing booked yet." with "Pick a treatment, a therapist and a time. It takes about two minutes." and a "Book a treatment" button; `bk-4001` is a row in "Earlier visits" reading "Cancelled".
Traces: SC-24 (BOOK-005 AC-12, BOOK-006 AC-5)
Check: interact_page

**Scenario**: A pending (Waiting) booking three days away can be cancelled
**Given**: F1; Linh is signed in; the clock reads 2026-12-16T10:00:00+07:00; `bk-2002` is `pending` for 2026-12-20 15:00
**When**: she presses "Cancel" on the card of `bk-2002`, then "Cancel booking"
**Then**: `bk-2002` leaves "Coming up" and is a row in "Earlier visits" reading "Cancelled"; `GET /v1/bookings/bk-2002` answers `200` with `status` `cancelled`.
Traces: SC-25 (BOOK-005 AC-6)
Check: interact_page (press both buttons, read the row); fetch_url (`GET /v1/bookings/bk-2002`)

**Scenario**: A booking exactly `cancel_hours` away is accepted
**Given**: the setting `cancel_hours` is 4; the clock reads 2026-12-19T06:00:00+07:00; `bk-4002` is `confirmed` for Linh starting 2026-12-19 10:00 (exactly 4 hours away)
**When**: `POST /v1/bookings/bk-4002/cancel` is requested with Linh's cookie and no body
**Then**: the answer is `200` and the record has `status` `cancelled`.
Traces: SC-26 (BOOK-005 AC-4); contract (§3.7, cut-off "exactly at the cut-off is allowed")
Check: fetch_url

**Scenario**: A booking 3 h 59 min away shows the too-late line, no Cancel button, and the endpoint refuses
**Given**: `cancel_hours` is 4; the clock reads 2026-12-19T06:01:00+07:00; `bk-2001` (confirmed, starts 10:00) is 3 h 59 min away; Linh is signed in
**When**: she opens `/account`; then `POST /v1/bookings/bk-2001/cancel` is requested with her cookie and no body
**Then**: the card of `bk-2001` has no "Cancel" button and shows "It is too late to cancel online. Please call 0905 123 456"; the POST answers `409` with `error.code` `CONFLICT` and `details` holding code `CUTOFF_PASSED`; `bk-2001` stays `confirmed`.
Traces: SC-27 (BOOK-005 AC-5); contract (§3.7 CUTOFF_PASSED)
Check: render_url (the card text and absence of the button); fetch_url (the POST)

**Scenario**: After the owner raises `cancel_hours` to 24, a booking 10 hours away shows the too-late line without a restart
**Given**: the clock reads 2026-12-19T00:00:00+07:00; `bk-2001` is `confirmed` and starts 10:00 (10 hours away); the owner (F3) signs in and changes the settings record `spa` with `PUT /v1/settings/spa` to `cancel_hours` 24 (rest of the record as it is); the backend was not restarted
**When**: Linh opens `/account`; then `POST /v1/bookings/bk-2001/cancel` is requested with her cookie
**Then**: the card of `bk-2001` has no "Cancel" button and shows "It is too late to cancel online. Please call 0905 123 456"; the POST answers `409` with code `CUTOFF_PASSED`. Afterwards the owner sets `cancel_hours` back to 4.
Traces: SC-28 (BOOK-005 AC-11); contract (§3.7 "cancel_hours is read at the request")
Check: render_url (the card); fetch_url (the POST and the PUT of the setting)

**Scenario**: A cancel refused for the cut-off refreshes the booking and shows the too-late line, without a broken state
**Given**: the clock reads 2026-12-19T00:00:00+07:00; `cancel_hours` is 4 when Linh opens `/account`, so `bk-2001` (10 hours away) shows a "Cancel" button; the page is left open; then the owner sets `cancel_hours` to 24 with `PUT /v1/settings/spa`
**When**: Linh presses "Cancel" on `bk-2001`, then "Cancel booking"
**Then**: the server answers `409` `CUTOFF_PASSED`; the page refreshes the card of `bk-2001` (through `GET /v1/bookings/bk-2001`) and shows "It is too late to cancel online. Please call 0905 123 456" in place of the "Cancel" button; no error state stays on the page and `bk-2001` remains in "Coming up" as `confirmed`. Afterwards the owner sets `cancel_hours` back to 4.
Traces: SC-29 (BOOK-005 AC-5)
Check: interact_page (press both buttons, read the card and the line)

**Scenario**: Cancelling a cancelled, completed or no-show booking is refused and changes nothing
**Given**: F1 (`bk-2003` completed, `bk-2004` cancelled, `bk-2005` no_show), all of Linh's
**When**: `POST /v1/bookings/bk-2003/cancel`, `POST /v1/bookings/bk-2004/cancel` and `POST /v1/bookings/bk-2005/cancel` are each requested with Linh's cookie and no body
**Then**: each answers `409` with `error.code` `CONFLICT` and detail code `NOT_LIVE`; each record keeps its status (`completed`, `cancelled`, `no_show`) and its `updated_at`.
Traces: SC-30 (BOOK-005 AC-7); contract (§3.7 NOT_LIVE)
Check: fetch_url

**Scenario**: Customer B cannot cancel customer A's booking
**Given**: F1 and F2 exist; Minh's cookie is held by the tester; `bk-2001` belongs to Linh and is `confirmed`
**When**: `POST /v1/bookings/bk-2001/cancel` is requested with Minh's cookie; then `POST /v1/bookings/bk-9999/cancel` (unknown id) with Minh's cookie
**Then**: both answer `404` with `error.code` `NOT_FOUND`, and the two bodies are identical apart from `error.request_id`; `GET /v1/bookings/bk-2001` with Linh's cookie still shows `status` `confirmed`.
Traces: SC-31 (BOOK-005 AC-8); contract (§3.7 NOT_FOUND identical answers)
Check: fetch_url

**Scenario**: Cancel without a session answers 401
**Given**: F1; no cookie is sent; `bk-2001` is `confirmed`
**When**: `POST /v1/bookings/bk-2001/cancel` is requested with no cookie
**Then**: the answer is `401` with `error.code` `UNAUTHENTICATED`; `bk-2001` stays `confirmed`.
Traces: SC-32 (BOOK-005 AC-9)
Check: fetch_url

**Scenario**: An admin session on the cancel endpoint answers 403
**Given**: F1; the owner/admin (F3) is signed in; `bk-2001` is `confirmed` and upcoming
**When**: `POST /v1/bookings/bk-2001/cancel` is requested with the admin's cookie and no body
**Then**: the answer is `403` with `error.code` `PERMISSION_DENIED`; `bk-2001` stays `confirmed` and its `updated_at` is unchanged.
Traces: SC-33 (BOOK-005 rule 6); contract (§3.7 PERMISSION_DENIED)
Check: fetch_url

**Scenario**: The cancel endpoint refuses a request body with 400 and changes nothing
**Given**: F1; Linh's cookie is held by the tester; `bk-2001` is `confirmed`
**When**: `POST /v1/bookings/bk-2001/cancel` is requested with the body `{"status":"confirmed"}` and `Content-Type: application/json`; then with the body `{}` and the same content type
**Then**: each answers `400` with `error.code` `MALFORMED_REQUEST`; `GET /v1/bookings/bk-2001` afterwards shows `status` `confirmed` and the `updated_at` it had before.
Traces: SC-34 (BOOK-005 rule 3); contract (§3.7 body is 400, §2.5 "a body that must carry no body")
Check: fetch_url

**Scenario**: A cancel with no body changes only the status and the update time
**Given**: F1; `bk-2001` is `confirmed`, 10:00 on 2026-12-19 and more than four hours away (clock 2026-12-16T10:00:00+07:00); Linh's cookie is held by the tester; the record of `bk-2001` is read and kept
**When**: `POST /v1/bookings/bk-2001/cancel` is requested with Linh's cookie and no body; then `GET /v1/bookings/bk-2001` is requested
**Then**: the POST answers `200` with the booking record; `status` is `cancelled` and `updated_at` is a new RFC 3339 instant with the `+07:00` offset; every other field (reference, customer, treatment, therapist, date, start, end, minutes, price, note, placed_at) equals the kept record.
Traces: SC-34 (BOOK-005 rule 3); contract (§3.7 success response)
Check: fetch_url

**Scenario**: The server cannot be reached while cancelling; nothing changes and the question stays open
**Given**: F1; the account page is open with the question of `bk-2001` open; the database is taken away with `set_db_available` (off) while the backend keeps running
**When**: Linh presses "Cancel booking"
**Then**: the cancel request answers `503` with `error.code` `UNAVAILABLE`; the question stays open and an error line shows under it; `bk-2001` stays in "Coming up" as a card with a "Cancel" button. After the case the database is put back with `set_db_available` (on) and `GET /v1/bookings/bk-2001` shows `status` `confirmed`.
Traces: SC-35 (BOOK-005 failure table); contract (§2.3 UNAVAILABLE for a refused dependency)
Check: interact_page (press "Cancel booking", read the question and the card); fetch_url (`GET /v1/bookings/bk-2001` after restore)

**Scenario**: A second cancel of the same booking is refused after the first one succeeded
**Given**: F1; `bk-2001` is `confirmed`, Linh's cookie is held by the tester
**When**: `POST /v1/bookings/bk-2001/cancel` is requested, and then the same request is sent a second time
**Then**: the first answers `200` with `status` `cancelled`; the second answers `409` with `error.code` `CONFLICT` and detail code `NOT_LIVE`; the record is cancelled once and its `updated_at` is that of the first answer.
Traces: SC-36 (BOOK-005 rule 1); contract (§2.6 replay)
Check: fetch_url

**Scenario**: While the cancel request runs, "Cancel booking" is disabled
**Given**: the question of `bk-2001` is open on `/account` for Linh
**When**: she presses "Cancel booking"
**Then**: immediately after the press the "Cancel booking" button is disabled, so a second press sends nothing.
Traces: SC-37 (BOOK-005 AC-1)
Check: interact_page (press "Cancel booking", read the button's disabled state at once)

## Contract cases

**Scenario**: The list answers the collection envelope, scoped to the caller, with no store
**Given**: F1; Linh's cookie is held by the tester
**When**: `GET /v1/bookings` is requested with Linh's cookie
**Then**: the answer is `200` with `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`, and a body holding `items` (her five bookings), `total` 5, `page` 1 and `limit` 12.
Traces: contract (GET /v1/bookings, §2.4 envelope, §2.1 Cache-Control)
Check: fetch_url

**Scenario**: An unknown query name on the list is refused with 422
**Given**: F1; Linh's cookie is held by the tester
**When**: `GET /v1/bookings?nonsense=1` is requested with Linh's cookie
**Then**: the answer is `422` with `error.code` `VALIDATION_FAILED` and `details` holding `field` `nonsense` with code `UNKNOWN_FIELD`; no items are returned.
Traces: contract (§3.5.1 "Any other parameter name is 422 VALIDATION_FAILED, detail UNKNOWN_FIELD"; §2.5)
Check: fetch_url

**Scenario**: The cancel success answer is the booking record with the new status
**Given**: F1; `bk-2001` is `confirmed` and more than four hours away; Linh's cookie is held by the tester
**When**: `POST /v1/bookings/bk-2001/cancel` is requested with no body
**Then**: the answer is `200` and its body is the booking record of `bk-2001` with `status` `cancelled`, the `updated_at` of the change, and the same `id`, `reference` and `start` as before.
Traces: contract (POST /v1/bookings/{id}/cancel, §3.7 success response)
Check: fetch_url

## Not checked here

- **Two truly simultaneous cancels** (part of SC-36): the single sequential replay above checks the state rule; the race itself needs two requests sent at one moment, which no instrument in this pipeline sends. Reason: no concurrent-request instrument.
- **`/booking/<id>` page layout and the confirmation content** — built by "Make a booking: bookings, free times and confirmation" (BOOK-004). This story checks only the address `View` opens (SC-8) and the endpoint `GET /v1/bookings/{id}` (SC-17).
- **The availability read used in SC-23** — built by "Make a booking" (BOOK-003, services §3.9). If it is not live when this story is verified, SC-23 is UNVERIFIED with that reason.
- **Admin list, status changes and deletes of bookings** — "Site data from the database" (DATA-004, DATA-009).
- **Owner's settings screen** — the settings record is changed through `PUT /v1/settings/spa` only in SC-28 and SC-29; the admin screen belongs to the data story.
- **Confirmation or cancellation email** — AFTER LAUNCH; no case.
- **Layout at the narrow widths** (cards, table at phone width) — `test_design_ui` walks the route at the five sizes; no case here.

## Ambiguities found in the requirements

1. **Welcome name.** `docs/booking/SRS.md` §4.2 Behaviour 1 says "Welcome back, <first name>.", but its parenthesis and AC-1, and the story's SC-1, say the last word of the name. The cases follow the story and AC-1 ("Welcome back, Trần."). The PM should confirm which the owner wants; a Vietnamese name makes the two differ.
2. **Error line after a failed cancel** (SC-35). The story asks for "an error line" but gives no words, and `content.json` has no key for it. The case checks that a visible error line appears under the question and that nothing changes; the exact words are to be checked once the UI step adds the key.
3. **Too-late line.** `content.json` key `pages.account.too_late` reads "It is too late to cancel online. Please call", followed by the phone `contact.phone` "0905 123 456". The cases quote the joined line.
4. **Timing of SC-37.** The disabled state is read right after the press; if the cancel is answered before the read, the case cannot observe the disabled state and will report UNVERIFIED rather than fail.

## Coverage — criteria walked back against the story

| Criterion | Case |
|---|---|
| SC-1 | Customer reads her own coming-up and earlier bookings |
| SC-2 | Another customer's bookings never appear on the page |
| SC-3 | Bookings list ignores an email filter aimed at another customer |
| SC-4 | Guest is sent to sign-in; list answers 401 |
| SC-5 | Pressing "Sign out" ends the session |
| SC-6 | A pending future booking is under "Coming up" with "Cancel" |
| SC-7 | Coming-up cards sorted soonest first, card parts shown |
| SC-8 | "View" opens `/booking/<id>` |
| SC-9 | Booking from yesterday is under "Earlier visits" |
| SC-10 | Confirmed and pending past bookings read Confirmed and Waiting |
| SC-11 | No-show, completed and cancelled read Missed, Completed, Cancelled |
| SC-12 | "Earlier visits" table, five columns, newest first, Therapist from 768px |
| SC-13 | No "Earlier visits" without an earlier booking |
| SC-14 | 130 bookings reachable through the paged list |
| SC-15 | "Book again" shows up to four treatment cards |
| SC-16 | Empty panel and "Book a treatment" to `/book` |
| SC-17 | Own booking 200; another's and unknown 404, identical bodies |
| SC-18 | Other account's rows never returned for any query |
| SC-19 | Customer PUT and DELETE refused with 403 |
| SC-20 | "Cancel" asks "Cancel <treatment>, <date> <time>?" with two buttons |
| SC-21 | "Keep it" changes nothing |
| SC-22 | "Cancel booking" moves the booking to Earlier visits as Cancelled |
| SC-23 | Time free in the next availability read after cancel |
| SC-24 | Cancelling the last upcoming booking shows the empty panel |
| SC-25 | A pending booking three days away can be cancelled |
| SC-26 | Booking exactly `cancel_hours` away is accepted |
| SC-27 | 3 h 59 min away: no button, too-late line, 409 CUTOFF_PASSED |
| SC-28 | Owner raises cut-off to 24; too-late line with no restart |
| SC-29 | Refused cancel refreshes the card and shows the too-late line |
| SC-30 | Cancelled, completed, no-show refused 409 NOT_LIVE |
| SC-31 | Customer B cancelling A's booking gets 404, unchanged |
| SC-32 | Cancel without a session answers 401 |
| SC-33 | Admin session on cancel answers 403 |
| SC-34 | Cancel takes no body; body refused 400; only status and updated_at change |
| SC-35 | Server unreachable while cancelling: question stays open with an error line |
| SC-36 | Second cancel of the same booking answers 409 (sequential; race not checked here) |
| SC-37 | "Cancel booking" disabled while the request runs |

Count: 37 of 37 acceptance criteria have at least one case. Scenarios in this file: 16 reading cases (SC-1 to SC-16), 3 record-access cases (SC-17 to SC-19), 19 cancelling cases (SC-20 to SC-37, SC-34 has two), and 3 contract cases (list envelope, unknown query name, cancel success shape) = 41 scenarios.
