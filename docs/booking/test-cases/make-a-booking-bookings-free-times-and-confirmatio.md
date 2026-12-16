# Test cases — Make a booking: bookings, free times and confirmation

Module: `booking` · Plan item 5 · Story: `docs/booking/stories/make-a-booking-bookings-free-times-and-confirmatio.md`
Requirements: BOOK-001, BOOK-002, BOOK-003, BOOK-004 (`docs/booking/SRS.md` §4.1) · Contract: `docs/architecture/services.md` §2.3, §2.5, §3.5.4, §3.6, §3.8, §3.9

Criteria covered: SC-1 … SC-37 (the story plan's list). Every case names the criterion it traces to; a `contract (…)` trace marks a case the service contract demands.

Risk level: **high**. The item writes money-bearing records (price, reference, status), enforces a no-clash rule under concurrency, and has a customer-only write with a rate limit and three roles (visitor, customer, owner/admin). Cases are written in proportion to that risk.

## Conventions for this file

- **Clock.** Unless a case's `Given` names another moment, the business's clock reads `2026-12-16T08:00:00+07:00` (a Wednesday). Every case that depends on "today" names its moment.
- **State.** Each case starts from the fixture below plus what its `Given` adds. The tester restores the fixture between cases, so a booking one case creates is not present in the next.
- **Requests.** Every write sends `Content-Type: application/json` unless the case says otherwise. Customer sessions are obtained by `POST /v1/auth/sign-in` with `door: CUSTOMER`; the owner's by `door: OWNER`.
- **Ids.** Records are created in the order given, so the first booking after the seed is `bk-1001` / `ST-1001`.
- **Prices.** Stated in the fixture as whole VND. Cases compare against the treatment's stored price read from `GET /v1/treatments/{id}`, so a change to the seed does not change the expectation.

## Fixture

Arranged with `set_db_state` (or by the seed) before each case, unless the case's `Given` changes it.

**F1 — settings (id `spa`):** `open` 09:00, `close` 21:00, `slot_step` 30, `buffer_minutes` 15, `lead_minutes` 0, `days_ahead` 30, `cancel_hours` 4, `auto_confirm` true.

**F2 — treatments:**
- `signature-lotus-facial` — category facial, `live`, `minutes` 60, `price` 650000, `minutes_long` 90, `price_long` 850000.
- `herbal-body-massage` — category body, `live`, `minutes` 60, `price` 700000, `minutes_long` 0 (offers 60 only).
- `draft-facial` — category facial, `draft`, `minutes` 60, `price` 500000.

**F3 — therapists:**
- `lan-anh` — gives facial and body; `live`; works mon–sat; shift 09:00–21:00; `days_off` `["2026-12-24"]`.
- `minh-thu` — gives body; `live`; works mon–sun; shift 13:00–21:00; `days_off` `[]`.
- `bich-ngoc` — gives facial only; `live`; works mon–sun; shift 09:00–21:00; `days_off` `[]`.
- `hoang-yen` — gives facial only; `live`; works mon–sun; shift 09:00–17:00; `days_off` `["2026-12-18"]`.
- `an-nhien` — gives facial and body; `away`; works mon–sun; shift 09:00–21:00; `days_off` `[]`.

**F4 — accounts:**
- Customer A: the seeded account from `CUSTOMER_EMAIL` / `CUSTOMER_PASSWORD`, name `Linh Trần`.
- Customer B: registered by the tester with `POST /v1/auth/register` — name `Quang Nguyen`, email `quang@example.com`.
- Owner: the seeded admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, signed in with `door: OWNER`.

**F5 — bookings:** none (empty table) unless a `Given` says otherwise.

**B1 — the booking used as "a booked time":** `bk-1001` / `ST-1001`, customer A, `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18` 14:00–15:00, status `confirmed`, price 650000, `placed_at` 2026-12-15T18:00:00+07:00, name `Linh Trần`, phone `0905 000 000`, note `allergic`.

## Ambiguity found in the requirements

- **Unknown field status.** `docs/booking/SRS.md` BOOK-001 point 8 and its "Invalid input" row say an unknown field on `POST /v1/bookings` is `422`. `docs/architecture/services.md` §2.5 and §3.6 give a fixed-shape body `400 MALFORMED_REQUEST` with `UNKNOWN_FIELD`, and §7 records this as an open question for the PM. These cases expect **400**, the contract's rule, and the SRS line is left unresolved for the PM to confirm.
- **Declared-and-ignored fields.** `status`, `price`, `email`, `reference` (and `id`, `end`, `placed_at`, `updated_at`, `_source`) are accepted and discarded by the contract (§2.5), so they are **not** a 400. Only a name the contract does not define is refused.

## Not checked here

- **Customer's own bookings list and cancelling** (`GET /v1/bookings` as a customer, `POST /v1/bookings/{id}/cancel`, BOOK-005 and BOOK-006): story 6 "Your account". The by-id read here is this story's; the list-of-own rows and the cut-off are story 6's.
- **"This week" schedule page** (BOOK-007): story 7. It only reads the availability endpoint built here.
- **Sign-in and registration pages**: stories 3 and 4. They appear here only as setup (sessions and the `next=` return). The return address this story builds is checked in the case that names it.
- **Confirmation email and online payment**: drawn inside `<AfterLaunch>` and not built (AFTER LAUNCH). Nothing here expects an email or a payment.
- **Changing a booking's time online**: not in scope.
- **Owner's management area for bookings** (DATA-009 screens): the data story. The API behaviour the screens rely on (admin list, `PUT`, `DELETE`) is covered here by contract cases.
- **Concurrency under real load beyond two requests**: out of this item's acceptance; SC-8 is checked with two requests in parallel.

## Cases

### Confirming a booking (BOOK-001)

**Scenario**: A signed-in customer's confirmed 60-minute booking is saved with the server's values
**Given**: fixture F1–F4; customer A signed in with a session cookie; F5 (no bookings); the business's clock reads 2026-12-16T08:00:00+07:00
**When**: customer A sends `POST /v1/bookings` with `{"treatment":"signature-lotus-facial","minutes":60,"therapist":"lan-anh","date":"2026-12-18","start":"14:00","customer":"Linh Trần","phone":"0905 000 000"}`
**Then**: `201`, `Location: /v1/bookings/bk-1001`; the body has `id` `bk-1001`, `reference` `ST-1001`, `status` `confirmed`, `start` `14:00`, `end` `15:00`, `minutes` 60, `price` equal to the `price` of `signature-lotus-facial` (650000), `email` equal to customer A's account email in lower case, and `placed_at` an RFC 3339 instant with `+07:00`
Traces: SC-1 (BOOK-001 AC-1)
Check: fetch_url

**Scenario**: The browser opens the saved booking after confirming
**Given**: fixture F1–F4; customer A signed in through the page; F5; the clock as above
**When**: customer A opens `/book?treatment=signature-lotus-facial&minutes=60&therapist=lan-anh&date=2026-12-18&time=14:00`, types `Linh Trần` into "Your name", types `0905 000 000` into "Phone number", and clicks "Confirm booking"
**Then**: the browser path becomes `/booking/bk-1001`; the page shows `ST-1001` and `15:00` and the headline "You are booked."
Traces: SC-1 (BOOK-001 AC-1, rule 1)
Check: interact_page

**Scenario**: A booking made while auto-confirm is off is saved as waiting
**Given**: fixture F2–F4 with `settings.auto_confirm` set to false; customer A signed in; F5; the clock as above
**When**: customer A sends the same request body as the first confirming case
**Then**: `201`; `status` is `pending` (the page reads "Waiting for us"); `reference` `ST-1001`
Traces: SC-2 (BOOK-001 AC-2)
Check: fetch_url

**Scenario**: The confirmation page of a waiting booking reads "We have your request."
**Given**: as the waiting case above, and the booking `bk-1001` saved as `pending` by customer A
**When**: customer A opens `/booking/bk-1001`
**Then**: the visible text contains "We have your request." and "Requested", "Confirmed", "Your visit" and "Paid at the spa" as the four step labels
Traces: SC-2 (BOOK-004 AC-2)
Check: render_url

**Scenario**: Server-owned fields sent by the client are ignored and the server's values are stored
**Given**: fixture F1–F4; customer A signed in; F5; the clock as above
**When**: customer A sends the request body of the first confirming case plus `"status":"completed"`, `"price":1`, `"email":"x@y.z"` and `"reference":"ST-1"`
**Then**: `201`; the stored booking has `status` `confirmed`, `price` 650000 (not 1), `email` equal to customer A's account email (not `x@y.z`), and `reference` `ST-1001` (not `ST-1`); the response carries no 400 or 422
Traces: SC-3 (BOOK-001 AC-3); contract (POST /v1/bookings, §2.5 declared-and-ignored)
Check: fetch_url

**Scenario**: A guest on the Book page sees "Sign in to confirm" and the sign-in line
**Given**: fixture F1–F4; no session; the visitor opens `/book?treatment=signature-lotus-facial&minutes=60&therapist=lan-anh&date=2026-12-18&time=14:00`
**When**: the page is read
**Then**: the button reads "Sign in to confirm"; the visible text contains "You sign in to confirm, so the booking is kept in your account and you can cancel it there. Your choices are kept while you do."; the page offers the links "Sign in" and "Create an account"
Traces: SC-4 (BOOK-001 AC-4)
Check: render_url

**Scenario**: "Sign in to confirm" opens sign-in with the Book address and every choice
**Given**: as the guest case above
**When**: the visitor clicks "Sign in to confirm"
**Then**: the browser path is `/sign-in` and its `next` parameter is `/book?treatment=signature-lotus-facial&minutes=60&therapist=lan-anh&date=2026-12-18&time=14:00`
Traces: SC-4 (BOOK-001 AC-4, rule 2)
Check: interact_page

**Scenario**: After signing in from that button the guest returns to the same Book page with the choices kept
**Given**: the guest is on `/sign-in?next=/book?treatment=signature-lotus-facial&minutes=60&therapist=lan-anh&date=2026-12-18&time=14:00` (the sign-in page is story 4's; this story's part is the return address); customer A's account exists
**When**: the guest types customer A's email and password and submits the sign-in form
**Then**: the browser lands on `/book` with the same treatment, therapist, day and time chosen: step 01 names "Signature Lotus Facial", step 02 names "Lan Anh", step 03 shows "2026-12-18 · 14:00"
Traces: SC-5 (BOOK-001 AC-5)
Check: interact_page

**Scenario**: Refused choices return 409 with the reason, and nothing is saved in the refused cases
**Given**: F1–F4; F5 except B1 (`bk-1001`, the booking for `lan-anh` on `2026-12-18` 14:00–15:00); customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `15:00`; then start `13:00`; then start `15:10`
**Then**: `15:00` → `409`, `error.code` `CONFLICT`, `details[0].code` `TIME_TAKEN`; `13:00` → `409`, `TIME_TAKEN`; `15:10` → `409`, `details[0].code` `NOT_A_START_TIME`; after the three requests the table still holds only `bk-1001`
Traces: SC-6 (BOOK-001 AC-6, AC-7, AC-7a)
Check: fetch_url

**Scenario**: The same therapist's times that leave the 15-minute gap are accepted
**Given**: F1–F4; F5 except B1; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `15:30`; then start `12:30`
**Then**: each answers `201` with `status` `confirmed`; the bookings end at `16:30` and `13:30`
Traces: SC-6 (BOOK-001 AC-6, AC-7)
Check: fetch_url

**Scenario**: A time held by a cancelled booking is accepted
**Given**: F1–F4; customer A signed in; B1 with its status set to `cancelled`; the clock as above
**When**: customer B signed in (Customer B, F4) sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `14:00`
**Then**: `201`; `status` `confirmed`; `reference` `ST-1002` (the next after `ST-1001`)
Traces: SC-7 (BOOK-001 AC-8)
Check: fetch_url

**Scenario**: Two simultaneous requests for one therapist and time save exactly one booking
**Given**: F1–F4; F5; customer A and customer B both signed in with their own session cookies; the clock as above
**When**: customer A's and customer B's `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `14:00` are sent at the same moment (the tester fires both in parallel)
**Then**: one response is `201` and the other is `409` with `details[0].code` `TIME_TAKEN`; the bookings table holds exactly one booking for `lan-anh` on `2026-12-18` at `14:00`. If the instrument cannot send the two requests in parallel, the case is UNVERIFIED and the reason is recorded; a sequential pair does not stand in for it.
Traces: SC-8 (BOOK-001 AC-9)
Check: fetch_url

**Scenario**: Starts outside opening hours or beyond the therapist's shift are refused
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `21:30`; then for `hoang-yen`, `signature-lotus-facial`, 90 minutes, `2026-12-19`, start `16:00`
**Then**: `21:30` → `409`, `details[0].code` `OUTSIDE_HOURS`; `hoang-yen` 16:00 for 90 minutes (her shift ends 17:00) → `409`, `details[0].code` `OUTSIDE_SHIFT`
Traces: SC-9 (BOOK-001 AC-10, AC-11)
Check: fetch_url

**Scenario**: A booking that ends exactly at closing or at the end of the shift is accepted
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `20:00`; then for `hoang-yen`, `signature-lotus-facial`, 90 minutes, `2026-12-19`, start `15:30`
**Then**: `20:00` 60-minute booking → `201`, `end` `21:00`; `hoang-yen` 15:30 for 90 minutes → `201`, `end` `17:00`
Traces: SC-9 (BOOK-001 AC-10, AC-11; boundary)
Check: fetch_url

**Scenario**: A therapist's day off and a weekday she does not work are refused
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-24`, start `14:00` (her day off); then for `lan-anh` on `2026-12-20` (a Sunday), start `14:00`
**Then**: `2026-12-24` → `409`, `details[0].code` `DAY_OFF`; `2026-12-20` → `409`, `details[0].code` `NOT_WORKING_DAY`
Traces: SC-10 (BOOK-001 AC-12, AC-14)
Check: fetch_url

**Scenario**: A therapist set to "Away" cannot be booked
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `an-nhien`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `14:00`
**Then**: `409`, `details[0].code` `THERAPIST_AWAY`; the table is still empty
Traces: SC-10 (BOOK-001 AC-13)
Check: fetch_url

**Scenario**: The lead time refuses an earlier start today and accepts one exactly lead-time away
**Given**: F1–F4 with `settings.lead_minutes` 120; F5; customer A signed in; the business's clock reads `2026-12-16T10:00:00+07:00`
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-16`, start `11:00`; then start `12:00`
**Then**: `11:00` → `409`, `details[0].code` `TOO_SOON`; `12:00` → `201`, `status` `confirmed`
Traces: SC-11 (BOOK-001 AC-15)
Check: fetch_url

**Scenario**: The days-ahead limit refuses a day 31 days away and accepts one exactly 30 days away
**Given**: F1–F4 with `settings.days_ahead` 30; F5; customer A signed in; the business's clock reads `2026-12-16T08:00:00+07:00`
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2027-01-16`, start `14:00` (31 days away); then for `2027-01-15`, start `14:00` (30 days away)
**Then**: `2027-01-16` → `409`, `details[0].code` `TOO_FAR`; `2027-01-15` → `201`
Traces: SC-11 (BOOK-001 AC-16)
Check: fetch_url

**Scenario**: A length the treatment does not offer is refused
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `minh-thu`, `herbal-body-massage` (offers 60 only), 90 minutes, `2026-12-18`, start `14:00`
**Then**: `409`, `details[0].code` `LENGTH_NOT_OFFERED`
Traces: SC-12 (BOOK-001 AC-17)
Check: fetch_url

**Scenario**: A therapist who does not give that kind of care is refused
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `bich-ngoc` (facial only), `herbal-body-massage` (body), 60 minutes, `2026-12-18`, start `14:00`
**Then**: `409`, `details[0].code` `THERAPIST_UNQUALIFIED`
Traces: SC-12 (BOOK-001 AC-18)
Check: fetch_url

**Scenario**: A draft treatment is refused with 422
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `draft-facial`, 60 minutes, `2026-12-18`, start `14:00`
**Then**: `422`, `error.code` `VALIDATION_FAILED`, `details` containing `field` `treatment` and `code` `TREATMENT_NOT_BOOKABLE`; nothing is saved
Traces: SC-13 (BOOK-001 AC-19)
Check: fetch_url

**Scenario**: A request with no session is refused with 401 and nothing is saved
**Given**: F1–F4; F5; no session cookie; the clock as above
**When**: a guest sends a valid `POST /v1/bookings` body (as in the first confirming case)
**Then**: `401`, `error.code` `UNAUTHENTICATED`; the bookings table is still empty
Traces: SC-14 (BOOK-001 AC-20)
Check: fetch_url

**Scenario**: The owner's session is refused with 403 and nothing is saved
**Given**: F1–F4; F5; the owner signed in with `door: OWNER`; the clock as above
**When**: the owner sends a valid, free `POST /v1/bookings` body for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `14:00`
**Then**: `403`, `error.code` `PERMISSION_DENIED`; the bookings table is still empty
Traces: SC-14 (BOOK-001 AC-25)
Check: fetch_url

**Scenario**: A time taken while the page was open shows the "taken" message and keeps the choices
**Given**: customer A signed in on `/book?treatment=signature-lotus-facial&minutes=60&therapist=lan-anh&date=2026-12-18&time=14:00`, with the name `Linh Trần` and the phone `0905 000 000` typed and the 14:00 time showing free; after the page loaded, a confirmed booking for `lan-anh` at `2026-12-18` 14:00 was saved by another guest (set_db_state, not through this page)
**When**: customer A clicks "Confirm booking"
**Then**: the tile shows "Somebody has just taken that time. Please choose another."; the page stays on `/book`; the name and phone fields still hold `Linh Trần` and `0905 000 000`; the day `2026-12-18` stays chosen; the 14:00 time reads struck through; the bookings table holds only the other guest's booking (nothing from this page is saved)
Traces: SC-15 (BOOK-001 AC-21)
Check: interact_page

**Scenario**: An empty name or phone disables "Confirm booking" and shows the line that says why
**Given**: customer A signed in on `/book` with a treatment, therapist, day and time chosen; the name field empty; the phone field holds `0905 000 000`
**When**: the page is read; then the name is left empty and the phone field is cleared
**Then**: with the name empty, the button "Confirm booking" is disabled and the visible text "Add your name and phone number to confirm." is shown; with the phone also empty the button is still disabled and the same line is shown
Traces: SC-16 (BOOK-001 AC-22)
Check: interact_page

**Scenario**: While saving, the button reads "Booking…" and is disabled
**Given**: customer A signed in on `/book` with every field filled for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18` 14:00
**When**: customer A clicks "Confirm booking" and the button's state is read straight after the click, before the response arrives
**Then**: the button reads "Booking…" and is disabled; once the response arrives exactly one booking is in the table
Traces: SC-16 (BOOK-001 AC-24)
Check: interact_page

**Scenario**: A note of 301 characters is refused with 422 naming `note`
**Given**: F1–F4; F5; customer A signed in; the clock as above
**When**: customer A sends a valid `POST /v1/bookings` body with `"note"` set to a string of 301 characters
**Then**: `422`, `error.code` `VALIDATION_FAILED`, `details` contains `field` `note` and `code` `TOO_LONG`; nothing is saved
Traces: SC-17 (BOOK-001 AC-23)
Check: fetch_url

**Scenario**: The note box on the Book page stops at 300 characters
**Given**: customer A signed in on `/book` with a treatment, therapist, day and time chosen
**When**: customer A types 301 characters into "Anything we should know (optional)"
**Then**: the note field holds exactly 300 characters
Traces: SC-17 (BOOK-001 AC-23)
Check: interact_page

**Scenario**: The owner's Book page disables the button and sends nothing
**Given**: the owner signed in on `/book?treatment=signature-lotus-facial&minutes=60&therapist=lan-anh&date=2026-12-18&time=14:00`; F5
**When**: the page is read; then the disabled button is clicked
**Then**: the button "Confirm booking" is disabled; the visible text "Bookings are made from a customer account. Sign in as a customer to book." is shown; after the click the bookings table is still empty and no `POST /v1/bookings` is made
Traces: SC-18 (BOOK-001 AC-26)
Check: interact_page

**Scenario**: The 21st booking within an hour is refused with 429 and a Retry-After header
**Given**: F1–F4; customer A signed in; 20 bookings for customer A already exist with `placed_at` between `2026-12-16T07:01:00+07:00` and `2026-12-16T07:59:00+07:00` (set_db_state; status `confirmed`; dates `2026-12-30`, therapist `minh-thu`, starts that do not overlap); the clock as above
**When**: customer A sends a valid `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `14:00`
**Then**: `429`, `error.code` `RATE_LIMITED`, a `Retry-After` header with a positive whole number of seconds; the bookings for customer A still number 20
Traces: SC-19 (BOOK-001 AC-27); contract (§2.8)
Check: fetch_url

**Scenario**: The Book page shows the rate-limit line when the 21st booking is refused
**Given**: as the 429 case above; customer A signed in on `/book` with every field filled for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18` 14:00
**When**: customer A clicks "Confirm booking"
**Then**: the tile shows "Too many attempts. Please try again later."; the page stays on `/book`; no new booking is saved
Traces: SC-19 (BOOK-001 AC-27)
Check: interact_page

**Scenario**: The Book page keeps the choices and shows the save-failure line when the database refuses the connection
**Given**: customer A signed in on `/book` with every field filled for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18` 14:00; `set_db_available` takes the database away while the service keeps running
**When**: customer A clicks "Confirm booking"
**Then**: the button returns to "Confirm booking" and is enabled; the tile shows "We could not save your booking. Please try again, or call us."; the name, phone and choices are still on the page; after the database is restored the bookings table is still empty
Traces: SC-20 (BOOK-001 failure: upstream failure)
Check: interact_page

**Scenario**: A save that the database refuses answers 503, and a failed query answers 500, and each saves nothing
**Given**: F1–F4; customer A signed in; the clock as above. First, `set_db_available` takes the database away; then, with the database back, the `bookings` table is renamed by set_db_state so that the insert fails and the table is restored afterwards
**When**: customer A sends a valid `POST /v1/bookings` body in each state
**Then**: with the database refused: `503`, `error.code` `UNAVAILABLE`; with the failed insert: `500`, `error.code` `INTERNAL`, and the response body carries no SQL, table name or stack text; in both states nothing is saved (the bookings table is empty after the restore)
Traces: SC-20 (BOOK-001 failure); contract (§2.3 error catalog)
Check: fetch_url

### Choosing a treatment, a therapist and a time (BOOK-002)

**Scenario**: The Book page groups bookable treatments under their kinds and hides drafts
**Given**: F1–F4; a visitor with no session
**When**: the visitor opens `/book`
**Then**: the treatments are shown as tiles grouped under kind headings, and `signature-lotus-facial` and `herbal-body-massage` appear with their names and prices; `draft-facial` does not appear anywhere on the page
Traces: SC-21 (BOOK-002 AC-1)
Check: render_url

**Scenario**: Steps 02 and 03 say "Choose a treatment first." until a treatment is chosen, then the Length picker offers both lengths
**Given**: a visitor on a fresh `/book` with no choices
**When**: the visitor reads steps 02 and 03; then clicks the tile "Signature Lotus Facial"
**Then**: before the click, step 02 and step 03 each read "Choose a treatment first."; after it, the "Length" picker offers "60 min" and "90 min" each with its price (650000 and 850000), and the step 02 and 03 headings no longer read "Choose a treatment first."
Traces: SC-21 (BOOK-002 AC-2, AC-3)
Check: interact_page

**Scenario**: After a treatment is chosen only "Any available" and the therapists who give that care and take bookings are listed
**Given**: F1–F4; a visitor on `/book` with `signature-lotus-facial` chosen
**When**: the visitor reads step 02
**Then**: the list shows "Any available" and tiles for "Lan Anh", "Bich Ngoc" and "Hoang Yen"; "An Nhien" (away) and "Minh Thu" (gives body, not facial) are not listed
Traces: SC-22 (BOOK-002 AC-4)
Check: interact_page

**Scenario**: With a therapist chosen, only her working days can be chosen
**Given**: F1–F4; a visitor on `/book` with `signature-lotus-facial` and the therapist "Lan Anh" chosen; the clock as above
**When**: the visitor reads step 03's day picker
**Then**: Sunday `2026-12-20` cannot be chosen; the days she works (mon–sat) can be chosen; after a day is chosen, only her start times appear as choices
Traces: SC-22 (BOOK-002 AC-5)
Check: interact_page

**Scenario**: The day picker shows 14 days, then "Show more days" shows all days ahead; a day nobody is free is shown but cannot be chosen
**Given**: F1–F4 with `settings.days_ahead` 30; a visitor on `/book` with `signature-lotus-facial` and the therapist "Hoang Yen" chosen (her day off is `2026-12-18`); the business's clock reads `2026-12-16T08:00:00+07:00`
**When**: the visitor reads the day picker; then clicks "Show more days"
**Then**: the first 14 days `2026-12-16` … `2026-12-29` are shown with "Show more days"; after the click all 31 days through `2027-01-15` are shown; `2026-12-18` is shown but cannot be chosen
Traces: SC-23 (BOOK-002 AC-6, AC-7)
Check: interact_page

**Scenario**: Taken times are struck through, and a therapist with no free day shows the "nobody is free" line
**Given**: F1–F4; B1 (`lan-anh`, `2026-12-18` 14:00); a visitor on `/book` with `signature-lotus-facial`, the therapist "Lan Anh" chosen, the day `2026-12-18` chosen; then the therapist changed to "An Nhien" (away) with the same treatment
**When**: the visitor reads the time list for `2026-12-18` with "Lan Anh"; then reads step 03 with "An Nhien"
**Then**: with "Lan Anh", 14:00 reads struck through and cannot be chosen; with "An Nhien", the visible text "Nobody is free for that in the coming days. Try another therapist." is shown
Traces: SC-23 (BOOK-002 AC-8, AC-9)
Check: interact_page

**Scenario**: The address holds the choices and reopening it shows the same choices
**Given**: a visitor on a fresh `/book`
**When**: the visitor chooses `signature-lotus-facial`, "Lan Anh", the day `2026-12-18` and the time 14:00; then reloads the page
**Then**: the address contains `treatment=signature-lotus-facial`, `therapist=lan-anh`, `date=2026-12-18` and `time=14:00`; after the reload the same four choices are shown
Traces: SC-24 (BOOK-002 AC-10)
Check: interact_page

**Scenario**: A link with therapist, day and time but no treatment keeps the therapist and day, and the time only if it is still free
**Given**: F1–F4; the clock as above; B1 is not present for this case. A visitor opens `/book?therapist=lan-anh&date=2026-12-18&time=10:00` (10:00 free); the visitor then opens the same address with B1 moved to `2026-12-18` 10:00 (set_db_state, so 10:00 is taken), and chooses `signature-lotus-facial`
**When**: the visitor chooses `signature-lotus-facial` after each of the two openings
**Then**: with 10:00 free, "Lan Anh" and `2026-12-18` stay chosen and 10:00 stays chosen; with 10:00 taken, "Lan Anh" and `2026-12-18` stay chosen and no time is chosen
Traces: SC-24 (BOOK-002 AC-16)
Check: interact_page

**Scenario**: With "Any available" and 10:00 free only for Lan Anh, the booking is made for her
**Given**: F1–F4; customer A signed in with the name `Linh Trần` and the phone `0905 000 000` typed; `bich-ngoc` has a confirmed booking at `2026-12-18` 10:00 (set_db_state); `hoang-yen` is off on `2026-12-18`; `an-nhien` is away; the clock as above
**When**: customer A chooses `signature-lotus-facial`, "Any available", the day `2026-12-18` and the time 10:00, and clicks "Confirm booking"
**Then**: before the click the tile shows "Lan Anh" as the therapist; the browser opens `/booking/bk-1001`, which shows the therapist "Lan Anh"
Traces: SC-25 (BOOK-002 AC-11)
Check: interact_page

**Scenario**: The empty booking tile shows its fixed words and the aside
**Given**: a visitor on a fresh `/book` with nothing chosen
**When**: the page and its tile are read
**Then**: the visible text contains "Your booking will appear here as you choose.", "Pay at the spa, after your treatment.", "Nothing is paid online." and "To pay at the spa"; the "when" and "who" rows read "Not chosen yet"; the price reads a dash
Traces: SC-26 (BOOK-002 AC-12, AC-18)
Check: render_url

**Scenario**: The signed-in tile pre-fills the name and shows the fixed cancellation and button words
**Given**: customer A (name `Linh Trần`) signed in on `/book` with `signature-lotus-facial`, "Lan Anh", `2026-12-18` and 14:00 chosen; `settings.cancel_hours` 4
**When**: the page is read
**Then**: the field "Your name" holds `Linh Trần`; the tile shows "Free cancellation until 4 hours before"; the button reads "Confirm booking"
Traces: SC-26 (BOOK-002 AC-15, AC-17, AC-19)
Check: interact_page

### Free times without names (BOOK-003)

**Scenario**: The availability endpoint answers 200 to a signed-out visitor with only ids, days, starts and free flags
**Given**: no session; F1–F4; F5; the clock as above
**When**: a visitor sends `GET /v1/availability?minutes=60&days=3&from=2026-12-18&therapist=lan-anh`
**Then**: `200`, `Cache-Control: no-store`; the body has `minutes` 60, `from` `2026-12-18`, `days` 3 and `therapists[0].therapist` `lan-anh` with three `days[]` entries, each with `times[]` items holding `start` and `is_free` only
Traces: SC-27 (BOOK-003 AC-1); contract (§3.9)
Check: fetch_url

**Scenario**: The availability answer contains no booking, name, contact, note, price or status once a booking exists
**Given**: B1 exists (guest `Linh Trần`, phone `0905 000 000`, note `allergic`, email of customer A, status `confirmed`); no session
**When**: a visitor sends `GET /v1/availability?minutes=60&days=3&from=2026-12-18&therapist=lan-anh`
**Then**: `200`; the body contains none of `Linh Trần`, `0905 000 000`, `allergic`, customer A's email, `bk-1001`, `ST-1001`, `confirmed` or `price`; the 14:00 time reads `is_free` false
Traces: SC-27 (BOOK-003 AC-2)
Check: fetch_url

**Scenario**: Start times run every 30 minutes within the shift, last start leaving the length before closing or shift end
**Given**: F1–F4; `minh-thu` works mon–sun, shift 13:00–21:00; `settings` open 09:00, close 21:00, slot_step 30; F5; the clock as above
**When**: a visitor sends `GET /v1/availability?minutes=60&days=1&from=2026-12-18&therapist=minh-thu`, then the same with `minutes=90`
**Then**: the 60-minute `times` run `13:00`, `13:30` … `20:00` (15 starts, the last `20:00`); the 90-minute `times` run `13:00` … `19:30` (14 starts, the last `19:30`)
Traces: SC-28 (BOOK-003 AC-3, AC-4)
Check: fetch_url

**Scenario**: A therapist on a day off or set to Away has no times that day
**Given**: F1–F4; the clock as above
**When**: a visitor sends `GET /v1/availability?minutes=60&days=1&from=2026-12-24&therapist=lan-anh` (her day off), then `GET /v1/availability?minutes=60&days=1&from=2026-12-18&therapist=an-nhien` (away)
**Then**: each answer has `times` as an empty array for that therapist and day
Traces: SC-29 (BOOK-003 AC-5)
Check: fetch_url

**Scenario**: With a treatment given only the qualified, live therapists appear
**Given**: F1–F4; the clock as above
**When**: a visitor sends `GET /v1/availability?minutes=60&days=1&from=2026-12-18&treatment=herbal-body-massage`
**Then**: `200`; `therapists` lists only `minh-thu` and `lan-anh`; `bich-ngoc`, `hoang-yen` (not body) and `an-nhien` (away) are absent
Traces: SC-29 (BOOK-003 AC-9); contract (§3.9, with `treatment`)
Check: fetch_url

**Scenario**: A booking holds its time and leaves the 15-minute gap on each side
**Given**: F1–F4; B1 (`lan-anh`, `2026-12-18` 14:00–15:00, `confirmed`); the clock as above
**When**: a visitor sends `GET /v1/availability?minutes=60&days=1&from=2026-12-18&therapist=lan-anh`
**Then**: `12:30` reads `is_free` true; `13:00`, `13:30`, `14:00`, `14:30` and `15:00` read `is_free` false; `15:30` reads `is_free` true
Traces: SC-30 (BOOK-003 AC-6)
Check: fetch_url

**Scenario**: A cancelled booking frees its time at once, and starts before the lead time are taken
**Given**: F1–F4 with `settings.lead_minutes` 120; B1 with status `cancelled`; the business's clock reads `2026-12-16T10:00:00+07:00`
**When**: a visitor sends `GET /v1/availability?minutes=60&days=1&from=2026-12-16&therapist=lan-anh`; the same request is read for `from=2026-12-18` after the cancel
**Then**: on `2026-12-16` the starts `09:00` through `11:30` read `is_free` false and `12:00` reads `is_free` true; on `2026-12-18` the `14:00` start reads `is_free` true
Traces: SC-30 (BOOK-003 AC-7, AC-8)
Check: fetch_url

**Scenario**: An owner's edit shows in the next read
**Given**: the owner signed in; `lan-anh` works mon–sat 09:00–21:00; the business's clock as above
**When**: the owner sends `PUT /v1/therapists/lan-anh` with `{"shift_end":"15:00"}`; then a visitor sends `GET /v1/availability?minutes=60&days=1&from=2026-12-18&therapist=lan-anh`
**Then**: the PUT answers `200`; the read's last start is `14:00`, and no `15:00` or later start appears
Traces: SC-31 (BOOK-003 AC-10)
Check: fetch_url

**Scenario**: A time shown free is accepted by the booking endpoint at that moment
**Given**: customer A signed in; `GET /v1/availability?minutes=60&days=1&from=2026-12-18&therapist=lan-anh` shows `15:30` as `is_free` true; F5 except B1
**When**: customer A sends `POST /v1/bookings` for `lan-anh`, `signature-lotus-facial`, 60 minutes, `2026-12-18`, start `15:30`
**Then**: `201`, `status` `confirmed`, `end` `16:30`
Traces: SC-31 (BOOK-003 AC-11, BOOK-001 AC-1)
Check: fetch_url

**Scenario**: Availability rejects bad values with 422 that names the parameter
**Given**: a visitor with no session
**When**: the visitor sends `GET /v1/availability?minutes=45&days=3`; then `GET /v1/availability?minutes=60&days=0`; then `GET /v1/availability?minutes=60&days=3&from=2026-02-30`
**Then**: `minutes=45` → `422`, `error.code` `VALIDATION_FAILED`, `details` field `minutes` code `NOT_ONE_OF`; `days=0` → `422`, field `days`, code `OUT_OF_RANGE`; `from=2026-02-30` → `422`, field `from`, code `INVALID_FORMAT`
Traces: SC-32 (BOOK-003 failure: invalid input)
Check: fetch_url

**Scenario**: Availability rejects an unknown treatment or therapist with 422, and an unknown query parameter with 400
**Given**: a visitor with no session
**When**: the visitor sends `GET /v1/availability?minutes=60&days=3&treatment=no-such-treatment`; then `GET /v1/availability?minutes=60&days=3&therapist=no-such-therapist`; then `GET /v1/availability?minutes=60&days=3&nonsense=1`
**Then**: the first two → `422`, `VALIDATION_FAILED`, a detail naming `treatment` or `therapist` with code `UNKNOWN_REFERENCE`; the third → `400`, `error.code` `MALFORMED_REQUEST`, detail `UNKNOWN_FIELD` naming `nonsense`
Traces: SC-32 (BOOK-003 failure: invalid input); contract (§2.5, §3.9)
Check: fetch_url

### The confirmation page (BOOK-004)

**Scenario**: The owning customer's confirmed booking page shows the saved reference, times, headline, steps and summary
**Given**: customer A signed in; B1 (`bk-1001`, `ST-1001`, `2026-12-18` 14:00–15:00, `confirmed`)
**When**: customer A opens `/booking/bk-1001`
**Then**: the visible text contains "Booking ST-1001", "You are booked.", "14:00" and "15:00", and the four step labels "Requested", "Confirmed", "Your visit" and "Paid at the spa"; the summary shows "Signature Lotus Facial", "Lan Anh", "To pay at the spa" and "Nothing is paid online."
Traces: SC-33 (BOOK-004 AC-1, AC-12)
Check: render_url

**Scenario**: A cancelled booking's page says so and shows no steps line
**Given**: customer A signed in; B1 with status `cancelled`
**When**: customer A opens `/booking/bk-1001`
**Then**: the visible text contains "This booking is cancelled."; none of the step labels "Requested", "Your visit" or "Paid at the spa" is shown
Traces: SC-33 (BOOK-004 AC-3)
Check: render_url

**Scenario**: A guest opening a booking is sent to sign in with the booking as the return address
**Given**: no session; B1 exists
**When**: the browser opens `/booking/bk-1001`
**Then**: the browser path becomes `/sign-in` and its `next` parameter is `/booking/bk-1001`
Traces: SC-34 (BOOK-004 AC-4)
Check: interact_page

**Scenario**: The booking read answers 401 to a guest
**Given**: no session; B1 exists
**When**: a guest sends `GET /v1/bookings/bk-1001`
**Then**: `401`, `error.code` `UNAUTHENTICATED`; no record is returned
Traces: SC-34 (BOOK-004 AC-4); contract (§3.5.4)
Check: fetch_url

**Scenario**: Another customer's booking opens the "cannot find" state with a "Book a treatment" button
**Given**: customer B signed in; B1 belongs to customer A
**When**: customer B opens `/booking/bk-1001`
**Then**: the visible text is "We cannot find that booking." and a button "Book a treatment" is shown; neither "ST-1001", the date nor "Lan Anh" is shown
Traces: SC-35 (BOOK-004 AC-5)
Check: render_url

**Scenario**: The booking read answers 404 identically for another customer's booking and for an unknown id
**Given**: customer B signed in; B1 belongs to customer A
**When**: customer B sends `GET /v1/bookings/bk-1001`; then `GET /v1/bookings/bk-9999`
**Then**: both answer `404`, `error.code` `NOT_FOUND`; the two bodies are the same apart from `request_id`; neither carries the record
Traces: SC-35 (BOOK-004 AC-5, AC-7); contract (§3.5.4)
Check: fetch_url

**Scenario**: The owning customer's read returns the stored record and rejects a query parameter with 400
**Given**: customer A signed in; B1 exists
**When**: customer A sends `GET /v1/bookings/bk-1001`; then `GET /v1/bookings/bk-1001?expand=1`
**Then**: the first answers `200` with the record itself, unwrapped: `id` `bk-1001`, `reference` `ST-1001`, `status` `confirmed`, `start` `14:00`, `end` `15:00`, `price` 650000; the second answers `400`, `error.code` `MALFORMED_REQUEST`, detail `UNKNOWN_FIELD` naming `expand`
Traces: SC-33 (BOOK-004 AC-12); contract (§3.5.4)
Check: fetch_url

**Scenario**: The owner's session opens any booking
**Given**: the owner signed in with `door: OWNER`; B1 belongs to customer A
**When**: the owner opens `/booking/bk-1001`
**Then**: the visible text contains "Booking ST-1001" and "You are booked."
Traces: SC-36 (BOOK-004 AC-6)
Check: render_url

**Scenario**: The page foot shows the address, the owner's details and the cancellation line exactly as written
**Given**: customer A signed in; B1 confirmed
**When**: customer A opens `/booking/bk-1001` and reads the foot of the page
**Then**: the visible text contains "25 An Thượng 2, Ngũ Hành Sơn, Đà Nẵng", "Get directions", the phone "0905 123 456", the Zalo "0905 123 456", the email "hello@sentrangspa.vn", "Free cancellation until 4 hours before your start." and the treatment's before-and-after text; a map frame is present in the page
Traces: SC-37 (BOOK-004 AC-8, AC-9)
Check: render_url

**Scenario**: The dimmed "Coming soon" email line does nothing, and "Change or cancel" opens the account
**Given**: customer A signed in on `/booking/bk-1001`
**When**: customer A clicks the dimmed line "A confirmation by email, with the time and the address."; then the page is read; then customer A clicks "Change or cancel"
**Then**: after the first click the path is still `/booking/bk-1001`, no navigation happens and no booking is created or changed; the line's computed opacity is below 1 (dimmed) and the words "Coming soon" are shown on it; after "Change or cancel" the browser path is `/account`
Traces: SC-37 (BOOK-004 AC-10, AC-11, AC-8)
Check: interact_page (the line's computed opacity is read with measure_styles on that line)

## Contract cases (POST, admin and by-id endpoints)

**Scenario**: A request body that is not sent as JSON is refused with 400 and nothing is saved
**Given**: customer A signed in; F5
**When**: customer A sends the booking body as `text/plain`
**Then**: `400`, `error.code` `MALFORMED_REQUEST`; the bookings table is still empty
Traces: contract (POST /v1/bookings, §2.1, §3.6)
Check: fetch_url

**Scenario**: A booking body field the contract does not define is refused with 400 naming it
**Given**: customer A signed in; F5
**When**: customer A sends a valid booking body with an extra `"party_size":2`
**Then**: `400`, `error.code` `MALFORMED_REQUEST`, `details` with `field` `party_size` and code `UNKNOWN_FIELD`; nothing is saved (the field is not ignored, and the request is not stored as 200)
Traces: contract (POST /v1/bookings, §2.5); see the ambiguity note above
Check: fetch_url

**Scenario**: A booking without a name, or with a minute length or a therapist the contract does not know, is refused with 422
**Given**: customer A signed in; F5
**When**: customer A sends a booking body without `customer`; then one with `"minutes":45`; then one with `"therapist":"no-such-therapist"`
**Then**: the first → `422`, detail `customer` code `REQUIRED`; the second → `422`, detail `minutes` code `NOT_ONE_OF`; the third → `422`, detail `therapist` code `UNKNOWN_REFERENCE`; nothing is saved
Traces: contract (POST /v1/bookings, §3.6 field rules); SC-17 (BOOK-001 "Invalid input")
Check: fetch_url

**Scenario**: The owner's list of bookings answers 200 with every row, and a guest is refused with 401
**Given**: B1 exists; the owner signed in; no session for the guest case
**When**: the owner sends `GET /v1/bookings`; then a guest sends `GET /v1/bookings`
**Then**: the owner's answer is `200` with `items` holding `bk-1001` and `total` 1, `page` 1, `limit` 12; the guest's answer is `401`, `error.code` `UNAUTHENTICATED`
Traces: contract (§3.5.4, §3.5.1 envelope); BOOK-001 AC-20 for the 401
Check: fetch_url

**Scenario**: The owner can change a booking, a customer cannot, and an overlapping edit is a 409
**Given**: B1 exists; a second booking `bk-1002` for `lan-anh` on `2026-12-18` at 16:00–17:00 (set_db_state); the owner and customer A signed in
**When**: the owner sends `PUT /v1/bookings/bk-1001` with `{"status":"completed"}`; then customer A sends the same `PUT`; then the owner sends `PUT /v1/bookings/bk-1002` with `{"start":"14:30"}` (overlaps `bk-1001` which is still 14:00–15:00)
**Then**: the owner's first `PUT` → `200` and `status` `completed`; customer A's → `403`, `error.code` `PERMISSION_DENIED`, and `bk-1001` is unchanged; the owner's overlapping edit → `409`, `details[0].code` `TIME_TAKEN`, `bk-1002` unchanged
Traces: contract (§3.8); BOOK-001 AC-9 (edit overlap)
Check: fetch_url

**Scenario**: The owner can delete a booking and a customer cannot
**Given**: B1 exists; the owner and customer A signed in
**When**: customer A sends `DELETE /v1/bookings/bk-1001`; then the owner sends `DELETE /v1/bookings/bk-1001`; then the owner sends `GET /v1/bookings/bk-1001`
**Then**: customer A's → `403`, `error.code` `PERMISSION_DENIED`, `bk-1001` still present; the owner's → `204` with no body; the next `GET` → `404`, `error.code` `NOT_FOUND`
Traces: contract (§3.8, §3.5.4)
Check: fetch_url

## Coverage check (read back against the story's SC-1 … SC-37)

| Criterion | Cases (scenario names, abbreviated) |
|---|---|
| SC-1 | Confirmed booking saved with server values; browser opens the booking |
| SC-2 | Booking saved as waiting; waiting page reads "We have your request." |
| SC-3 | Server-owned fields ignored, server values stored |
| SC-4 | Guest sees "Sign in to confirm" and the sign-in line; the button opens sign-in with the address |
| SC-5 | Guest returns to the same Book page with choices kept |
| SC-6 | Refused 15:00, 13:00 (TIME_TAKEN) and 15:10 (NOT_A_START_TIME); accepted 15:30 and 12:30 |
| SC-7 | Time held by a cancelled booking accepted |
| SC-8 | Two simultaneous requests: exactly one saved |
| SC-9 | 21:30 and shift-end refusals (OUTSIDE_HOURS, OUTSIDE_SHIFT); boundary endings accepted |
| SC-10 | Day off and not-working weekday (DAY_OFF, NOT_WORKING_DAY); Away therapist (THERAPIST_AWAY) |
| SC-11 | Lead time (TOO_SOON, boundary accepted); days ahead (TOO_FAR, boundary accepted) |
| SC-12 | LENGTH_NOT_OFFERED; THERAPIST_UNQUALIFIED |
| SC-13 | Draft treatment refused with 422 |
| SC-14 | No session 401; owner session 403 with nothing saved |
| SC-15 | Taken-while-open shows the "taken" line, keeps choices, saves nothing |
| SC-16 | Empty name or phone disables the button with its line; "Booking…" while saving |
| SC-17 | 301-character note refused with 422 naming `note`; note box stops at 300 |
| SC-18 | Owner's Book page: disabled button with its line; pressing sends nothing |
| SC-19 | 21st booking 429 with Retry-After; tile shows the rate-limit line |
| SC-20 | Save failure line on the page; API 503 (refused) and 500 (failed query), nothing saved |
| SC-21 | Groups without drafts; Length picker; "Choose a treatment first." |
| SC-22 | Therapist list after a treatment; only the chosen therapist's free days and times |
| SC-23 | 14 days then "Show more days", unselectable day; struck times and "nobody is free" line |
| SC-24 | Address holds the choices and reopens them; link without treatment keeps therapist and day |
| SC-25 | "Any available" with 10:00 free only for Lan Anh: booked for her |
| SC-26 | Empty tile words and aside; signed-in name pre-filled, cancellation line, "Confirm booking" |
| SC-27 | Availability 200 to a visitor with no personal fields; no booking data after a booking exists |
| SC-28 | 60-minute and 90-minute start times for a 13:00–21:00 therapist |
| SC-29 | Day off or Away gives no times; treatment filter gives qualified live therapists only |
| SC-30 | Gap around a 14:00–15:00 booking; cancel frees 14:00; lead time takes early starts |
| SC-31 | Owner's shift edit shows in the next read; a free time is accepted by POST |
| SC-32 | Bad minutes, days, from → 422 naming the parameter; unknown treatment/therapist 422; unknown parameter 400 |
| SC-33 | Confirmed page with reference, times, headline, steps, summary; cancelled page without steps |
| SC-34 | Guest sent to sign-in with `next`; API 401 |
| SC-35 | Other customer's booking and unknown id: "cannot find" state; API 404 identical |
| SC-36 | Owner's session opens any booking |
| SC-37 | Foot text exact; dimmed email line does nothing; "Change or cancel" opens `/account` |

Count: 37 criteria, every one with at least one case; 2 or fewer cases per criterion. Contract cases (POST body shape, admin list, PUT and DELETE, by-id read) trace to `contract (…)`.

## Summary

- Scenarios: the file holds the cases above; each is `**Scenario**` with `**Given**`, `**When**`, `**Then**`, `Traces:` and `Check:`.
- Instruments: `fetch_url` for responses and state, `render_url` for visible text, `interact_page` for every case whose `When` is somebody doing something; `measure_styles` is named only inside the dimmed-line case for its computed opacity.
- Nothing is marked `manual`.
