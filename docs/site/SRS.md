# SRS — Site (the public pages)

Module: `site`
Design: [View the approved design](http://localhost:9400)
Design system: `design/design-system.md`

> Covers the plan item "The site as designed" (built and merged). The words are in `src/content.json`, the colours and faces in `src/theme.css`, the records the pages show in `src/data/` (served by the database after the `data` module's story). Pages that need a backend of their own are specified in `auth` (sign-in, register, owner sign-in) and `booking` (Book, Booking, Account, This week); this module owns what they sit in (header, footer, contact dock) and every page that only reads.

## 1. Purpose

The public face of Sen Trắng Spa, a small spa in An Thượng, Đà Nẵng: what is on the menu and what it costs, the plans to compare, the gallery, the story, the six therapists and what guests say, where the spa is and how to reach it. A visitor decides on a treatment here and is one press away from booking it. Without it a guest has no reason to book and no way to find the phone number.

## 2. Actors

| Actor | Who they are | What they may do in this module |
|---|---|---|
| Visitor | Anyone, signed in or not | Read every page here, filter the menu and the gallery, call, message on Zalo, send the message form, open the map and directions |
| Owner / admin | Runs the spa | Everything a visitor may; changes words and the four palette colours in the Studio (outside this document) and the records in the management area (`data`) |

## 3. Scope

**In scope** — the plan item "The site as designed": the shell (header, footer, contact dock), Home, Treatments, Treatment, Plans, Gallery, About us, Contact (with the message form), the three policy pages and the not-found page.

**Out of scope**

- Book, Booking confirmation, Your account, This week — belong to the `booking` module.
- Sign in, Create an account — belong to the `auth` module, as does the owner's door at the management area's sign-in.
- The management area's screens (Overview, lists, record pages, Booking rules) — their data writes are in `data`, their guard is in `auth`.
- Reading the records from the database instead of the files — the `data` module.
- Payment online — deliberately not built: guests pay at the spa, and the design says so ("Nothing is paid online."). No online payment is drawn, so nothing is held back for after launch here.
- Confirmation email — drawn on the booking confirmation inside the "Coming soon" wrapper; belongs to `booking` (drawn only, not connected).
- Sets and plans are bought at the spa; there is no online purchase of a plan.

## 4. Functional requirements

### 4.1 The site as designed

**Requirement SITE-001 — Header, menu and account link**

*As a* visitor, *I want to* reach every part of the site and the way to book from any page, *so that* I am never more than one press from a treatment or an account.

Behaviour:

1. From 1024px wide the header shows a row of links, in this order and with these words: Treatments, Pricing, Schedule, About, Gallery, Contact, leading to `/treatments`, `/pricing`, `/schedule`, `/about`, `/gallery`, `/contact`.
2. Below 1024px the row is replaced by a menu toggle ("Open menu" / "Close menu"). The opened menu lists the same six links, "Book", then "Sign in" or "Your account", the phone number (dials) and "Message us on Zalo" (opens a chat).
3. On every page except the home page the header shows the logo, linking to `/`; on the home page the spa's name is set across the whole width instead, with the lines "A small spa by Mỹ Khê beach" at the left and "Facials, massage and herbal rituals. Open every day, 9:00–21:00" at the right.
4. The header carries a "Book" link to `/book` (from 640px wide) and an account icon. The icon's label and target are: "Sign in" to `/sign-in` when nobody is signed in; "Your account" to `/account` when a customer is signed in; "Your account" to `/admin` when the signed-in user is the owner or an admin.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A 1280px-wide window on any page | The page loads | The six links appear in the order Treatments, Pricing, Schedule, About, Gallery, Contact, each reaching its page |
| AC-2 | A 375px-wide window | The visitor presses "Open menu" | The six links, "Book", the account entry, the phone number and "Message us on Zalo" are listed, and "Close menu" closes it |
| AC-3 | The home page | It loads | The spa's name spans the page width with both small lines beneath; no other page shows the name in the header |
| AC-4 | Nobody signed in | The visitor looks at the account icon | Its label is "Sign in" and it leads to `/sign-in` |
| AC-5 | A customer signed in | The visitor looks at the account icon | Its label is "Your account" and it leads to `/account` |
| AC-6 | The owner signed in | The visitor looks at the account icon | It leads to `/admin` |
| AC-7 | A 1280px-wide window | The visitor presses "Book" | The browser opens `/book` |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| — | — | Not applicable: the header has one appearance per width and per sign-in state, and no failure state in the approved design |

**Data touched** — site name, nav links and header words (`content.json`); the session's role (read only).

**Requirement SITE-002 — Footer**

*As a* visitor, *I want to* find the address, hours, contact details, policies and the way round the site at the foot of every page, *so that* I can reach the spa from wherever I stop reading.

Behaviour:

1. The footer shows the line "A small spa in An Thượng, Đà Nẵng. Book a treatment, a therapist and a time online; pay at the spa." and four columns:
   - "Treatments": one link per kind of care (from the categories records, each to `/treatments?category=<id>`) and "All treatments" to `/treatments`;
   - "Visit us": the address (to `/contact`), the opening hours, the phone number (dials), "Zalo" with the number (opens a chat), the email (opens a mail message). The values are exactly the owner's: `25 An Thượng 2, Ngũ Hành Sơn, Đà Nẵng`, `Every day, 9:00–21:00`, `0905 123 456`, `0905 123 456`, `hello@sentrangspa.vn`;
   - "The spa": Book a treatment, Plans and prices, This week, About us, Gallery, Contact;
   - "Good to know": Cancelling a booking, Privacy, Terms of booking, and "Staff sign-in" to `/admin`.
2. Under the columns the photo credits are listed, and the spa's name is set across the full width.
3. On the home page a full-width photograph sits above the footer's content; other pages have none.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Any page | The visitor reads the footer | The line, the four column headings and every link listed above are present, in that order |
| AC-2 | The categories records hold four kinds | The visitor reads "Treatments" | Four links, one per record, each to `/treatments?category=<its id>`, precede "All treatments" |
| AC-3 | The owner's details above | The visitor reads "Visit us" | The address, hours, phone, Zalo number and email read exactly as the owner wrote them, and the phone link is `tel:` the digits |
| AC-4 | A categories record is renamed in the management area | The visitor reloads any page | The footer shows the new name |
| AC-5 | Any page | The visitor presses "Staff sign-in" | The browser opens `/admin`, which sends a signed-out visitor to `/admin/sign-in` |
| AC-6 | The home page, then another page | The visitor scrolls to the foot | The full-width photograph is above the footer on the home page only |
| AC-7 | Any page | The visitor reads under the columns | The photo credits are listed and the spa's name spans the page width |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| — | — | Not applicable: the footer is read-only with no failure state in the approved design |

**Data touched** — categories (name, id); contact details and footer words (`content.json`).

**Requirement SITE-003 — Call and Zalo, always within reach**

*As a* visitor on a phone, *I want to* call the spa or open a Zalo chat with one press from any page, *so that* I can reach the spa without hunting for a number.

Behaviour:

1. Below 1024px wide, two round buttons are fixed to the lower right corner of every page: a Zalo button (labelled "Message us on Zalo") opening `https://zalo.me/<digits of 0905 123 456>` in a new tab, and a call button (labelled "Call us") dialling `tel:` the same digits.
2. From 1024px wide the buttons are not shown (the number and Zalo link are in the header menu, footer and Contact page).
3. The buttons never cover the last line of the footer: the page leaves room beneath it.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A 375px-wide window, any page | The page loads | A call button and a Zalo button are fixed in the lower right corner |
| AC-2 | The same window | The visitor presses the call button | The link is `tel:` followed by the digits of the owner's phone number |
| AC-3 | The same window | The visitor presses the Zalo button | A new tab opens `https://zalo.me/` followed by the digits of the owner's Zalo number |
| AC-4 | A 1280px-wide window | Any page loads | Neither button is shown |
| AC-5 | A 375px-wide window | The visitor scrolls to the foot of a page | The footer's last line is fully visible, clear of the buttons |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| — | — | Not applicable: two links, no failure state in the approved design |

**Data touched** — phone and Zalo numbers (`content.json`).

**Requirement SITE-004 — Home page**

*As a* visitor, *I want to* see what the spa is, its favourite treatments and a way to book, *so that* I can decide within one screen.

Behaviour:

1. The page has a visually hidden heading "Sen Trắng Spa — facials, massage and herbal rituals in Đà Nẵng" (for search and screen readers).
2. The hero is two photographs side by side, each with a thin frame over it naming one treatment, its kind of care ("Care") and its price ("From" the treatment's price). The two are the first two favourite treatments (flag "A favourite") that are bookable; each is a link to that treatment's page. With exactly one favourite the hero shows that one framed photograph alone, at the same height, and nothing is left empty beside it. With no favourite the hero is not drawn.
3. Beneath it a row of small white cards that runs off the right edge shows each other bookable treatment that is not a favourite and not the one in detail, with its picture, name, price and lengths (for example "60 / 90 min"), each a link to its page.
4. "Six pairs of hands, one short menu." shows the story line, three counted figures — therapists (number of therapist records), treatments (number of bookable treatments), and "guest reviews, average" with the review count and the average rating to one decimal (only when at least one review exists) — and two pictures.
5. "Most booked this season" shows up to four favourite treatments as cards, and "See every treatment" to `/treatments`.
6. "Inside the room" shows up to three gallery pictures flagged "On the home page", linking to `/gallery`, with its aside and its line "A few pictures of the work. The whole set is in the gallery."
7. "Start with this one." shows one treatment in detail beside a photograph: its tile, name, price, kind of care, lengths, its stars and review count (when it has reviews), its one-line summary, a list that opens with "What is in it" (its herbs, comma separated) and "Cancelling" ("Free until N hours before you start", N being the Booking rules' cancel hours), and the page's one warm button "Book this treatment" to `/book?treatment=<id>`.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | At least two favourite treatments | The home page loads | The hero shows exactly two framed photographs, each with the treatment's name, kind of care and "From" price, each linking to `/treatments/<id>` |
| AC-2 | The price of a hero treatment is changed to 700.000 ₫ in the management area | The home page reloads | The frame shows 700.000 ₫ |
| AC-3 | No favourite treatment exists | The home page loads | No hero band and no "Most booked this season" section are drawn |
| AC-3a | Exactly one bookable favourite treatment | The home page loads | The hero shows one framed photograph with that treatment's name, kind of care and "From" price, linking to its page; "Most booked this season" shows one card |
| AC-4 | 6 therapist records, 12 bookable treatments, 5 reviews averaging 4.6 | The visitor reads the story section | The figures read 6, 12 and 5 "guest reviews, average 4.6" |
| AC-5 | No review exists | The visitor reads the figures | The reviews figure is absent and the other two remain |
| AC-6 | A treatment is a favourite and has a second picture | The visitor reads "Most booked this season" | Up to four such treatments appear as cards and "See every treatment" leads to `/treatments` |
| AC-7 | Three gallery records are flagged for the home page | The visitor reads "Inside the room" | The three pictures show in one row and each links to `/gallery` |
| AC-8 | The cancel hours rule is 4 | The visitor opens "Cancelling" in the detail band | It reads "Free until 4 hours before you start" |
| AC-9 | The detail treatment has herbs | The visitor opens "What is in it" | The herbs are listed, comma separated |
| AC-10 | The detail treatment | The visitor presses "Book this treatment" | The browser opens `/book?treatment=<that treatment's id>` |
| AC-11 | A treatment that is neither a favourite nor the detail treatment | The visitor reads the row of cards | A card with picture, name, price and lengths is present and links to its page |
| AC-12 | The page loads | A screen reader reads the page | The hidden heading is the page's one `h1` |
| AC-13 | Exactly one bookable favourite treatment | The home page loads | The hero shows one framed photograph with that treatment's name, kind of care and "From" price, linking to its page; "Most booked this season" shows one card |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Absent data | A section's records do not exist (no favourites, no flagged gallery pictures, no reviews, no detail treatment) | That section or figure is not drawn; the rest of the page is unchanged |
| Not applicable | Roles, concurrent edits | Not applicable: the page is read-only |

**Data touched** — treatments, categories, gallery, therapists (count), reviews (count and rating), settings (cancel hours).

**Requirement SITE-005 — The menu: Treatments**

*As a* visitor, *I want to* browse every bookable treatment and narrow them by kind of care and length, *so that* I find the right hour quickly.

Behaviour:

1. The page head reads "Treatments" with the count of bookable treatments beside it ("12 treatments"; "1 treatment" for one).
2. A row of pills narrows by kind of care: "All" and one per kind (from the categories records). A second pair of pills, "60 min" and "90 min", narrows by length. A sort control offers "Most booked first" (the design's own order), "Price, low to high" and "Price, high to low".
3. The chosen kind, length and sort live in the address (`?category=`, `?length=`, `?order=`), so a link reproduces the list. Choosing a kind shows that kind's one-line description (blurb) above the cards.
4. Only treatments with the status "Bookable" are listed. Each card shows its picture on its tile, name, kind, and price and links to its page.
5. Twelve cards are shown; "Show more" adds twelve more.
6. When nothing matches, "Nothing on the menu matches that." appears with a "Show everything" button that clears every filter.
7. Beneath the list a band reads "Not sure what you need?", its line and an "Ask us" link to `/contact`.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | 12 bookable and 2 draft treatments | The page loads | The count reads "12 treatments" and no draft treatment is shown |
| AC-2 | The page | The visitor presses a kind pill | Only that kind's treatments are shown, the address gains `category=<id>` and the kind's blurb appears |
| AC-3 | The page | The visitor presses "90 min" | Only treatments offered at 90 minutes are shown; pressing it again clears it |
| AC-4 | The page | The visitor chooses "Price, low to high" | Cards are in ascending order of the 60-minute price |
| AC-5 | The address `/treatments?category=hair&length=90` | It is opened | The "Hair" and "90 min" pills are pressed and the list is narrowed |
| AC-6 | A filter that matches nothing | The visitor reads the page | "Nothing on the menu matches that." and "Show everything" appear; pressing the button restores the full list |
| AC-7 | More than twelve matches | The visitor presses "Show more" | Up to twelve further cards are added |
| AC-8 | Any state | The visitor reads under the cards | "Not sure what you need?", its line and "Ask us" to `/contact` are present |
| AC-9 | A treatment card | The visitor presses it | The browser opens that treatment's page |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Empty result | No treatment matches the filters | The empty message and "Show everything" are shown (AC-6) |
| Not applicable | Roles, concurrent edits | Not applicable: the page is read-only |

**Data touched** — treatments (name, summary, category, minutes, price, minutes_long, price_long, popular, status, image), categories (name, blurb).


**Requirement SITE-006 — One treatment: its own page**

*As a* visitor, *I want to* read what a treatment is, how long it takes, what it costs and what guests say, *so that* I can decide to book it.

Behaviour:

1. A breadcrumb "Treatments › <kind of care>" links to `/treatments` and `/treatments?category=<id>`.
2. At the left, the treatment's pictures (first, second and third picture, large). At the right: the name (the page's `h1`), the one-line summary, the stars and "N reviews" ("1 review" for one; a link to the guests section) when it has reviews, the price of the chosen length with "Pay at the spa", a length picker ("Length": "60 min · 450.000 ₫" and, when offered, "90 min · …"), and the one warm button "Book this treatment" to `/book?treatment=<id>&minutes=<chosen length>`.
3. Choosing a length changes the price shown and the length carried to the booking link. Default length is the treatment's own length.
4. A tinted strip lists three facts: "Free cancellation until N hours before" (N from the Booking rules), "Pay at the spa, after your treatment" and "Open: Every day, 9:00–21:00".
5. "At a glance" lists: Kind of care, Length ("60 min or 90 min"), "Given by" (each therapist who gives that kind of care and is taking bookings, each a link to `/book?treatment=<id>&minutes=<n>&therapist=<id>`), "What is in it" and "Good for".
6. "The steps" is a numbered list; each step is written "Title: what happens" and shown as a title with its text beneath.
7. A list that opens holds "About it" (the description) and "Before and after" (the aftercare text).
8. "What guests say" lists that treatment's reviews as cards (name, stars, date, words) when there are any.
9. "More like this" shows up to four other bookable treatments of the same kind as cards, when there are any.
10. For an id that is not a treatment: the heading "That treatment is not on the menu any more." with a "Back to the menu" button to `/treatments`.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | The treatment "Signature Lotus Facial" | `/treatments/signature-lotus-facial` is opened | The `h1` reads its name, the summary, price and "Pay at the spa" appear, and the breadcrumb shows its kind of care |
| AC-2 | A treatment offering 60 and 90 minutes | The visitor chooses 90 min | The price changes to the 90-minute price and "Book this treatment" leads to `/book?treatment=<id>&minutes=90` |
| AC-3 | A treatment with only one length | The page loads | The length picker has one option |
| AC-4 | The cancel hours rule is 4 | The visitor reads the strip | It reads "Free cancellation until 4 hours before" with "Pay at the spa, after your treatment" and "Open: Every day, 9:00–21:00" |
| AC-5 | Two therapists give this kind of care and one is "Away" | The visitor reads "Given by" | Only the therapist taking bookings is listed, linking to the booking page with `therapist=<id>` |
| AC-6 | Steps stored as "Cleanse: warm towels" | The visitor reads "The steps" | A numbered row shows the title "Cleanse" and the text "warm towels" |
| AC-7 | The treatment has a description and aftercare | The visitor opens "About it" and "Before and after" | Each shows its text |
| AC-8 | Three reviews for this treatment | The visitor reads the page | The stars link shows the average to one decimal and "3 reviews", and "What guests say" shows three cards |
| AC-9 | No review for this treatment | The page loads | Neither the stars line nor "What guests say" is drawn |
| AC-10 | Other bookable treatments of the same kind | The visitor reads the foot of the page | "More like this" shows up to four other cards, never the current one |
| AC-11 | An id that is not a treatment | The address is opened | "That treatment is not on the menu any more." and "Back to the menu" appear |
| AC-12 | The page | The visitor reads the pictures | The first, second and third pictures of the treatment are available in the gallery at the left |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not found | The id matches no treatment | The not-on-the-menu state (AC-11) |
| Absent data | No reviews, no related treatments, no therapist qualified | The section is not drawn; the rest remains |
| Not applicable | Roles, concurrent edits | Not applicable: the page is read-only |

**Data touched** — treatments, categories, therapists (name, categories, status), reviews, settings (cancel hours).

**Requirement SITE-007 — Plans and prices**

*As a* visitor, *I want to* compare a single visit with sets of visits and see every treatment by length and price, *so that* I know what a visit costs.

Behaviour:

1. The page head reads "Plans" with the aside "Pay per visit, or buy a set and save."
2. From 768px wide a table shows one column per plan: its name, one-line tagline and price; the plan flagged "Most chosen" carries that label with a dot. Rows: Visits, "Each visit" (minutes), "Use within" (days, or "The same visit" when it has no validity), "Per visit" (price divided by visits, rounded to the dong), "You save" (percentage against the one-visit plan, "–" when none), "Included" (the perks, each with a check) and "Suits". Below 768px each plan is its own card with the same rows.
3. Under it the note "Sets are bought at the spa. Each visit is still booked online, with the therapist and the time you like. A set covers any 60-minute treatment priced up to 500.000 ₫; a dearer one is topped up at the spa." and the button "Book your first visit" to `/book`.
4. "Every treatment, by length" lists every bookable treatment with its kind, its 60-minute price and its 90-minute price ("–" where not offered), and a "Book" link to `/book?treatment=<id>`; the name links to the treatment's page. Its aside reads "Prices for one guest, in Vietnamese dong."
5. Prices are written in dong, with the thousands separated by a dot.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Three plans, the middle one featured | The page loads at 1280px | A table with three plan columns and the middle one marked "Most chosen" appears |
| AC-2 | A plan of 3 visits at 1.200.000 ₫ and a single visit of 450.000 ₫ | The visitor reads that plan | "Per visit" reads 400.000 ₫ and "You save" reads 11% |
| AC-3 | The single-visit plan | The visitor reads "Use within" | It reads "The same visit" |
| AC-4 | A 375px-wide window | The page loads | Each plan is its own card carrying the same rows |
| AC-5 | The page | The visitor presses "Book your first visit" | The browser opens `/book` |
| AC-6 | A treatment offered at 60 only | The visitor reads the treatments table | Its 90-minute cell reads "–" |
| AC-7 | The page | The visitor reads under the plans | The note about sets and the aside "Prices for one guest, in Vietnamese dong." are present |
| AC-8 | A plan's price is changed in the management area | The page reloads | The new price shows, and "Per visit" and "You save" are recalculated |
| AC-9 | The treatments table | The visitor presses a "Book" link | The browser opens `/book?treatment=<that id>` |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Boundary | A plan with one visit | "You save" reads "–" |
| Not applicable | Roles, concurrent edits, failure states | Not applicable: the page is read-only and the design draws no failure state |

**Data touched** — plans (name, tagline, visits, minutes, price, valid_days, perks, best_for, featured), treatments, categories.

**Requirement SITE-008 — Gallery**

*As a* visitor, *I want to* see the pictures large and narrow them by what they show, *so that* I can judge the work and the room.

Behaviour:

1. The page head reads "Gallery" with the picture count ("40 pictures").
2. Pills narrow the wall: "All", "Treatments", "Herbs", "The room"; the chosen one lives in the address (`?kind=`).
3. The pictures are laid out in rows of one height and different widths (a wide one beside a narrow one; rows of two or three), each picture with its caption over its foot from 768px, below it on a phone.
4. When no picture matches: "No pictures here yet."
5. A "Book a treatment" link to `/book` closes the page.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | N gallery records | The page loads | The count reads N and every picture shows with its caption |
| AC-2 | The page | The visitor presses "Herbs" | Only pictures of that kind are shown and the address gains `kind=herbs` |
| AC-3 | No picture of the chosen kind | The visitor presses its pill | "No pictures here yet." replaces the wall |
| AC-4 | The page | The visitor presses "Book a treatment" | The browser opens `/book` |
| AC-5 | A 375px-wide window | The page loads | Pictures stack one per row, captions beneath |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Empty result | No picture for the chosen kind | "No pictures here yet." (AC-3) |
| Not applicable | Roles, concurrent edits | Not applicable: the page is read-only |

**Data touched** — gallery (image, caption, kind).

**Requirement SITE-009 — About us: the story, the team, what guests say**

*As a* visitor, *I want to* know who is behind the spa, meet the therapists and read what guests say, *so that* I trust it with my booking.

Behaviour:

1. The head reads "About us" with the aside "A small spa in An Thượng, since 2019."
2. A full-width photograph carries a frame reading "Sen Trắng, white lotus." with "Therapists" and the number of therapist records at the left, and "Since 2019" at the right.
3. "Small on purpose." tells the story in three paragraphs.
4. "The six of us" shows each therapist as a card on its own tint: the initial of their given name, "Since <year joined>", short name, role, bio, the kinds of care they give as tags, working days and shift hours, and "Book with them" to `/book?therapist=<id>`. The aside reads "Each therapist can be booked by name, so you can ask for the same hands again."
5. "What guests say" shows the average stars, the average to one decimal and "N reviews", then up to six review cards, newest first, each with name, stars, date, words and the treatment's name. The section is not drawn when there are no reviews.
6. A closing band "Come for an hour." has the button "Book a treatment" to `/book`.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Six therapist records | The page loads | The frame shows "Therapists 6" and "Since 2019", and six therapist cards appear |
| AC-2 | A therapist who works Mon–Sat, 09:00–17:00 | The visitor reads their card | Their working days and "09:00–17:00" appear |
| AC-3 | A therapist card | The visitor presses "Book with them" | The browser opens `/book?therapist=<their id>` |
| AC-4 | Eight reviews | The visitor reads "What guests say" | The count reads 8, the average is computed from the ratings, and six cards appear, newest date first |
| AC-5 | No reviews | The page loads | "What guests say" is not drawn |
| AC-6 | A therapist's bio is edited in the management area | The page reloads | The card shows the new bio |
| AC-7 | The page | The visitor reads the story | Three paragraphs appear beneath "Small on purpose." |
| AC-8 | The page | The visitor presses "Book a treatment" in the closing band | The browser opens `/book` |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Absent data | No reviews | The reviews section is not drawn (AC-5) |
| Not applicable | Roles, concurrent edits | Not applicable: the page is read-only |

**Data touched** — therapists (name, role, bio, joined, categories, days, shift_start, shift_end), categories, reviews, treatments (names).

**Requirement SITE-010 — Contact: call, message, map and hours**

*As a* visitor, *I want to* call, message on Zalo, email, find the spa on a map and see when it is open, *so that* I can get in touch the way I like.

Behaviour:

1. The head reads "Contact" with the aside "Call, message or come in. We are open every day."
2. A tile headed "Call us" shows the phone number large, a `tel:` link; under it the rows: "Message us on Zalo 0905 123 456" (opens `https://zalo.me/<digits>` in a new tab), the email (opens a mail message), the address (opens Google Maps in a new tab) and "Open: Every day, 9:00–21:00". A row is drawn only when the owner gave that detail. Beside the tile a photograph of the room.
3. "Find us" with the line "In An Thượng, near Mỹ Khê beach." holds a map of the address and a "Get directions" link to Google Maps directions to the address.
4. "Send us a message" (see SITE-011) holds the message form.
5. "Before you book" lists the owner's questions (FAQ records) as a list that opens, question as the label, answer as the content; not drawn when there are none.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | The owner's details | The page loads | The phone shows `0905 123 456` as a `tel:` link, the Zalo row `0905 123 456`, the email `hello@sentrangspa.vn`, the address `25 An Thượng 2, Ngũ Hành Sơn, Đà Nẵng` and the hours "Every day, 9:00–21:00" |
| AC-2 | The page | The visitor presses the Zalo row | A new tab opens `https://zalo.me/` followed by the digits of the number |
| AC-3 | The page | The visitor reads "Find us" | A map of the address and "Get directions" appear; the link is a Google Maps directions URL with the address as destination |
| AC-4 | Three FAQ records | The visitor reads "Before you book" and opens a question | Its answer appears |
| AC-5 | No FAQ record | The page loads | "Before you book" is not drawn |
| AC-6 | The owner removes the email from the contact details | The page loads | The email row is not drawn and the others remain |
| AC-7 | A 375px-wide window | The page loads | The call tile, rows, photograph, map, form and questions stack in one column with no sideways scroll |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Absent data | A contact detail is empty | Its row is not drawn |
| Not applicable | Roles, concurrent edits | Not applicable: the page is read-only; the map is a third-party frame whose own failure is outside this document |

**Data touched** — contact details (`content.json`), faqs (question, answer).

**Requirement SITE-011 — The message form**

*As a* visitor, *I want to* send the spa a message from the site, *so that* I can ask about a treatment, an allergy or a group and be answered.

Behaviour:

1. The form has: "Your name" (required), "Phone or email" (required, so the owner can answer), "Treatment you are asking about (optional)", "Your message", a hidden "website" field that a person never sees (a bot fills it), and the button "Send".
2. On submit the button reads "Sending…" and is disabled. On success the form is replaced by "Thank you. We have your message and will answer soon."
3. The message reaches the owner in Agent Team, with the name, how to reply, the message, the treatment and the page it was sent from. It is not stored in the spa's own database and does not appear in the management area.
4. When the send fails, the server's sentence (or "The message could not be sent. Please try again, or call us.") shows under the fields as an alert, and the visitor can send again.
5. When the form is not connected to Agent Team, "This form is not connected yet. Call or message us instead." shows above the button.
6. A submission whose hidden "website" field is filled is not delivered to the owner.
7. Field lengths stop at the limits the form sets (name 100, phone or email 254, treatment text 200, message 2000).

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | The Contact page | The visitor reads the form | The four labelled fields and "Send" are present, and the hidden field is not visible |
| AC-2 | A name and "0905 000 000" filled | The visitor presses "Send" | The button reads "Sending…" while the request runs, then "Thank you. We have your message and will answer soon." replaces the form |
| AC-3 | The name or "Phone or email" is empty | The visitor presses "Send" | The browser's required-field message appears on that field and nothing is sent |
| AC-4 | A connected form | A message is sent | The owner sees it in Agent Team with name, reply details, message, treatment and page `/contact` |
| AC-5 | The send answers an error | The visitor reads under the fields | The error sentence shows as an alert and the fields keep what was typed |
| AC-6 | The form is not connected | The visitor reads above the button | "This form is not connected yet. Call or message us instead." shows |
| AC-7 | The hidden "website" field is filled | The form is submitted | The visitor sees the thank-you but nothing is delivered to the owner |
| AC-8 | A name longer than 100 characters | The visitor types it | Typing stops at 100 characters |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Invalid input | Name or reply details empty | Required-field message on the field, nothing sent (AC-3) |
| Boundary | A field at its limit | Accepted; typing stops at the limit (AC-8) |
| Upstream failure | The message service is unreachable or refuses | Alert with a sentence, fields kept, send possible again (AC-5) |
| Abuse | A bot fills the hidden field | Treated as sent, not delivered (AC-7) |

**Data touched**

| Field | Type | Required | Rule |
|---|---|---|---|
| name | text | yes | up to 100 characters |
| reply_to | text | yes | phone or email, up to 254 characters |
| treatment | text | no | up to 200 characters |
| message | text | no | up to 2000 characters |
| page | text | set by the site | the path the form was sent from |

**Requirement SITE-012 — Policies and the not-found page**

*As a* visitor, *I want to* read how cancelling, privacy and booking terms work, and land somewhere useful from a wrong address, *so that* I am never stranded.

Behaviour:

1. `/policies/cancellation` ("Cancelling a booking"), `/policies/privacy` ("Privacy") and `/policies/terms` ("Terms of booking") each show a heading, "Last updated 1 December 2026" and their sections in order, each a heading with its text. They carry no picture. From 1024px wide the head column also shows "Questions about this page? Call us." with the phone number (dials) and "Also in this section" linking to the other two policies.
2. Any address the site does not have shows "This page is not here", its line and the button "Back to the home page" to `/`, inside the usual header and footer.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | `/policies/cancellation` | It is opened | The heading, "Last updated 1 December 2026" and five sections (Cancel online, Inside four hours, If you cannot come, If we cancel, Being late) appear |
| AC-2 | `/policies/privacy` and `/policies/terms` | Each is opened | Six sections each, no photograph |
| AC-3 | A 1280px-wide window on a policy page | The visitor reads the head column | The call line with the phone number and links to the other two policies appear |
| AC-4 | `/nothing-here` | It is opened | "This page is not here" with "Back to the home page" appears inside the header and footer |
| AC-5 | The not-found page | The visitor presses "Back to the home page" | The browser opens `/` |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not found | An address the site does not have | The not-found page (AC-4) |

**Data touched** — policy words (`content.json`).

**Requirement SITE-013 — Words, colours and page titles**

*As the* owner, *I want* every word and colour a visitor sees to come from the site's content and palette, *so that* I can change them in the Studio and the site follows.

Behaviour:

1. Every sentence the pages show comes from `content.json`; every colour, face, radius and page width from `theme.css`. Changing a value there changes every place that shows it.
2. Each page sets its browser title and description from `content.json`; a treatment's page uses the treatment's name and summary.
3. The site is written in English; prices are in Vietnamese dong with the dot as thousands separator; dates are formatted for the site's locale (`vi-VN`).

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A word in `content.json` (for example `pages.gallery.heading`) is changed | The page reloads | Every place showing it shows the new word |
| AC-2 | The accent colour in `theme.css` is changed | The site reloads | Every use of the accent (the warm buttons, the "Most chosen" dot) follows |
| AC-3 | Any page | Its browser title is read | It is the page's `title` from `content.json`; a treatment's page shows that treatment's name |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| — | — | Not applicable: configuration, not an interaction; no failure state in the approved design |

## 5. Screens

| Screen | Section in the design | Functions it serves | States that must exist |
|---|---|---|---|
| Shell: header, footer, contact dock | Every page | SITE-001, SITE-002, SITE-003 | default (header: signed-out, customer, owner variants; narrow-width menu open and closed) |
| Home (`/`) | Home | SITE-004 | default |
| Treatments (`/treatments`) | The menu | SITE-005 | default, filtered, empty ("Nothing on the menu matches that.") |
| Treatment (`/treatments/:id`) | One treatment | SITE-006 | default, not found ("That treatment is not on the menu any more.") |
| Plans (`/pricing`) | Plans to compare | SITE-007 | default (table from 768px, cards below) |
| Gallery (`/gallery`) | The gallery | SITE-008 | default, empty ("No pictures here yet.") |
| About us (`/about`) | Who is behind it | SITE-009 | default |
| Contact (`/contact`) | How to reach us | SITE-010, SITE-011 | default; form: idle, sending, sent, failed, not connected |
| Policies (`/policies/*`) | Cancelling a booking, Privacy, Terms of booking | SITE-012 | default |
| Not found (`*`) | This page is not here | SITE-012 | default |

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Responsive | Every page here works from 320px wide upward with no horizontal page scroll; the layouts change at 768px and 1024px as described |
| Accessibility | Every control is reachable by keyboard and has the browser's own focus indication; every field has a label; body text and controls have a contrast of at least 4.5:1, **except the deviations the approved design records** (`design/design-system.md` §4), which stand as approved and are not tested as failures: AccentButton, TreatmentCard book button, ContactForm submit and booking slot cells have no focus style of their own and rely on the browser default; `text-accent` links on `--ground` ("View all", mobile "Book") measure 4.46:1; `--product-ground-ink` captions measure 3.0:1 (shown only while a picture is missing); `--field-line` borders measure about 2.7:1; the TreatmentCard calendar button is 32px. Each has a follow-up in the design system to be fixed before launch; fixing one raises the bar for that row and is a change to the design, not to this document's tests |
| Localisation | Copy in English; prices in dong; locale `vi-VN` |
| First draw | On first load the page's content waits, hidden, until its record requests have ended, at most 1.5 s, so nothing moves when the records arrive (see `data` DATA-008) |
| Privacy | The message form sends name, reply details and message to the owner's Agent Team; the site's database stores none of it |

## 7. Dependencies and assumptions

- **Depends on:** `data` for the records every page reads (treatments, categories, therapists, plans, reviews, gallery, faqs, settings); `auth` for the session that decides the header's account link.
- **Assumption:** the message form's field limits (name 100, reply 254, treatment 200, message 2000) are the scaffold's; they stand unless the owner asks otherwise.
- **Assumption:** the message field is not required by the form as designed (name and reply details are); a message-less submission is delivered with the other details.

| Open question | Proposed default | Who decides |
|---|---|---|
| Are the invented details the team drew (policy texts, "Small on purpose" story, plan note) true for the spa? | Kept as drawn; the owner reviews them in the Studio's Check before approving | Stakeholder |

## 8. Traceability

| Plan item | Requirement ids | Test cases |
|---|---|---|
| The site as designed | SITE-001 – SITE-013 | `test-cases/the-site-as-designed.md` |
