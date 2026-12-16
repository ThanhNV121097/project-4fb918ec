# Test cases — This week: the schedule from free times

Module: `booking` · Requirement: BOOK-007 (reads BOOK-003) · Story: `docs/booking/stories/this-week-the-schedule-from-free-times.md` · Contract: `docs/architecture/services.md` §3.5, §3.9 · Priority: P1

Risk level: **medium**. The page is read-only and public, and the availability answer carries no personal data. The risk is a privacy leak (a booking field reaching the browser) and a wrong free/taken reading that sends a visitor to a time that is not bookable. Cases on privacy (SC-3) and on free/taken (SC-9, SC-14, SC-15, SC-18) are therefore written at full depth; the layout cases are written once each.

## Fixtures and arrangements used by the cases

- **Business clock** is set per case in its `Given`. Default for this file: `2026-12-16T10:00:00+07:00` (Wednesday). Week-of cases use `2026-12-21T09:00:00+07:00` (Monday).
- **Settings** as seeded: opening 09:00, closing 21:00, `slot_step` 30 minutes, `buffer_minutes` 15, lead time 2 hours, days ahead 30.
- **Therapists** as seeded: `lan-anh` (Lan Anh) works Mon–Sat, shift 09:00–17:00, day off 2026-12-24, status `live`. `minh-thu` (Minh Thư) works every day, shift 13:00–21:00, status `live`.
- **Bookings** are arranged with `set_db_state` as rows the Book page writes (status `confirmed` unless the case says otherwise).
- **Session**: "signed out" means no session cookie is sent.

## Automated and manual coverage

All cases below are checked with `fetch_url`, `render_url`, `interact_page` or `measure_styles`. No case is `manual`: every visual fact is a computed value and every interaction is an `interact_page` action. The only exception is the unverified item listed under `## Not checked here`.

## Cases — page behaviour

**Scenario**: SC-1 — signed-out visitor opens the schedule
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the visitor is signed out (no session cookie); the seeded therapists and settings above exist.
**When**: the browser opens `/schedule`.
**Then**: the address still reads `/schedule` (no redirect to sign-in); the visible text shows the seven day labels, the heading "The week at a glance", and the list for the chosen day with Lan Anh's and Minh Thư's rows and their times; the visible text contains no error message and no sign-in prompt.
Traces: SC-1 (BOOK-007 AC-1)
Check: render_url

**Scenario**: SC-2 — the page reads only the therapists and one availability answer
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the visitor is signed out.
**When**: the browser loads `/schedule` and the page finishes loading.
**Then**: the browser's request log for the load contains exactly one request to `GET /v1/availability` and one request to the therapists collection (`GET /v1/therapists`); the log contains no request whose path is `/v1/bookings` or `/v1/bookings/…`.
Traces: SC-2 (BOOK-007 AC-1, BOOK-003 AC-2)
Check: interact_page

**Scenario**: SC-3 — the availability answer holds no booking data (fixed fields only)
**Given**: a live booking exists for Minh Thư on 2026-12-16 at 14:00 with customer name "Thu Hà", email "thu.ha@example.com", phone "0900 000 111", note "gluten-free tea", reference "ST-1001", price 450000 and status `confirmed`.
**When**: `GET /v1/availability?minutes=60&days=7` is requested with no credentials.
**Then**: the response body contains none of the strings "Thu Hà", "thu.ha@example.com", "0900 000 111", "gluten-free tea", "ST-1001", "450000", "confirmed", and no key named `id`, `reference`, `customer`, `email`, `phone`, `note`, `price` or `status`; the only keys under each `times[]` entry are `start` and `is_free`, and under each `days[]` entry the keys are `date` and `times`.
Traces: SC-3 (BOOK-007 AC-1, BOOK-003 AC-2); contract (GET /v1/availability §3.9 "no personal data")
Check: fetch_url

**Scenario**: SC-3 — the rendered schedule shows no booking data
**Given**: the same live booking as the previous case (Minh Thư, 2026-12-16 14:00, customer "Thu Hà", reference "ST-1001", status `confirmed`); the business's clock reads 2026-12-16T10:00:00+07:00; the visitor is signed out.
**When**: the browser opens `/schedule`.
**Then**: the visible text contains none of "Thu Hà", "thu.ha@example.com", "0900 000 111", "gluten-free tea", "ST-1001", "450000", "confirmed"; Minh Thư's 14:00 on 16 December reads as taken (struck through) with no name shown beside it.
Traces: SC-3 (BOOK-007 AC-1, BOOK-003 AC-2)
Check: render_url

**Scenario**: SC-4 — the seven days run from today and today is chosen
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00 (Wednesday).
**When**: the browser opens `/schedule` with no `day` in the address.
**Then**: the day picker shows seven days in this order: Wed 16, Thu 17, Fri 18, Sat 19, Sun 20, Mon 21, Tue 22 (December 2026); the day 16 is the chosen one; the list heading carries "16 December 2026" with the weekday Wednesday.
Traces: SC-4 (BOOK-007 AC-2)
Check: render_url

**Scenario**: SC-4 — one availability request for the week at 60 minutes, from today's default
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00.
**When**: the browser opens `/schedule`.
**Then**: the single availability request in the request log is `GET /v1/availability` with query `minutes=60` and `days=7`, and no `treatment`, `therapist` or `from` parameter.
Traces: SC-4 (BOOK-007 AC-2); contract (GET /v1/availability §3.9)
Check: interact_page

**Scenario**: SC-5 — pressing day 22 changes the address and the list without a new request
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; `/schedule` is open with day 16 chosen; the availability request of the load has completed.
**When**: the visitor presses the day-22 control in the day picker.
**Then**: the address reads `/schedule?day=2026-12-22`; the list heading carries "22 December 2026"; the list shows 22 December's hourly times for Lan Anh and Minh Thư; the request log contains no second `GET /v1/availability`.
Traces: SC-5 (BOOK-007 AC-8)
Check: interact_page

**Scenario**: SC-5 — opening a valid `day` address selects that day
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the visitor is signed out.
**When**: the browser opens `/schedule?day=2026-12-22` directly.
**Then**: day 22 is the chosen day in the picker; the list heading carries "22 December 2026".
Traces: SC-5 (BOOK-007 AC-8)
Check: render_url

**Scenario**: SC-5 — an invalid `day` address falls back to today
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00.
**When**: the browser opens `/schedule?day=not-a-day`.
**Then**: day 16 is the chosen day in the picker; the list heading carries "16 December 2026"; no error text is visible.
Traces: SC-5 (BOOK-007 AC-8)
Check: render_url

**Scenario**: SC-6 — Lan Anh's hours across the week of 21 December
**Given**: the business's clock reads 2026-12-21T09:00:00+07:00 (Monday), so the picker shows Mon 21 … Sun 27; Lan Anh works Mon–Sat 09:00–17:00 and has her day off on 2026-12-24.
**When**: the browser opens `/schedule?day=2026-12-21`.
**Then**: Lan Anh's table row shows "09:00 – 17:00" for Mon 21, Tue 22, Wed 23, Thu 24 (replaced by "Off" for the day off), Fri 25 and Sat 26, and "Off" for Sun 27; in the row, the Thursday 24 cell reads "Off" and no other "Off" is shown for her Mon–Sat cells.
Traces: SC-6 (BOOK-007 AC-3)
Check: render_url

**Scenario**: SC-7 — a therapist set to Away is off on every day
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; Lan Anh's status is set to `away` (the other settings as seeded).
**When**: the browser opens `/schedule`, then the visitor presses each of the seven days in turn.
**Then**: Lan Anh's table row shows "Off" in all seven day cells; on every day the list shows her name with "Off" and "Not working this day." and no times.
Traces: SC-7 (BOOK-007 AC-4)
Check: interact_page

**Scenario**: SC-8 — Minh Thư's hourly times stay inside her shift
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; Minh Thư works 13:00–21:00 on Wednesday 16 December and has no bookings that day.
**When**: the browser opens `/schedule`.
**Then**: the list under Minh Thư shows exactly the hourly starts 13:00, 14:00, 15:00, 16:00, 17:00, 18:00, 19:00 and 20:00; the visible text under her name contains no time before 13:00, no "21:00" start, and no half-hour start such as "13:30".
Traces: SC-8 (BOOK-007 AC-5)
Check: render_url

**Scenario**: SC-9 — a booked 14:00 is struck through and is not a link; 15:00 is a link
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; a live booking (status `confirmed`) exists for Minh Thư at 2026-12-16 14:00.
**When**: the browser opens `/schedule`.
**Then**: the element showing "14:00" in Minh Thư's list is struck through (line-through) and contains no `<a>` element with an `href`; the element showing "15:00" in her list is an `<a>` whose `href` is set.
Traces: SC-9 (BOOK-007 AC-6)
Check: interact_page

**Scenario**: SC-10 — pressing a free 15:00 opens the Book page with therapist, day and time
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; Minh Thư has a free 15:00 on 16 December.
**When**: the visitor presses the 15:00 link under Minh Thư.
**Then**: the address becomes `/book?therapist=minh-thu&date=2026-12-16&time=15:00`; the address contains no `treatment` parameter.
Traces: SC-10 (BOOK-007 AC-7)
Check: interact_page

**Scenario**: SC-11 — a therapist not working on the chosen day shows Off and no times
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; Lan Anh does not work Sunday.
**When**: the browser opens `/schedule?day=2026-12-20` (Sunday).
**Then**: under Lan Anh's name the visible text reads "Off" and "Not working this day."; no hourly start time appears under her name.
Traces: SC-11 (BOOK-007 AC-9)
Check: render_url

**Scenario**: SC-12 — at 375px the table is hidden and the day picker and list are shown
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the viewport is 375px wide.
**When**: the browser opens `/schedule`.
**Then**: the element `table` (the table "The week at a glance") is not displayed (computed `display: none`); the day picker and the day's list are displayed and their computed width is no wider than the viewport.
Traces: SC-12 (BOOK-007 AC-10)
Check: measure_styles

**Scenario**: SC-13 — an owner's shift change shows after a reload
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; `/schedule` is open and shows Minh Thư's shift as 13:00–21:00; then her shift is changed in the database to 10:00–18:00 (the owner's change, arranged with `set_db_state`).
**When**: the visitor reloads `/schedule`.
**Then**: Minh Thư's table row shows "10:00 – 18:00" for Wednesday; her list shows the hourly starts 10:00 through 17:00 and no start from 18:00 on.
Traces: SC-13 (BOOK-007 AC-11)
Check: interact_page

**Scenario**: SC-14 — a time earlier than the lead time today is struck through and not a link
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00, so the two-hour lead time makes 09:00, 10:00 and 11:00 today unbookable; Lan Anh works 09:00–17:00 today.
**When**: the browser opens `/schedule`.
**Then**: in Lan Anh's list the 09:00, 10:00 and 11:00 elements are struck through and contain no `<a>` with an `href`; the 12:00 element is an `<a>` with an `href`.
Traces: SC-14 (BOOK-007 AC-12)
Check: interact_page

**Scenario**: SC-15 — a working day with every hourly time taken shows no links
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; Minh Thư works 13:00–21:00 on Thursday 17 December; live bookings exist for her at 13:00, 14:00, 15:00, 16:00, 17:00, 18:00, 19:00 and 20:00 on that date.
**When**: the browser opens `/schedule?day=2026-12-17`.
**Then**: every hourly start under Minh Thư (13:00 through 20:00) is struck through; her list contains no `<a>` element with an `href`.
Traces: SC-15 (BOOK-007 failure "Absent data")
Check: interact_page

**Scenario**: SC-16 — the chosen day's column is tinted
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; `/schedule` is open with day 16 chosen at a desktop width.
**When**: the page is measured.
**Then**: the table cells in the 16 December column have a computed background colour (`background-color`) that differs from the cells in the 17 December column, and the tint is the one the design uses for the chosen column.
Traces: SC-16 (BOOK-007 rule 3)
Check: measure_styles

**Scenario**: SC-16 — the tint follows the day picker
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; `/schedule` is open with day 16 chosen.
**When**: the visitor presses the 22 December control in the day picker.
**Then**: the computed background of the 22 December column in the table is the tint colour, and the computed background of the 16 December column is no longer the tint colour.
Traces: SC-16 (BOOK-007 rule 3)
Check: interact_page

**Scenario**: SC-17 — the database refuses connections; the page still draws the days and no uncaught error shows
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the database is made unavailable with `set_db_available` so both the availability read and the therapists read fail; the backend stays up.
**When**: the browser opens `/schedule`.
**Then**: the seven day labels and the heading "The week at a glance" are visible; no hourly time and no "Off" or shift hours are shown; the page shows no error overlay and no blank screen; the browser console reports no uncaught exception.
Traces: SC-17 (BOOK-007 failure "Upstream failure")
Check: render_url

**Scenario**: SC-18 — a time booked on the Book page is shown as taken at the next load
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; `/schedule` was opened and shows Minh Thư's 15:00 as a link; a booking for Minh Thư at 2026-12-16 15:00 is then written (the row the Book page writes, arranged with `set_db_state`, status `confirmed`).
**When**: the visitor reloads `/schedule`.
**Then**: Minh Thư's 15:00 is struck through and contains no `<a>` with an `href`.
Traces: SC-18 (BOOK-007 rule 5, BOOK-003 AC-1)
Check: interact_page

**Scenario**: SC-18 — a cancelled booking frees its time at the next load
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the booking for Minh Thư at 2026-12-16 15:00 from the previous case exists; its status is then changed to `cancelled` with `set_db_state`.
**When**: the visitor reloads `/schedule`.
**Then**: Minh Thư's 15:00 is an `<a>` with an `href` to `/book?therapist=minh-thu&date=2026-12-16&time=15:00`; it is not struck through.
Traces: SC-18 (BOOK-007 rule 5, BOOK-003 rule 4)
Check: interact_page

## Cases — contract (GET /v1/availability and GET /v1/therapists)

**Scenario**: contract — availability success shape
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the seeded therapists and settings exist.
**When**: `GET /v1/availability?minutes=60&days=7` is requested with no credentials.
**Then**: status `200`; header `Cache-Control: no-store`; the body has `minutes` 60, `from` "2026-12-16", `days` 7; `therapists` lists Lan Anh and Minh Thư in team order; each therapist has exactly seven `days` entries with consecutive dates from 2026-12-16 to 2026-12-22; each `times[]` entry has `start` in `HH:MM` and `is_free` as a boolean; Lan Anh's entry for Sunday 2026-12-20 has `times` as an empty array.
Traces: contract (GET /v1/availability §3.9 success response)
Check: fetch_url

**Scenario**: contract — availability refuses an undefined query field
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00.
**When**: `GET /v1/availability?minutes=60&days=7&customer=Thu%20Ha` is requested.
**Then**: status `400`; the error envelope has `error.code` "MALFORMED_REQUEST" and a detail with the code "UNKNOWN_FIELD" that names `customer`; the body contains no availability times.
Traces: contract (GET /v1/availability §2.5, §3.9 errors)
Check: fetch_url

**Scenario**: contract — availability refuses a visit length other than 60 or 90
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00.
**When**: `GET /v1/availability?minutes=45&days=7` is requested.
**Then**: status `422`; `error.code` "VALIDATION_FAILED"; the detail names the field `minutes` with the code "NOT_ONE_OF".
Traces: contract (GET /v1/availability §3.9 errors)
Check: fetch_url

**Scenario**: contract — availability refuses a day count outside 1–62 or a missing one
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00.
**When**: `GET /v1/availability?minutes=60&days=63` is requested, and then `GET /v1/availability?minutes=60` is requested with `days` absent.
**Then**: the first answers `422` with `error.code` "VALIDATION_FAILED" and the detail names `days` with the code "OUT_OF_RANGE"; the second answers `422` with `error.code` "VALIDATION_FAILED" and the detail names `days` with the code "REQUIRED".
Traces: contract (GET /v1/availability §3.9 errors)
Check: fetch_url

**Scenario**: contract — availability answers 503 when the database refuses connections
**Given**: the database is made unavailable with `set_db_available`; the backend stays up.
**When**: `GET /v1/availability?minutes=60&days=7` is requested.
**Then**: status `503`; `error.code` "UNAVAILABLE"; the body contains no availability times and no database detail.
Traces: contract (GET /v1/availability §3.9 errors; services §2.3)
Check: fetch_url

**Scenario**: contract — therapists collection is read fresh and holds no booking data
**Given**: the business's clock reads 2026-12-16T10:00:00+07:00; the seeded therapists exist.
**When**: `GET /v1/therapists` is requested with no credentials.
**Then**: status `200`; header `Cache-Control: no-store`; the body is a page of records in the collection's list shape (§3.5) with Lan Anh and Minh Thư, each carrying name, role, shift, days, days off and status; the body contains no booking field (no `customer`, `email`, `phone`, `note`, `price` or reference).
Traces: contract (GET /v1/{collection} §3.5; BOOK-007 rule 5; SC-13 via BOOK-007 AC-11)
Check: fetch_url

## Not checked here

- **SC-17, therapists-only failure.** The criterion says the table hours and therapists still render when only the availability request fails. No available instrument can make `GET /v1/availability` fail while `GET /v1/therapists` succeeds (both reads go to the same database, and a route cannot be stopped alone). The case above covers the whole-database failure only. The narrower case is unverified and needs an instrument that can fail one route. Raised as an ambiguity against the story.
- **SC-18, the booking made through the Book page itself.** The taken time is checked from a row written as the Book page writes it. Making the booking through the Book page (customer signed in, `POST /v1/bookings`) is checked by the story "Make a booking: bookings, free times and confirmation" and is not repeated here.
- **Signed-in visitor.** The story says the page works signed in as well as signed out. The criteria name only the signed-out case (SC-1), so no case is written for the signed-in state.

## Ambiguities raised against the story

1. SC-17 says "table hours and therapists still render" when "the reads fail". The story's failure table does not say whether this means every read or only the availability read. The cases above follow the broader reading (every read fails). Please confirm.
2. SC-3 and the contract (§3.9) both forbid a `status` field in the availability answer; the cases assert its absence. If a status is wanted on the page, the contract must change first.
