# Story — This week: the schedule from free times

Module: `booking` · Requirement: BOOK-007 (reads BOOK-003) · Priority: P1
Brief feature covered: "a schedule or programme, with the people in it".

## User story

As a **visitor** (signed out or signed in), I want to see which therapists work on which day this week and which of their times are still free, so that I can press a free time and land on the Book page with that therapist, day and time already chosen.

## Context

`pages/Schedule.tsx` is built in the approved design and reads `useCollection("bookings")` to compute free times in the browser. On the running site that list names people and answers 401 to a visitor. This story swaps the data source only: the design, copy and layout stay.

## In scope

- Schedule page reads **two** public things: the `therapists` collection (name, role, shift, days, days off, status) and `GET /v1/availability?minutes=60&days=7` (no `treatment`, no `therapist`, `from` omitted so it is the spa's today). One availability request per page load; the day picker does not refetch.
- Removing the `bookings` read and the browser-side `slotsFor(...)` computation from the page. Free/taken comes from `is_free` only.
- Hourly list: only starts on the hour (`HH:00`) of the 60-minute answer, as today.
- "Off" / "Not working this day." decided by the availability answer: a therapist-day with `times: []` is off (not that weekday, day off, or Away). Shift hours shown come from the therapist record.
- Free time link: `/book?therapist=<id>&date=<YYYY-MM-DD>&time=<HH:MM>` (no treatment).
- Works for a signed-out visitor; sends no credentials-dependent behaviour.
- Page-level privacy check: no booking id, reference, name, email, phone, note, price or status in any request or response the page makes.
- Empty/failed reads draw the page without times, as for no records (no new failure copy).

## Out of scope (with reason)

- The availability endpoint itself, its rules, and the Book page's handling of a time-without-treatment link: built by "Make a booking" (BOOK-001..003); this story only consumes them.
- Therapists collection list/get API: "Site data from the database".
- Choosing a treatment or length on this page: the link carries none; 90-minute times are not shown (BOOK-007 rule 4).
- New copy, new tokens, new components, layout changes: the design is approved; existing `pages.schedule.*` keys are reused.
- A failure or loading message: the design draws none (BOOK-007 failure table).
- Management of shifts and days off: `data` DATA-009; this page just reflects the change on reload.
- Roles: not applicable, public and read-only.

## UI scope

One screen, `/schedule`, states: default, day off (therapist row "Off" + "Not working this day."), day with taken times (struck through, not links). Day picker of seven days (today first, `?day=`), table "The week at a glance" from 768px, list under it. No visual change from the approved design; no backend files owned by this story beyond none (no new endpoint or table, per overview §7 row 7). Frontend files: `src/pages/Schedule.tsx`, its `src/lib/schedule.ts` client (availability fetch and mapping), and no new route (`/schedule` already mounted).

## Acceptance criteria

- SC-1 [BOOK-007 AC-1]: Opened signed out, `/schedule` loads with the seven days, the table and the day's list with times; no error and no redirect to sign in.
- SC-2 [BOOK-007 AC-1, BOOK-003 AC-2]: While the page loads, no request is made to `/v1/bookings` (or the `bookings` collection); the only data requests are the therapists collection and one `GET /v1/availability`.
- SC-3 [BOOK-007 AC-1, BOOK-003 AC-2]: Every availability response field the page keeps is a therapist id, a date, a start or `is_free`; the page's rendered markup and network responses contain no booking id, reference, customer name, email, phone, note, price or status.
- SC-4 [BOOK-007 AC-2]: With today Wednesday 2026-12-16 the seven days run Wed 16 … Tue 22 and today is chosen; the availability request has `minutes=60` and `days=7`.
- SC-5 [BOOK-007 AC-8]: Pressing day 22 adds `day=2026-12-22` to the address and the list shows 22 December's long date and times, without a new availability request; opening the address directly with a valid `?day=` selects that day; an invalid `?day=` falls back to today.
- SC-6 [BOOK-007 AC-3]: For Lan Anh (Mon–Sat, 09:00–17:00, off 2026-12-24) in the week of 2026-12-21 the table shows "09:00 – 17:00" Mon–Sat, "Off" on Sun, and "Off" on 24 Dec.
- SC-7 [BOOK-007 AC-4]: A therapist set to "Away" shows "Off" in all seven table cells and "Not working this day." in the list for any day.
- SC-8 [BOOK-007 AC-5]: Minh Thư (shift 13:00–21:00) on a working day lists hourly times 13:00 … 20:00 and nothing outside them.
- SC-9 [BOOK-007 AC-6]: With her 14:00 booked, 14:00 is struck through and is not a link; 15:00 is a link.
- SC-10 [BOOK-007 AC-7]: Pressing a free 15:00 for Minh Thư opens `/book?therapist=minh-thu&date=<the chosen day>&time=15:00`.
- SC-11 [BOOK-007 AC-9]: A therapist not working on the chosen day shows "Off" under the name and "Not working this day." with no times.
- SC-12 [BOOK-007 AC-10]: At 375px wide the table is not shown; the day picker and the list are.
- SC-13 [BOOK-007 AC-11]: After the owner changes a therapist's shift, reloading the page shows the new hours and times (no caching: data is read fresh on each load).
- SC-14 [BOOK-007 AC-12]: A time today earlier than the lead time (`is_free: false`) is struck through and not a link.
- SC-15 [BOOK-007 failure "Absent data"]: A therapist working that day with every hourly time taken shows all times struck through and no links.
- SC-16 [BOOK-007 rule 3]: The chosen day's column in the table is tinted, and follows the day picker.
- SC-17 [BOOK-007 failure "Upstream failure"]: When the availability request fails (network or 5xx), the page still renders the days, table hours and therapists with no times and no uncaught error.
- SC-18 [BOOK-007 rule 5]: A booking made on the Book page for a time is shown as taken on this page at its next load; a cancelled one is free again.

## Assumptions decided

- "Off" is read from the availability answer (empty `times`), so Away, day off and non-working weekday never need the page to repeat the rules (single source: BOOK-003 rule 3).
- One request for the whole week at 60 minutes; the list does not offer half-hour starts.
- The therapists read is the same public collection the rest of the site uses.

## Dependencies

- Depends on "Make a booking: bookings, free times and confirmation" (`GET /v1/availability`, and the Book page accepting a link with therapist, date and time).
- Depends on "Site data from the database" (therapists collection served from the API; `src/data` calling it).
- No account or key needed. No new migration (erd: stories 4–7 add none).

## Risks

None touching money, stock or customer data: the page is read-only and the availability answer carries no personal data (SC-2, SC-3).
