# Story — Make a booking: bookings, free times and confirmation

Module: `booking` · Plan item 5 · Requirements: BOOK-001, BOOK-002, BOOK-003, BOOK-004 (`docs/booking/SRS.md` §4.1) · Contract: `docs/architecture/services.md` §3.6, §3.9, §3.5.4

## User story

As a **customer** (signed in, role `customer`), I want to choose a treatment, a therapist (or any free one) and a free 60/90-minute time between 9:00 and 21:00 and confirm it, so that the time is mine, shown on a confirmation page and kept in my account. As a **visitor** I want to see which times are free without anyone's name, so that I can choose before I sign in.

## In scope

- `POST /v1/bookings` (customer only): server sets id/reference (`bk-1001`/`ST-1001`, one `nextval('booking_number_seq')`), status from `settings.auto_confirm`, end, price for the chosen length, `placed_at`, email and account from the session; ignores client-sent status, price, email, reference. Check order 401 → 403 → 429 → 400/422 → 409. 409 codes: `LENGTH_NOT_OFFERED`, `THERAPIST_UNQUALIFIED`, `THERAPIST_AWAY`, `NOT_WORKING_DAY`, `DAY_OFF`, `TOO_SOON`, `TOO_FAR`, `OUTSIDE_HOURS`, `OUTSIDE_SHIFT`, `NOT_A_START_TIME`, `TIME_TAKEN` (including `buffer_minutes`). Draft treatment is 422. 20 per customer per trailing hour, then 429.
- No-clash under advisory locks (customer, then therapist) in the insert transaction; exclusion constraint as backstop.
- `GET /v1/availability` (public, no personal data), sharing ONE rule function with the POST.
- `GET /v1/bookings/{id}` for the booking's own customer or an admin; 404 to anyone else or an unknown id. Admin-only list, change (`PUT`) and delete of bookings per services §3.5.4 / §3.8, for the management area (story 2 creates the empty table only).
- Frontend: `/book` (`pages/Book.tsx`) reads availability and posts; `/booking/:id` (`pages/Booking.tsx`) reads the saved booking; `src/lib/booking.ts` API client replaces the mock.
- Guest flow: "Sign in to confirm" to `/sign-in?next=<Book address with every choice>`; return with choices kept.

## Out of scope

- Customer's own list and cancelling (`POST /v1/bookings/{id}/cancel`): story 6 "Your account".
- The "This week" schedule page: story 7 (it only reads the availability endpoint built here).
- Sign-in, registration and sessions: stories 3 and 4. Tables and seed: story 2.
- Online payment and confirmation email: drawn inside `<AfterLaunch>` ("Coming soon"), not built. Guests pay at the spa.
- Changing a booking's time online.

## UI scope

Existing screens only, no new design: `/book` (four steps, day/time pickers, "Your booking" tile and every state: unchosen, signed-out, admin-disabled, saving "Booking…", 409 taken, 429, failure) and `/booking/:id` (status headline, four-step line, summary tile, where to come, who to ask, dimmed email line, not-found state). Words not in the design (BOOK-001 §7) become `content.json` keys.

## Acceptance criteria

SC-1 [BOOK-001 AC-1]: A signed-in customer confirming a free 60-minute slot at 14:00 gets 201 and a booking with their email, status "Confirmed", end 15:00, the 60-minute price and the next reference; the browser opens `/booking/<id>`.
SC-2 [BOOK-001 AC-2]: With `auto_confirm` off the new booking's status is "Waiting for us" (`pending`).
SC-3 [BOOK-001 AC-3]: A request that also sends `status`, `price`, `email`, `reference` stores the server's values.
SC-4 [BOOK-001 AC-4]: A signed-out guest sees "Sign in to confirm" and the line about signing in with "Sign in" and "Create an account".
SC-5 [BOOK-001 AC-5]: After signing in from that button the guest lands on the same Book page with the same treatment, therapist, day and time chosen.
SC-6 [BOOK-001 AC-6, AC-7, AC-7a]: With a 14:00–15:00 booking, 15-minute gap and 30-minute starts, a 60-minute request at 15:00 or 13:00 is 409 `TIME_TAKEN`, at 15:30 or 12:30 is accepted, and a start of 15:10 is 409 `NOT_A_START_TIME`.
SC-7 [BOOK-001 AC-8]: A time held by a cancelled booking is accepted.
SC-8 [BOOK-001 AC-9]: Two simultaneous requests for the same therapist and time leave exactly one booking; the other is 409.
SC-9 [BOOK-001 AC-10, AC-11]: A 60-minute start at 21:30 is 409 `OUTSIDE_HOURS`; a 90-minute start at 16:00 for a therapist whose shift ends at 17:00 is 409 `OUTSIDE_SHIFT`; a booking ending exactly at closing or shift end is accepted.
SC-10 [BOOK-001 AC-12, AC-13, AC-14]: A therapist's day off is 409 `DAY_OFF`, an "Away" therapist is 409 `THERAPIST_AWAY`, a weekday they do not work is 409 `NOT_WORKING_DAY`.
SC-11 [BOOK-001 AC-15, AC-16]: With lead time 120 min at 10:00, 11:00 today is 409 `TOO_SOON` and 12:00 is accepted; with days-ahead 30, 31 days away is 409 `TOO_FAR` and exactly 30 is accepted.
SC-12 [BOOK-001 AC-17, AC-18]: A 90-minute request on a 60-only treatment is 409 `LENGTH_NOT_OFFERED`; a therapist who does not give the treatment's kind of care is 409 `THERAPIST_UNQUALIFIED`.
SC-13 [BOOK-001 AC-19]: A draft treatment is 422 `TREATMENT_NOT_BOOKABLE`.
SC-14 [BOOK-001 AC-20, AC-25]: `POST /v1/bookings` with no session is 401; with an admin session and a valid choice it is 403 and nothing is saved.
SC-15 [BOOK-001 AC-21]: When the server answers 409 the Book page shows "Somebody has just taken that time. Please choose another.", keeps the choices, refreshes the times and saves nothing.
SC-16 [BOOK-001 AC-22, AC-24]: With an empty name or phone, "Confirm booking" is disabled with "Add your name and phone number to confirm."; while saving it reads "Booking…" and is disabled.
SC-17 [BOOK-001 AC-23]: A 301-character note is 422 naming `note`; the page's note box stops at 300.
SC-18 [BOOK-001 AC-26]: For an admin the Book page's button is disabled with "Bookings are made from a customer account. Sign in as a customer to book." and pressing it sends nothing.
SC-19 [BOOK-001 AC-27]: A customer's 21st booking within an hour is 429 with `Retry-After` and nothing is saved; the tile shows "Too many attempts. Please try again later."
SC-20 [BOOK-001 failure]: A 5xx or unreachable server saves nothing, the button returns to "Confirm booking" and the tile shows "We could not save your booking. Please try again, or call us."
SC-21 [BOOK-002 AC-1, AC-2, AC-3]: Bookable treatments show grouped by kind (no drafts); choosing one with 60 and 90 minutes shows the "Length" picker with prices and the tile follows; steps 02 and 03 read "Choose a treatment first." until then.
SC-22 [BOOK-002 AC-4, AC-5]: After a treatment is chosen only "Any available" and therapists giving that care and taking bookings are listed; with a therapist chosen only that therapist's free days and times can be chosen.
SC-23 [BOOK-002 AC-6, AC-7, AC-8, AC-9]: The day picker shows 14 days then "Show more days" (all days-ahead + 1); a day with nobody free is shown but not selectable; taken times are struck through; with no free day "Nobody is free for that in the coming days. Try another therapist." shows.
SC-24 [BOOK-002 AC-10, AC-16]: The address holds `treatment`, `therapist`, `date`, `time` and reopens the same choices; a link with therapist, day and time but no treatment keeps therapist and day, and the time only if still free.
SC-25 [BOOK-002 AC-11]: With "Any available" and 10:00 free only for Lan Anh, the tile shows Lan Anh and the booking is sent for her.
SC-26 [BOOK-002 AC-12, AC-14, AC-15, AC-17, AC-18, AC-19]: The tile and button words match the SRS: empty tile text, "Pay at the spa, after your treatment.", "Free cancellation until N hours before", name pre-filled from the account, "Confirm booking" when signed in.
SC-27 [BOOK-003 AC-1, AC-2]: `GET /v1/availability` answers 200 to a signed-out visitor, and its body contains no booking id, reference, name, email, phone, note, price or status.
SC-28 [BOOK-003 AC-3, AC-4]: For a 13:00–21:00 therapist with 30-minute starts the times run 13:00…20:00 for 60 minutes and 13:00…19:30 for 90.
SC-29 [BOOK-003 AC-5, AC-9]: A day-off or "Away" therapist has empty times; with `treatment` only qualified therapists appear.
SC-30 [BOOK-003 AC-6, AC-7, AC-8]: With a 14:00–15:00 booking, 12:30 and 15:30 are free and 13:00–15:00 taken; cancelling frees 14:00; starts before the lead time are taken.
SC-31 [BOOK-003 AC-10, AC-11]: Owner edits (shift, day off, status, rules) show in the next read, and every time shown free is accepted by POST at that moment.
SC-32 [BOOK-003 failure]: A bad `minutes`, `days`, `from`, unknown treatment or therapist is 422 naming the parameter; an unknown query parameter is 400.
SC-33 [BOOK-004 AC-1, AC-2, AC-3, AC-12]: `/booking/<id>` as the owning customer shows the saved booking with the server's reference and end time, the status headline ("You are booked." / "We have your request." / "This booking is cancelled."), and the four-step line except when cancelled.
SC-34 [BOOK-004 AC-4]: With no session `/booking/<id>` goes to `/sign-in?next=/booking/<id>` (server 401).
SC-35 [BOOK-004 AC-5, AC-7]: Another customer's booking or an unknown id shows "We cannot find that booking." with a "Book a treatment" button (server 404, identical for both).
SC-36 [BOOK-004 AC-6]: An owner's session opens any booking.
SC-37 [BOOK-004 AC-8, AC-9, AC-10, AC-11]: The page foot shows the address, "Get directions", the owner's phone, Zalo and email exactly, the before-and-after text, the cancellation line, the map and the dimmed "Coming soon" email line, which does nothing; "Change or cancel" opens `/account`.

## Dependencies

- Story 2 "Site data from the database": tables, seed, `booking_number_seq`, settings, treatments, therapists.
- Story 3 "Owner sign-in: admin session and guarded management area" and story 4 "Customer sign-up and sign-in: accounts": sessions, roles, `/sign-in?next=`.
- Needed by story 6 and story 7 (they read what this story builds).
- No external keys or accounts.
