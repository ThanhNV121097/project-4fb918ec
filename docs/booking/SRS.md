# SRS — Booking

Module: `booking`
Design: [View the approved design](http://localhost:9400)
Design system: `design/design-system.md`

## 1. Purpose

A guest books a treatment with a chosen therapist (or any free one) in a 60 or 90 minute slot between 9:00 and 21:00, sees the booking again, and cancels it online until the spa's cut-off; any visitor can see the week's working therapists and free times. The spa gets bookings that cannot clash, with no payment taken online. Without it the spa's main promise — "book online" — does not work.

## 2. Actors

| Actor | Who they are | What they may do in this module |
|---|---|---|
| Visitor | Not signed in | Read free and taken times (no names); build a booking on the Book page; is sent to sign in to confirm |
| Customer | Signed in, role `customer` | Everything a visitor may; confirm a booking; read and cancel their own bookings only |
| Owner / admin | Role `admin` | Read every booking; change status and details in the management area (`data` DATA-009) |

## 3. Scope

**In scope** — by plan title:

- Make a booking: bookings, free times and confirmation
- Your account: your bookings and cancelling
- This week: the schedule from free times

**Out of scope**

- Online payment — deliberately not built: "Nothing is paid online." Guests pay at the spa after the treatment; a booking never records a payment.
- Confirmation email — drawn on the confirmation page inside the "Coming soon" wrapper, unusable; sending it needs an email service and the owner's account, so it is offered after launch.
- Changing a booking's time online — not drawn; the page's "Change or cancel" leads to the account where a booking is cancelled and booked again, and inside the cut-off the terms say to call.
- Buying a set or plan online — sets are bought at the spa (SITE-007).
- Sign-in and registration — `auth`. The list/get rule for bookings (a customer sees only their own) is general: `data` DATA-007.
- Managing bookings, therapists' hours and the booking rules — `data` DATA-009.

## 4. Functional requirements

### 4.1 Make a booking: bookings, free times and confirmation

**Requirement BOOK-001 — Confirm a booking**

*As a* customer, *I want to* confirm a treatment with a therapist at a free time, *so that* the time is mine and shown in my account.

Behaviour:

1. "Confirm booking" (shown to a signed-in customer once a treatment, a time, a name and a phone number are given) saves the booking and opens the confirmation page for it (BOOK-004). The button reads "Booking…" while saving.
2. A guest who is not signed in sees "Sign in to confirm" instead; it opens `/sign-in?next=<the Book page's address with every choice>`, and after signing in (or registering) the guest returns to the same Book page with the same choices, still half-made.
3. The server takes from the request only: the treatment, the length in minutes, the therapist, the day, the start time, the guest's name, phone and note. It sets everything else: the reference (`ST-` followed by a number that starts at 1001 and goes up by one, never reused), the status ("Confirmed" when the Booking rules' "Confirm bookings at once" is on, otherwise "Waiting for us"), the end time (start plus length), the price (the treatment's price for the chosen length), when it was booked, and the customer's email and account from the session. An email, status, price or reference in the request is ignored.
4. The server refuses, with 409 and a message naming the reason, a choice that cannot be booked: a time outside the spa's opening hours, or beyond the therapist's shift, or not one of the offered start times; a day sooner than the booking rules' lead time or later than their days-ahead; a length the treatment does not offer; a therapist who does not give that kind of care, who is "Away", who does not work that weekday, or who has the day off; and a time that overlaps another live booking (status Waiting, Confirmed or Completed) of that therapist, leaving less than the booking rules' gap between them. A treatment that is not "Bookable" is refused with 422.
5. Two guests who confirm the same therapist at overlapping times at the same moment: exactly one is saved; the other receives 409.
6. The Book page shows "Somebody has just taken that time. Please choose another." in the booking tile when the server answers 409; the choices stay, the times shown refresh, and nothing is saved.
7. A booking can be added by a signed-in customer only, through `POST /v1/bookings`. Without a session the answer is 401; with an owner's or admin's session it is 403 and nothing is saved — the owner and admins never add a booking, so none of rules 3 to 5 is ever applied to them, and the management area has no "Add" for bookings (`data` DATA-009). The owner changes or deletes bookings only (`data` DATA-004). A customer may add at most 20 an hour; the 21st answers 429 (`data` DATA-006 AC-3, and AC-27 here). Checks run in this order: session (401), role (403), rate limit (429), malformed fields (422), choice rules (409).
8. The guest's name is required (up to 80 characters), the phone is required (up to 30), the note is optional (up to 300). The note is hidden from everyone but the customer and the owner.
9. When the owner or an admin is signed in, the Book page still lets them choose a treatment, therapist and time (so they can see the free times), but the tile's button reads "Confirm booking" and is disabled, with the line "Bookings are made from a customer account. Sign in as a customer to book." (words not in the approved design: see §7). It never sends a request to add a booking.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A signed-in customer with a free 60-minute Signature Lotus Facial slot at 14:00 | They enter a name and a phone and press "Confirm booking" | A booking exists with the customer's email, status "Confirmed" (auto-confirm on), end 15:00, the treatment's 60-minute price and the next reference after the last; the browser opens `/booking/<id>` |
| AC-2 | "Confirm bookings at once" is off | The same | The status is "Waiting for us" |
| AC-3 | The request also sends `status: "completed"`, `price: 1`, `email: "x@y.z"`, `reference: "ST-1"` | It is saved | The stored status, price, email and reference are the server's |
| AC-4 | A guest who is not signed in | The Book page shows its tile | The button reads "Sign in to confirm" and the page shows the line "You sign in to confirm, so the booking is kept in your account and you can cancel it there. Your choices are kept while you do." with "Sign in" and "Create an account" |
| AC-5 | The same guest, with a treatment, therapist, day and time chosen | They sign in from the button | They land on the same Book page with the same treatment, therapist, day and time chosen |
| AC-6 | A booking 14:00–15:00 for Lan Anh, a gap of 15 minutes and starts every 30 minutes | A 60-minute booking is requested for her at 15:00, then at 15:30 | 15:00 is refused with 409 (less than 15 minutes after the booked one); 15:30 is accepted |
| AC-7 | The same booking | A 60-minute booking is requested for her at 13:00, then at 12:30 | 13:00 is refused with 409 (it would end less than 15 minutes before the booked one); 12:30 is accepted |
| AC-7a | A start of 15:10 when starts are every 30 minutes | It is requested | 409 (not one of the offered start times) |
| AC-8 | The first booking is `cancelled` | The same time is requested | It is accepted |
| AC-9 | Two requests for the same therapist and time are sent at once | Both are handled | Exactly one booking exists; the other answer is 409 |
| AC-10 | A time of 21:30 for 60 minutes (the spa closes at 21:00) | It is requested | 409 |
| AC-11 | A therapist whose shift ends at 17:00 | A 90-minute booking at 16:00 is requested | 409 |
| AC-12 | A therapist with a day off on 2026-12-24 | A booking on that day | 409 |
| AC-13 | A therapist set to "Away" | Any booking for them | 409 |
| AC-14 | A therapist who does not work on Sundays | A booking on a Sunday | 409 |
| AC-15 | The lead time is 120 minutes and it is 10:00 | A booking at 11:00 today | 409; one at 12:00 is accepted |
| AC-16 | Days ahead is 30 | A booking 31 days from today | 409 |
| AC-17 | A treatment with only 60 minutes | A 90-minute booking | 409 |
| AC-18 | A facial therapist | A body-massage booking with them | 409 |
| AC-19 | A draft treatment | Any booking | 422 |
| AC-20 | No session | `POST /v1/bookings` | 401 |
| AC-21 | The page | A 409 is received | "Somebody has just taken that time. Please choose another." shows in the tile and nothing is saved |
| AC-22 | A name empty or a phone empty | The page is read | "Confirm booking" is disabled with the line "Add your name and phone number to confirm." |
| AC-23 | A note of 301 characters | It is sent | 422 naming `note`; the page's note box stops at 300 |
| AC-24 | The button is pressed | The save runs | The button reads "Booking…" and is disabled |
| AC-25 | The owner's or an admin's session, a valid free choice | `POST /v1/bookings` | 403 and no booking is saved, whether or not the choice would have been accepted for a customer |
| AC-26 | The owner or an admin signed in | The Book page has a treatment, therapist, day and time chosen | "Confirm booking" is disabled, the line "Bookings are made from a customer account. Sign in as a customer to book." shows, and pressing the button sends nothing |
| AC-27 | A customer who has added 20 valid bookings in the last hour | A 21st valid booking is requested | 429 and nothing is saved (the same limit as `data` DATA-006 AC-3); on the page the tile shows "Too many attempts. Please try again later." |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | No session | The page shows "Sign in to confirm"; the server answers 401 (AC-4, AC-20) |
| Not permitted | Owner or admin session | The page's button is disabled with the customer-account line; the server answers 403 (AC-25, AC-26) |
| Conflict | Time taken while the page was open, or a refused choice | 409; "Somebody has just taken that time. Please choose another."; free times refresh (AC-21) |
| Invalid input | Missing or too long name, phone or note; unknown field; a treatment, therapist or day that does not exist | 422 naming the field |
| Boundary | A booking that ends exactly at closing or at the end of the shift; a day exactly days-ahead away; a start exactly lead-time away | Accepted |
| Rate limit | 21st booking in an hour by one customer | 429 (AC-27) |
| Upstream failure | The server cannot be reached or answers 5xx | Nothing is saved; the button returns to "Confirm booking" and the tile shows "We could not save your booking. Please try again, or call us." (words not in the approved design: see §7) |

**Data touched**

| Field | Type | Required | Rule |
|---|---|---|---|
| reference | text | set by server | `ST-` + number from 1001, unique, up to 20 characters |
| customer | text | yes | guest's name, up to 80 |
| email | text | set by server | the signed-in account's email, up to 120 |
| phone | text | yes | up to 30 |
| note | text | no | up to 300 |
| treatment | reference | yes | a "Bookable" treatment |
| minutes | number | yes | one of the treatment's lengths (60 or 90) |
| therapist | reference | yes | gives the treatment's kind of care, taking bookings |
| date | text | yes | `YYYY-MM-DD`, the spa's local day |
| start | text | yes | `HH:MM`, one of the offered start times |
| end | text | set by server | start + minutes |
| price | price (VND) | set by server | the treatment's price for that length |
| status | text | set by server | Waiting for us / Confirmed (on creation) |
| placed_at | text | set by server | when it was booked |
| account | reference | set by server | the signed-in customer |

**Requirement BOOK-002 — Choose a treatment, a therapist and a time**

*As a* visitor, *I want to* choose what, who and when in four short steps and see the booking fill in beside them, *so that* I know exactly what I am booking before I confirm.

Behaviour:

1. `/book` shows "Book a treatment" with the aside "Pay at the spa, after your treatment.", four numbered steps (01–04) and a tile that fills in at the right.
2. **01 Choose a treatment**: every "Bookable" treatment, grouped under its kind of care, as a tile with a small picture, name, its lengths ("60 / 90 min") and price. Choosing one shows "<name>, <minutes> min" at the step's head. When it has more than one length a "Length" picker offers "60 min · price" and "90 min · price".
3. **02 Choose who**: "Choose a treatment first." until a treatment is chosen; then "Any available" ("Whoever is free at that time") and one tile per therapist who gives that kind of care and is taking bookings (initial, short name, role).
4. **03 Choose a time**: "Choose a treatment first." until a treatment is chosen; then a day picker of today and as far ahead as the Booking rules' days-ahead (the first 14 days, then "Show more days"), where a day with nobody free is shown and cannot be chosen; then the free start times of the chosen day (the taken ones struck through and not selectable). With no free day, "Nobody is free for that in the coming days. Try another therapist." shows. The head shows "<date> · <time>" once a time is chosen.
5. **04 Your details**: "Your name" (filled from the account when signed in), "Phone number" and "Anything we should know (optional)". A visitor who is not signed in also sees the sign-in panel of BOOK-001.
6. Choices live in the address (`?treatment=`, `?minutes=`, `?therapist=`, `?date=`, `?time=`), so a half-made booking is a link. A choice that stops being valid (a time somebody took, a therapist who does not give that care) stops counting. A link that arrives with a therapist, a day and a time but no treatment (from This week) keeps the therapist and the day once a treatment is chosen, and keeps the time when it is still free for that treatment and length.
7. With "Any available" and a chosen time, the booking is made with the first qualified therapist, in the team's order, who is free at that time; the tile shows "Any available" until a time is chosen and then that therapist's name.
8. The tile ("Your booking") shows: the treatment's second picture (or first), its kind of care and name, "Not chosen yet" in place of what is missing, the day and the time range, the therapist, the length in minutes, "To pay at the spa" with the price (a dash until a treatment is chosen), "Nothing is paid online." and "Free cancellation until N hours before" (N from the Booking rules); before anything is chosen it reads "Your booking will appear here as you choose."
9. The button reads "Sign in to confirm" (not signed in), "Confirm booking" (signed in), "Booking…" while saving; while it is disabled the line beneath says "Choose a treatment, a therapist and a time to confirm." until a time is chosen, then "Add your name and phone number to confirm."

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Bookable treatments of four kinds | `/book` is opened | Tiles are grouped under four kind headings; a draft treatment is not shown |
| AC-2 | The page | The visitor chooses a treatment with 60 and 90 minutes | The "Length" picker shows both with their prices; the tile and the price follow the chosen length |
| AC-3 | No treatment chosen | Steps 02 and 03 are read | Each shows "Choose a treatment first." |
| AC-4 | A facial treatment chosen | Step 02 is read | "Any available" and only therapists who give facials and are taking bookings are listed |
| AC-5 | A therapist chosen | Step 03 is read | Only days and start times when that therapist is free can be chosen |
| AC-6 | Days ahead is 30 | Step 03 is read | 14 days show with "Show more days"; pressing it shows all 31 days |
| AC-7 | A day on which nobody is free | The day picker is read | The day is shown and cannot be chosen |
| AC-8 | A day with a booked 14:00 | The times are read | 14:00 is struck through and cannot be chosen |
| AC-9 | No day has a free time | Step 03 is read | "Nobody is free for that in the coming days. Try another therapist." |
| AC-10 | A treatment, therapist, day and time chosen | The address is read | It holds `treatment`, `therapist`, `date` and `time`; opening the same address shows the same choices |
| AC-11 | "Any available" and 10:00 chosen when only Lan Anh is free then | The tile is read | The therapist shown is Lan Anh |
| AC-12 | Nothing chosen | The tile is read | "Your booking will appear here as you choose.", "Not chosen yet" in the when and who rows, a dash as the price, "Nothing is paid online." and "To pay at the spa" |
| AC-13 | A treatment, a time chosen, name and phone empty | The button is read | Disabled, and "Add your name and phone number to confirm." |
| AC-14 | Nothing chosen | The button is read | "Choose a treatment, a therapist and a time to confirm." |
| AC-15 | Booking rules' cancel hours 4 | The tile is read | "Free cancellation until 4 hours before" |
| AC-16 | `/book?therapist=lan-anh&date=2026-12-18&time=10:00` (from This week) | A treatment she gives is chosen | The therapist and day are still chosen; 10:00 stays chosen when it is free for that treatment's length, otherwise no time is chosen |
| AC-17 | A signed-in customer named Linh Trần | Step 04 is read | "Your name" holds "Linh Trần" |
| AC-18 | The page | The aside is read | "Pay at the spa, after your treatment." |
| AC-19 | A signed-in customer | The button is read | It reads "Confirm booking" |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Absent data | No free day | "Nobody is free for that in the coming days. Try another therapist." (AC-9) |
| Invalid input | An address naming a treatment, therapist, day or time that does not exist or cannot be booked | The choice is ignored and the step shows as unchosen |
| Boundary | Today, and the last day allowed by days-ahead | Both can be chosen when something is free |

**Data touched** — treatments, categories, therapists, settings (read); the availability read (BOOK-003).

**Requirement BOOK-003 — Free times, without names**

*As a* visitor, *I want to* see which times are free without anyone's name appearing, *so that* I can pick a time and no guest's privacy is exposed.

Behaviour:

1. A public read (no session needed; its path is fixed in the service design) answers, for a length in minutes, optionally one treatment and optionally one therapist, a first day and a number of days: for each therapist and each day, the start times offered with free or taken for each. A therapist who does not work that day has no times. When a treatment is given, only therapists who give its kind of care and are taking bookings are included.
2. The offered start times of a therapist and day are: every "Start times every" minutes from the later of the spa's opening and the therapist's shift start, up to the last start at which the length still ends by the earlier of closing and the therapist's shift end.
3. A time is **free** when its day is neither before the lead time nor beyond days-ahead, the therapist is taking bookings and works that weekday and does not have the day off, and no live booking (Waiting, Confirmed, Completed) of that therapist is within the gap; otherwise it is **taken**. The same rule decides BOOK-001, so a time shown as free is always bookable at that moment.
4. A cancelled or no-show booking frees its time at once.
5. The answer holds only: therapist ids, days, start times and free/taken. It holds no booking id, reference, name, email, phone, note, price or status.
6. The Book page and This week read this endpoint and never the bookings list.
7. All days and times are the spa's local day and clock.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A signed-out visitor | The free times are read | 200 with times; no credentials needed |
| AC-2 | A booking by "Linh Trần", 0905 000 000, note "allergic" | The response is searched for those words, the email and the reference | None appears; neither a booking id nor a status |
| AC-3 | Opening 09:00, step 30, 60 minutes, a therapist on 13:00–21:00 | Her times for a day are read | They run 13:00, 13:30 … 20:00 |
| AC-4 | The same with 90 minutes | Her times are read | They run 13:00 … 19:30 |
| AC-5 | A therapist with a day off or "Away" | Her times for that day are read | None |
| AC-6 | A booking 14:00–15:00, a gap of 15 minutes, starts every 30 minutes and a length of 60 | Her times are read | 12:30 and 15:30 are free; 13:00, 13:30, 14:00, 14:30 and 15:00 are taken |
| AC-7 | The booking is then cancelled | The times are read | 14:00 is free |
| AC-8 | The lead time is 120 minutes and it is 10:00 | Today's times are read | Starts before 12:00 are taken |
| AC-9 | A treatment given | The response is read | Only therapists who give that kind of care are present |
| AC-10 | The owner edits a shift, a day off, a status or the booking rules | The times are read next | They follow the edit |
| AC-11 | A time shown free | It is booked at that moment (BOOK-001) | It is accepted |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Invalid input | A length that is not 60 or 90, an unknown treatment or therapist, a bad date | 422 naming the parameter |
| Empty result | Nobody works in the range | An empty list for each therapist, 200 |

**Data touched** — therapists, settings, treatments (read); bookings' therapist, date, start, end and status only, never personal fields.

**Requirement BOOK-004 — The booking's confirmation page**

*As a* customer, *I want to* see my saved booking with where to come and who to ask, *so that* I know it is real and I can find the spa.

Behaviour:

1. `/booking/<id>` shows the saved booking, to its own customer and to the owner only. A guest is sent to `/sign-in?next=/booking/<id>`. Anyone else, and an id that does not exist, sees "We cannot find that booking." with a "Book a treatment" button to `/book`.
2. At the top: "Booking <reference>"; the answer by status — "You are booked." (Confirmed), "We have your request." (Waiting for us), "Thank you for coming." (Completed), "This booking is cancelled.", "This booking was missed." (No-show); and the long date with the start and end times; a calendar tile with the day, month and weekday (from 1024px wide).
3. A line of four steps — "Requested", "Confirmed", "Your visit", "Paid at the spa" — marks where the booking is for statuses Waiting, Confirmed and Completed; it is not shown for Cancelled and No-show.
4. A tile summarises the booking (treatment, kind, day and time, therapist, length, "To pay at the spa" with the price, "Nothing is paid online.") with a "Change or cancel" button to `/account`.
5. "Where to come" shows the address `25 An Thượng 2, Ngũ Hành Sơn, Đà Nẵng` with "Get directions" (Google Maps directions); "Who to ask" shows the phone (dials), Zalo (opens a chat) and email; "Before you come" shows the treatment's before-and-after text and "Free cancellation until N hours before your start."; a map of the address.
6. "A confirmation by email, with the time and the address." is drawn dimmed with the label "Coming soon" and cannot be used: no email is sent.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Customer A with a Confirmed booking | `/booking/<id>` is opened as A | The reference, "You are booked.", the date and time range, the four steps with "Confirmed" marked, and the summary tile show |
| AC-2 | The booking is Waiting | The page is opened | "We have your request." and "Requested" marked |
| AC-3 | The booking is Cancelled | The page is opened | "This booking is cancelled." and no steps line |
| AC-4 | No session | `/booking/<id>` is opened | The browser goes to `/sign-in?next=/booking/<id>` |
| AC-5 | Customer B | A's booking is opened | "We cannot find that booking." and a "Book a treatment" button |
| AC-6 | The owner's session | Any booking is opened | It is shown |
| AC-7 | An id that does not exist | The page is opened | "We cannot find that booking." |
| AC-8 | The booking | The foot of the page is read | Address, "Get directions", phone, Zalo, email, the treatment's before-and-after text, "Free cancellation until 4 hours before your start.", the map, and the dimmed "Coming soon" email line are present |
| AC-9 | The owner's details | The page is read | Phone, Zalo and email read `0905 123 456`, `0905 123 456`, `hello@sentrangspa.vn` |
| AC-10 | The dimmed email line | It is pressed | Nothing happens; no email is sent |
| AC-11 | The booking | "Change or cancel" is pressed | The browser opens `/account` |
| AC-12 | A booking just saved by BOOK-001 | The page opens after it | It shows that saved booking, with the server's reference and end time |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not found | Unknown id, or another customer's booking | The "We cannot find that booking." state (AC-5, AC-7); the server answers 404 |
| Not permitted | No session | Redirect to sign in (AC-4); the server answers 401 |

**Data touched** — the booking, its treatment and therapist (read), settings (cancel hours).

### 4.2 Your account: your bookings and cancelling

**Requirement BOOK-005 — Cancel a booking**

*As a* customer, *I want to* cancel an upcoming booking until the cut-off, *so that* the spa can give the time to someone else.

Behaviour:

1. A dedicated action cancels the booking: it is allowed to the booking's own customer when the booking is Waiting or Confirmed and its start is at least the Booking rules' cancel hours away. It sets the status to Cancelled and frees the time at once (BOOK-003).
2. After the cut-off, or for a booking that is already Cancelled, Completed or No-show, it is refused with 409 and nothing changes. For another customer's booking, or an id that does not exist, it answers 404. Without a session it answers 401.
3. The action changes only the status. It does not accept any other change and a customer cannot change a booking in any other way.
4. On the account page, an upcoming booking that may be cancelled has a "Cancel" button. Pressing it opens a question, "Cancel <treatment>, <date> <time>?", with "Keep it" and "Cancel booking". "Keep it" closes the question and changes nothing; "Cancel booking" calls the action; the booking leaves "Coming up" and appears under "Earlier visits" with the status "Cancelled".
5. A booking inside the cut-off has no "Cancel" button; the card shows "It is too late to cancel online. Please call 0905 123 456". When the server refuses a cancel because the cut-off has passed, the page refreshes the booking and shows that same line.
6. The owner changes a booking's status in the management area (`data` DATA-009), and is not limited by the cut-off.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A customer's Confirmed booking 3 days away; cancel hours 4 | They press "Cancel" then "Cancel booking" | The status is Cancelled; the booking is under "Earlier visits" with "Cancelled"; "Coming up" is one fewer |
| AC-2 | The same | The free times are read | The cancelled time is free again and can be booked by someone else |
| AC-3 | The question is open | "Keep it" is pressed | The question closes; the booking is unchanged |
| AC-4 | A booking exactly 4 hours away | The cancel is requested | Accepted |
| AC-5 | A booking 3 hours 59 minutes away | The page is read, and the action is called | No "Cancel" button, the line "It is too late to cancel online. Please call 0905 123 456"; the action answers 409 |
| AC-6 | A Waiting booking 3 days away | The cancel is requested | Accepted |
| AC-7 | A Cancelled booking | The cancel is requested | 409 |
| AC-8 | Customer B | The cancel of A's booking is requested | 404 and A's booking is unchanged |
| AC-9 | No session | The cancel is requested | 401 |
| AC-10 | A customer | `PUT /v1/bookings/<own id>` with `status: "cancelled"` | 403 (cancelling is only through the action) |
| AC-11 | The owner changes cancel hours from 4 to 24 | A booking 10 hours away is read | It shows the too-late line |
| AC-12 | The last booking in "Coming up" is cancelled | The page is read | The empty panel shows (BOOK-006 AC-5) |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | No session | 401 |
| Not found | Another customer's or an unknown booking | 404 |
| Conflict | After the cut-off, or already not live | 409; the page refreshes and shows the too-late line (AC-5, AC-7) |
| Boundary | Exactly at the cut-off | Accepted (AC-4) |
| Upstream failure | The server cannot be reached | Nothing changes; the question stays open and the booking stays in "Coming up" |

**Data touched** — booking status; settings' cancel hours.

**Requirement BOOK-006 — Your account: your bookings**

*As a* customer, *I want to* see the bookings still to come and the earlier ones, *so that* I can find, view or cancel them.

Behaviour:

1. `/account` shows "Signed in", "Welcome back, <first name>." (the last word of the account's name), the account's email and a "Sign out" link. A guest is sent to `/sign-in?next=/account`.
2. "Coming up" with a count lists the customer's own Waiting and Confirmed bookings whose time has not passed, soonest first. Each card shows a calendar tile (weekday, month, day), the treatment's name, "<start>–<end> · <minutes> min · <therapist>", "<reference> · <price> to pay at the spa", a "View" link to `/booking/<id>`, and either the "Cancel" button or the too-late line (BOOK-005).
3. With nothing coming up: "Nothing booked yet." and "Pick a treatment, a therapist and a time. It takes about two minutes." with a "Book a treatment" button to `/book`.
4. "Book again" shows up to four favourite treatments as cards.
5. "Earlier visits" is shown only when the customer has any: a table (When, Treatment, Therapist from 768px, Status, Price) of every other booking, newest first, with the status Completed, Cancelled, Missed (No-show), or Waiting/Confirmed for a time that passed before the owner marked it. A past Waiting booking reads "Waiting" and a past Confirmed one reads "Confirmed" (the design's own status words, no new label), until the owner marks it Completed or No-show.
6. The page reads the customer's own bookings only, page by page until all are loaded; the server matches them on the account (DATA-007). A customer never sees another customer's booking.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Customer Linh Trần with 2 upcoming and 3 earlier bookings | `/account` is opened | "Welcome back, Trần." (her last word), the email, "Coming up 2" with two cards, "Earlier visits" with three rows |
| AC-2 | Another customer has bookings | The same page | None of theirs appears |
| AC-3 | A request to the bookings list carrying another customer's email | It is sent | Still only the signed-in customer's |
| AC-4 | A Waiting booking in the future | The page is read | It is in "Coming up" and has "Cancel" |
| AC-5 | No upcoming booking | The page is read | "Nothing booked yet.", its line and a "Book a treatment" button to `/book` |
| AC-6 | A guest | `/account` is opened | The browser goes to `/sign-in?next=/account` |
| AC-7 | The page | "Sign out" is pressed | The session ends |
| AC-8 | A card in "Coming up" | "View" is pressed | `/booking/<id>` opens |
| AC-9 | 130 bookings of the customer | The page is read | All 130 are reachable (the page loads further pages) |
| AC-10 | A customer with no past booking | The page is read | "Earlier visits" is not shown |
| AC-11 | Favourite treatments exist | The page is read | "Book again" shows up to four cards |
| AC-12 | A booking from yesterday | The page is read | It is under "Earlier visits", not "Coming up" |
| AC-13 | A Missed booking | The page is read | Its status reads "Missed" |
| AC-14 | A Confirmed booking and a Waiting booking whose times passed yesterday | The page is read | Both are under "Earlier visits", reading "Confirmed" and "Waiting" |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | No session | Redirect to sign in (AC-6); the server answers 401 |
| Not found | Another customer's booking id on the confirmation page | The not-found state of BOOK-004 |
| Empty result | No upcoming bookings | The empty panel (AC-5) |

**Data touched** — bookings (own), treatments (name), therapists (name), settings (cancel hours).

### 4.3 This week: the schedule from free times

**Requirement BOOK-007 — This week**

*As a* visitor, *I want to* see who works on which day this week and the times still free, *so that* I can pick a therapist and a time and go to book it.

Behaviour:

1. `/schedule` shows "This week" with the aside "Who is in, and when they are free." and the line "Pick a day, then press a free start time to book it with that therapist. Each visit is 60 or 90 minutes."
2. A row of the next seven days (today first) lets the visitor pick a day (kept in `?day=`); the first day is chosen by default.
3. From 768px a table, "The week at a glance", shows each therapist's row (initial, short name, role) and for each of the seven days either the shift hours ("09:00 – 17:00") or "Off", for a day the therapist does not work (not that weekday, on a day off, or Away). The chosen day's column is tinted.
4. Beneath it, the chosen day's long date heads a list with "Press a time to book it."; each therapist shows initial, short name, hours or "Off", and either "Not working this day." or the hourly start times (those on the hour) of a 60-minute visit: a free time is a link to `/book?therapist=<id>&date=<day>&time=<start>`, a taken time is struck through and not a link.
5. The page reads the therapists and the free times (BOOK-003) only. It never reads the bookings list and no other booking data reaches the browser, and it loads for a signed-out visitor.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A signed-out visitor | `/schedule` is opened | The page loads with the week and times; no request to the bookings list is made and no booking field other than free/taken reaches the browser |
| AC-2 | Today is Wednesday 2026-12-16 | The page is read | The seven days run Wed 16 … Tue 22, with today chosen |
| AC-3 | Lan Anh works Mon–Sat, 09:00–17:00, off on 2026-12-24 | Her row is read for the week of 2026-12-21 | Her hours show on Mon–Sat, "Off" on Sun, and "Off" on 24 Dec |
| AC-4 | A therapist set to "Away" | The week is read | Every day shows "Off" for her |
| AC-5 | Minh Thư (shift 13:00–21:00) on a working day | Her list for the day is read | The hourly times 13:00 … 20:00 appear |
| AC-6 | A booked 14:00 for her | The day is read | 14:00 is struck through and not a link; 15:00 is a link |
| AC-7 | A free 15:00 | It is pressed | `/book?therapist=minh-thu&date=<day>&time=15:00` opens |
| AC-8 | The day 22 | It is pressed | The address gains `day=2026-12-22` and the list is that day's |
| AC-9 | A therapist not working on the chosen day | The list is read | "Off" and "Not working this day." with no times |
| AC-10 | A 375px-wide window | The page is read | The table is not shown; the day picker and the list are |
| AC-11 | The owner changes a therapist's shift | The page reloads | The hours and times follow |
| AC-12 | A time before the lead time today | The day is read | It is struck through |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Absent data | A therapist with no free hourly time that day | Their times are all struck through, none is a link |
| Not applicable | Roles | Not applicable: the page is public and read-only |
| Upstream failure | The reads fail | The page is drawn without times, as for no records (the design draws no failure state) |

**Data touched** — therapists (name, role, days, shift, days off, status), free times (BOOK-003).

## 5. Screens

| Screen | Section in the design | Functions it serves | States that must exist |
|---|---|---|---|
| Book (`/book`) | Book a treatment | BOOK-001, BOOK-002, BOOK-003 | default, a time refused ("Somebody has just taken that time."), saving ("Booking…"), signed-out (sign-in panel and "Sign in to confirm"), no free day |
| Booking (`/booking/:id`) | Your booking | BOOK-004 | default per status (Waiting, Confirmed, Completed, Cancelled, No-show), not found ("We cannot find that booking.") |
| Your account (`/account`) | Your account | BOOK-005, BOOK-006 | default, empty ("Nothing booked yet."), cancel question open, too-late line |
| This week (`/schedule`) | This week | BOOK-007 | default, day off, day with taken times |

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Concurrency | Two confirmations of the same therapist and overlapping times, sent together: exactly one is saved, the other answers 409 |
| Time | Days, times, lead time, cut-off and days ahead are on the spa's local clock (UTC+7) |
| Privacy | The free-times answer contains no booking id, name, contact or note; a customer's list contains only their own bookings; the owner reads all |
| Consistency | A time shown free is accepted by the booking endpoint at that moment; a cancel frees its time in the next read |
| Responsive | The Book page works from 320px wide; its tile sits below the steps below 1024px |
| Accessibility | Choices are radio groups with labelled tiles; disabled days and times cannot be chosen by keyboard; the cancel question is an alert dialog |
| Localisation | Copy in English; prices in dong; times 24-hour |

## 7. Dependencies and assumptions

- **Depends on:** `data` for the bookings table and the list/get/write rules (DATA-001, DATA-004, DATA-006, DATA-007); `auth` for the session; `site` for the pages that link here.
- **Assumption:** the choice rules of BOOK-001 point 4 answer 409 (the plan's wording), and malformed or missing fields 422; the Book page shows the same "taken" line for every 409.
- **Assumption:** a Waiting booking holds its therapist's time (it does in the design) and, unlike the design's account page, appears under "Coming up" and may be cancelled; with "Confirm bookings at once" on, as seeded, none is ever Waiting. ⚠️ Accepted for the owner: if the owner turns auto-confirm off, a guest can cancel a booking the owner has not yet answered.
- **Assumption:** "Any available" picks the first qualified therapist, in the team's order, who is free at the chosen time.
- **Assumption:** the time from This week is kept when it is still free for the chosen treatment and length, otherwise dropped.
- **Assumption:** a customer's guest name and phone on a booking are as typed on the form and may differ from the account's.
- **Assumption:** a customer may hold at most 20 bookings created per hour (DATA-006).
- **Assumption:** only a customer account adds a booking (BOOK-001 rule 7): the owner and admins get 403 and the Book page shows them a disabled button with "Bookings are made from a customer account. Sign in as a customer to book." (a new word, with the 429 line "Too many attempts. Please try again later." reused on the Book tile, added to `content.json` by the story). ⚠️ Accepted for the owner: the owner cannot add a booking for a guest who phones; the Bookings list has no "Add", so such a booking is made from a customer account.

| Open question | Proposed default | Who decides |
|---|---|---|
| What does the Book page say when saving fails for a reason that is not a taken time (server down)? The design draws only the "taken" line | "We could not save your booking. Please try again, or call us." in the same place, nothing saved | Stakeholder |
| May a guest cancel a booking that is still Waiting for the owner? | Yes, until the cut-off, like a Confirmed one | Stakeholder |

## 8. Traceability

| Plan item | Requirement ids | Test cases |
|---|---|---|
| Make a booking: bookings, free times and confirmation | BOOK-001, BOOK-002, BOOK-003, BOOK-004 | `test-cases/make-a-booking-bookings-free-times-and-confirmation.md` |
| Your account: your bookings and cancelling | BOOK-005, BOOK-006 | `test-cases/your-account-your-bookings-and-cancelling.md` |
| This week: the schedule from free times | BOOK-007 | `test-cases/this-week-the-schedule-from-free-times.md` |
