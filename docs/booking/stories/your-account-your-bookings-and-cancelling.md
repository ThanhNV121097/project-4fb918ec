# Story — Your account: your bookings and cancelling

Module: `booking` · Implements: BOOK-005, BOOK-006 (and the customer-scoped read rule DATA-007 as it applies to bookings)

## User story

As a **customer** (signed in, role `customer`), I want to see my bookings still to come and my earlier ones on `/account`, and to cancel an upcoming one until the spa's cut-off, so that I can find, check and release a time I can no longer use, and the spa can give it to someone else.

## Assumptions decided by the PM

- Statuses on the wire are `pending`, `confirmed`, `completed`, `cancelled`, `no_show` (shown as Waiting, Confirmed, Completed, Cancelled, Missed).
- "Coming up" = status `pending` or `confirmed` and start not yet passed (spa clock, `bizclock`). Everything else is "Earlier visits".
- The cut-off is `settings.cancel_hours` (4 today), read at each request; exactly at the cut-off is allowed.
- The list is paged and the page loads further pages until all are loaded.
- The existing design's words are used unchanged (`pages.account.*`, `pages.account.too_late` plus the phone 0905 123 456 from `contact.phone`). The cancel question and its two buttons ("Keep it", "Cancel booking") use the SRS wording; any key missing from `content.json` is added by this story's UI step.
- The owner/admin is not bound by the cut-off and changes status through the general writes (story 2/3); the admin's list/changes are not rebuilt here.
- Backend scope in this story: `GET /v1/bookings` (customer-scoped), `GET /v1/bookings/{id}` (own booking; another's is 404) and `POST /v1/bookings/{id}/cancel`. `POST /v1/bookings` and availability belong to "Make a booking". The booking table is created by story 2 and the session by stories 3–4.

## In scope

- `/account` (`pages/Account.tsx`): header block (Signed in, Welcome back, email, Sign out), "Coming up" with count and cards, empty panel, "Book again", "Earlier visits" table.
- Reading the customer's own bookings from `GET /v1/bookings`, matched on the session's account only.
- `GET /v1/bookings/{id}` for the signed-in owner of the booking (used by the confirmation page and by refreshing a card after a refused cancel).
- Cancel: confirm question, `POST /v1/bookings/{id}/cancel`, move to "Earlier visits" as Cancelled, time freed at once.
- Too-late line with the phone number, including after a server 409 `CUTOFF_PASSED`.
- Account.tsx stops saving the whole record and calls the cancel endpoint only.
- A customer's `PUT`/`DELETE` on a booking is refused (403), so cancelling is possible only through the action.

## Out of scope

- Creating a booking, free times, the Book page and confirmation page layout — "Make a booking: bookings, free times and confirmation" (BOOK-001 to BOOK-004). Depends on this story only for `GET /v1/bookings/{id}`.
- Sign-in, registration, sign-out endpoint and guard logic — auth stories (3 and 4); this story uses the session they provide.
- The owner's list, status changes and deletes of bookings — "Site data from the database" and the management area (DATA-004, DATA-009).
- Changing a booking's time online (cancel then book again), online payment, confirmation or cancellation email (AFTER LAUNCH).
- This week's schedule (BOOK-007).
- "Favourite treatments" ranking beyond the existing design: the four cards come from the customer's most-booked treatments, falling back to the first bookable ones.

## UI scope

Screen: `/account` in the approved design (`pages/Account.tsx`), states: default, empty ("Nothing booked yet."), cancel question open, cancelling (button disabled), too-late line, cancel failed (server unreachable: question stays open with an error line), loading. A guest is redirected to `/sign-in?next=/account`. No new tokens; existing components only (card, table, buttons, `AccentButton` for "Book a treatment"). The "Cancel" button is a secondary action (not accent); "Cancel booking" in the question uses `--danger`.

## Acceptance criteria

Reading bookings
- SC-1 [BOOK-006 AC-1]: A customer with 2 upcoming and 3 earlier bookings opens `/account` and sees "Welcome back, <last word of name>.", their email, "Coming up" with count 2 and two cards, and "Earlier visits" with three rows.
- SC-2 [BOOK-006 AC-2]: Another customer's bookings never appear on the page.
- SC-3 [BOOK-006 AC-3]: `GET /v1/bookings?email=<other>` (or any owner-like filter in the request) still returns only the signed-in customer's bookings.
- SC-4 [BOOK-006 AC-6]: A guest opening `/account` is taken to `/sign-in?next=/account`; `GET /v1/bookings` without a session answers 401.
- SC-5 [BOOK-006 AC-7]: Pressing "Sign out" ends the session.
- SC-6 [BOOK-006 AC-4]: A pending (Waiting) future booking is in "Coming up" and has a "Cancel" button.
- SC-7 [BOOK-006 AC-1]: "Coming up" is sorted soonest first; each card shows a calendar tile (weekday, month, day), treatment name, "<start>–<end> · <minutes> min · <therapist>", "<reference> · <price> to pay at the spa".
- SC-8 [BOOK-006 AC-8]: "View" on a card opens `/booking/<id>`.
- SC-9 [BOOK-006 AC-12]: A booking from yesterday is under "Earlier visits", not "Coming up".
- SC-10 [BOOK-006 AC-14]: A confirmed and a pending booking whose time passed yesterday are under "Earlier visits" reading "Confirmed" and "Waiting".
- SC-11 [BOOK-006 AC-13]: A no-show booking reads "Missed"; completed reads "Completed"; cancelled reads "Cancelled".
- SC-12 [BOOK-006 AC-1]: "Earlier visits" is a table (When, Treatment, Therapist from 768px, Status, Price), newest first.
- SC-13 [BOOK-006 AC-10]: A customer with no earlier booking does not see "Earlier visits".
- SC-14 [BOOK-006 AC-9]: A customer with 130 bookings can reach all 130 (the page loads further pages until none remain).
- SC-15 [BOOK-006 AC-11]: "Book again" shows up to four treatment cards when treatments exist.
- SC-16 [BOOK-006 AC-5]: With nothing coming up the page shows "Nothing booked yet.", "Pick a treatment, a therapist and a time. It takes about two minutes." and a "Book a treatment" button to `/book`.

Record access (server)
- SC-17 [BOOK-006 AC-2, DATA-007]: `GET /v1/bookings/{id}` for the signed-in customer's own booking answers 200 with the record; for another customer's booking or an unknown id it answers 404 with identical bodies.
- SC-18 [BOOK-006 AC-3]: The list and the single record never include another account's rows, whatever query parameters are sent; the server matches on the session's account only.
- SC-19 [BOOK-005 AC-10]: A customer's `PUT` or `DELETE` on `/v1/bookings/{id}`, including `status: "cancelled"`, answers 403 and nothing changes.

Cancelling
- SC-20 [BOOK-005 AC-1]: Pressing "Cancel" on a confirmed booking 3 days away opens the question "Cancel <treatment>, <date> <time>?" with "Keep it" and "Cancel booking".
- SC-21 [BOOK-005 AC-3]: "Keep it" closes the question and the booking is unchanged.
- SC-22 [BOOK-005 AC-1]: "Cancel booking" calls `POST /v1/bookings/{id}/cancel`; the booking leaves "Coming up" (count drops by one) and appears under "Earlier visits" as "Cancelled".
- SC-23 [BOOK-005 AC-2]: After the cancel the time is free in the next availability read and can be booked by someone else.
- SC-24 [BOOK-005 AC-12, BOOK-006 AC-5]: Cancelling the last upcoming booking shows the empty panel.
- SC-25 [BOOK-005 AC-6]: A pending (Waiting) booking 3 days away can be cancelled.
- SC-26 [BOOK-005 AC-4]: A booking exactly `cancel_hours` away is accepted.
- SC-27 [BOOK-005 AC-5]: A booking 3 h 59 min away (cancel hours 4) has no "Cancel" button; the card shows "It is too late to cancel online. Please call 0905 123 456"; the endpoint answers 409.
- SC-28 [BOOK-005 AC-11]: After the owner changes `cancel_hours` from 4 to 24, a booking 10 hours away shows the too-late line (rule read at each request, no restart).
- SC-29 [BOOK-005 AC-5]: When a cancel is refused 409 for the cut-off, the page refreshes that booking and shows the too-late line; it does not stay in a broken state.
- SC-30 [BOOK-005 AC-7]: Cancelling an already cancelled, completed or no-show booking answers 409 and changes nothing.
- SC-31 [BOOK-005 AC-8]: Customer B cancelling customer A's booking gets 404 and A's booking is unchanged.
- SC-32 [BOOK-005 AC-9]: Cancel without a session answers 401.
- SC-33 [BOOK-005 rule 6]: An admin session on the cancel endpoint answers 403 (admins change status through the management area).
- SC-34 [BOOK-005 rule 3]: The cancel endpoint takes no body (a body is 400) and changes only `status` and `updated_at`.
- SC-35 [BOOK-005 failure table]: If the server cannot be reached while cancelling, nothing changes: the question stays open with an error line and the booking stays in "Coming up".
- SC-36 [BOOK-005 rule 1]: Two simultaneous cancels of one booking: one answers 200, the other 409.
- SC-37 [BOOK-005 AC-1]: While the cancel request runs, "Cancel booking" is disabled so it cannot be pressed twice.

## Dependencies

- Depends on "Customer sign-up and sign-in: accounts" and "Owner sign-in: admin session and guarded management area" (session and `useSession`).
- Depends on "Site data from the database" (the `bookings`, `treatments`, `therapists`, `settings` tables and read API).
- Depends on "Make a booking: bookings, free times and confirmation" for rows to exist and for the availability read used in SC-23.
- No external account, key or setup is needed.

## Notes for downstream roles

- The "Make a booking" confirmation page reads `GET /v1/bookings/{id}`, which this story builds; that page's story must tolerate the endpoint landing here.
- Error codes follow `docs/architecture/services.md` §3.7: `UNAUTHENTICATED`, `PERMISSION_DENIED`, `NOT_FOUND`, `MALFORMED_REQUEST`, `CONFLICT` (`NOT_LIVE`, `CUTOFF_PASSED`).
- Cancelling is by status; no booking is deleted.
