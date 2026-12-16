# SRS — Site data

Module: `data`
Design: [View the approved design](http://localhost:9400)
Design system: `design/design-system.md`

## 1. Purpose

Moves the records the design was drawn around — treatments, kinds of care, therapists, plans, reviews, gallery pictures, questions, the booking rules and bookings — out of files in the front end and into the project's database, serves them through one paged API, and lets the owner's management area change them so that the site, the management area and the database always show the same record. Without it the owner's edits cannot outlive a page load and guests cannot book against real data.

## 2. Actors

| Actor | Who they are | What they may do in this module |
|---|---|---|
| Visitor | Anyone, no session | Read the public collections (everything except bookings); sees no booking |
| Customer | Signed in, role `customer` | Everything a visitor may; read and add their own bookings only (specified in `booking`) |
| Owner / admin | Role `admin` | Read everything; add, change and delete any record in any collection; upload pictures |

## 3. Scope

**In scope** — by plan title: Site data from the database.

**Out of scope**

- How a booking is made, its price and status, free times and cancelling — `booking` (it sits on this module's `bookings` collection and its list/get rules).
- Sign-in, the session and the guard of the management screens — `auth`; this module only requires the session its writes ask for.
- The screens of the management area — already drawn; their behaviour on top of these writes is specified in DATA-009 and they need no change.
- Importing, exporting or backing up records, a changes history, soft delete — not drawn, not in the brief.
- The contact message form — its messages go to Agent Team and are not stored here (SITE-011).

## 4. Functional requirements

### 4.1 Site data from the database

**Requirement DATA-001 — Every collection is a table, seeded with what the owner approved**

*As the* owner, *I want* every record I approved in the design to be in the database exactly as it was, *so that* nothing I edited in the Studio is lost, renamed or re-priced.

Behaviour:

1. The nine collections are `treatments`, `categories`, `therapists`, `plans`, `reviews`, `gallery`, `faqs`, `settings` and `bookings`, as `src/data/schema.json` describes them: one table each, one column for each field the schema names.
2. Field types map as follows: price → a number in the currency the schema names (VND); image and url → text; list → a list of text values; `ref:<collection>` → a reference to a record of that collection; bool → true or false; the record's id is its text key; the record's `_source` is kept as `source`.
3. A text field whose schema entry has a `max` refuses longer values at the database itself.
4. Every record has `updated_at` (the record's own value when the file had one, otherwise the moment it was inserted; set again on every write) and a `position` (its place in its file: 0, 1, 2 …; a record added later takes the largest position plus one).
5. A migration creates the tables and a seed inserts every record of every collection except `bookings`, exactly as the file holds it: ids, names, prices, lists and references unchanged, in the file's order.
6. `bookings` starts empty. The records in `bookings.json` are the design's examples, belong to people who do not exist, and are used only as test fixtures; they are not seeded.
7. Starting the server a second time does not duplicate or overwrite any record.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A fresh database | The server starts | Eight tables hold exactly as many records as their source files and `bookings` holds none |
| AC-2 | Each seeded collection | Its records are read in position order | They match the file record by record: same ids, same field values, same order |
| AC-3 | The treatment "Signature Lotus Facial" | Its record is read | Its name, prices (`price`, `price_long`), lengths and lists equal the file's |
| AC-4 | A `ref:` field in the file (a treatment's category) | The record is read | It names a category that exists |
| AC-5 | A text field with `max` 60 | A 61-character value is inserted directly | The database refuses it |
| AC-6 | A seeded record | `updated_at` is read | It equals the file's own `updated_at` |
| AC-7 | The server has started twice | The records are counted | The counts are unchanged |
| AC-8 | The migrations and seed files in the repository | They are searched for the bookings examples | `bookings.json`'s records are in test fixtures only and no migration inserts into `bookings` |
| AC-9 | A record is added after seeding | Its position is read | It is the largest existing position plus one |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Boundary | A text value at its `max` and one over | Accepted at the limit; one over refused (AC-5) |
| Conflict | Seed run on populated tables | No duplicate, nothing overwritten (AC-7) |
| Not applicable | Roles | Not applicable: set-up, no actor |

**Data touched** — every field of the schema, in its type; plus `position`, `source`, `updated_at` on every record.

**Requirement DATA-002 — A page of records, searched and ordered by the database**

*As a* visitor or the owner, *I want* the list of any collection in pages, narrowed, searched and ordered by the server, *so that* a search or a filter finds records beyond the first twelve.

Behaviour:

1. `GET /v1/<collection>?page=1&limit=12` answers `{"items": [...], "total": n, "page": p, "limit": l}`; `total` counts every match, not the page. A collection that does not exist answers 404.
2. `limit` is at most 100 whatever is asked (1000 answers 100 items); `page` and `limit` below 1 are treated as 1 and 12.
3. `<field>=<value>` filters by any schema field; `<field>=a&<field>=b` matches either; a list field matches when any of its values equals the value; `<field>_from=` and `<field>_to=` bound a range, both ends inclusive, for numbers, prices and dates; an empty value filters nothing.
4. `q=<words>` searches, ignoring capitals and accents (including `đ`→`d`), over the fields named in `search=<field,field>`, or over every text field when `search` is absent; every word must be found.
5. `sort=<field>` ascending and `sort=-<field>` descending on any schema field (including `updated_at`); ties are broken by id. With no `sort`, records come in the design's own order: position, then id. With `sort=-updated_at`, the record changed last comes first.
6. A field or a sort the schema does not name answers 422 with the field's name.
7. Records come back with the same field names the files used.
8. The browser calls `/api/v1/...`; the edge removes `/api`.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | 14 bookable treatments | `GET /v1/treatments?page=2&limit=12` | `items` holds 2 records, `total` is 14, `page` 2, `limit` 12 |
| AC-2 | The same | `GET /v1/treatments?limit=1000` | 100 items at most and `limit` reports 100 |
| AC-3 | Treatments of two kinds | `?category=facial&category=body` | Records of either kind, none of another |
| AC-4 | Prices from 300.000 to 900.000 | `?price_from=400000&price_to=600000` | Only records with a price in [400000, 600000], ends included |
| AC-5 | A treatment named "Gội đầu dưỡng sinh" | `?q=goi dau` and `?q=GỘI ĐẦU` | Both find it |
| AC-6 | A treatment whose name has "lotus" and another whose description has it | `?q=lotus&search=name` | Only the first |
| AC-7 | Seeded records, no sort | The list is read | Order is position, then id (the owner's order, not id order) |
| AC-8 | The owner has just edited a record | `?sort=-updated_at` | That record is first |
| AC-9 | Treatments | `?sort=price` and `?sort=-price` | Ascending and descending by price |
| AC-10 | A therapist's `categories` list holds `facial` | `therapists?categories=facial` | That therapist is included |
| AC-11 | Any collection | `?category=` (empty value) | The list is not narrowed |
| AC-12 | A name the schema does not hold | `?nonsense=1` | 422 naming `nonsense` |
| AC-13 | The paged result of any collection | Fields are read | The names are those of the file (for example `shift_start`, `minutes_long`) |
| AC-14 | A word with 3 matches in the first 12 and 2 in the later pages | `q=` that word | `total` is 5 |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not found | A collection that does not exist | 404 |
| Invalid input | Unknown field, unknown sort field | 422 with the field's name |
| Boundary | `limit` 0, negative or over 100 | 12 for below 1; 100 for above 100 |
| Empty result | Nothing matches | `{"items": [], "total": 0, …}`, 200 |
| Permission | `bookings` | Governed by DATA-007 |

**Data touched** — reads every field of every collection except as DATA-007 restricts.

**Requirement DATA-003 — One record by id**

*As a* visitor or the owner, *I want* to read one record by its id, *so that* a treatment's page and a booking's confirmation open directly.

Behaviour:

1. `GET /v1/<collection>/<id>` answers the record, 200.
2. An id that does not exist answers 404 with no body of the record.
3. For `bookings`, DATA-007 decides who may read it.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | The treatment `signature-lotus-facial` | `GET /v1/treatments/signature-lotus-facial` | 200 with the record |
| AC-2 | No such id | `GET /v1/treatments/nope` | 404 |
| AC-3 | A reference field | The record is read | Its value is the referenced record's id |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not found | Unknown id | 404 (AC-2) |

**Requirement DATA-004 — Only the owner changes records**

*As the* owner, *I want* to add, change and delete records and no one else to be able to, *so that* the menu, prices, team and rules are mine alone.

Behaviour:

1. `POST /v1/<collection>` adds a record; the server makes its id, `created_at`, `updated_at` and `position` (largest + 1). `PUT /v1/<collection>/<id>` changes one; `DELETE /v1/<collection>/<id>` removes one. All answer 401 without a session and 403 for a signed-in customer, for every collection except as DATA-006 states for bookings. For `bookings` only `PUT` and `DELETE` belong to the owner and admins: `POST /v1/bookings` is a customer's alone and answers 403 to an owner or admin session (BOOK-001 rule 7), so the owner never adds a booking and the Bookings list has no "Add".
2. A write that names a field the schema does not hold, or sends a text longer than its `max`, or leaves a required field empty, or sends a value of the wrong type, answers 422 and names the field; nothing is saved.
3. Read-only fields (`reference`, `end`, `price` and `placed_at` of a booking, and `updated_at`) are kept as stored: a value sent for them is ignored, not refused, so the management form can send the whole record back.
4. Every successful write stamps `updated_at` with the moment of the write.
5. A `ref:` field must name a record that exists; otherwise 422 naming the field.
6. Deleting a record that other records refer to (a category with treatments, a treatment or therapist with bookings) answers 409 and says which kind of record still uses it; nothing is deleted.
7. Changing a record that does not exist answers 404. Two changes to one record are applied in the order they arrive; the later wins (no merge, no reload prompt).
8. Every write answers the record as stored.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | No session | `PUT /v1/treatments/<an existing id>` | 401 and the record is unchanged |
| AC-2 | A customer's session | `POST /v1/treatments` | 403 |
| AC-3 | The owner's session | `POST /v1/faqs` with a question and an answer | 201; the response has a server-made id and `updated_at`; the new record is last in the default order |
| AC-4 | The owner | `PUT` changes a treatment's `price` to 480000 | `GET` of it shows 480000 and a newer `updated_at` |
| AC-5 | The owner | A `name` of 61 characters for a treatment (max 60) | 422 naming `name`; unchanged |
| AC-6 | The owner | A body with a field `colour` | 422 naming `colour` |
| AC-7 | The owner | `POST /v1/treatments` with no `name` | 422 naming `name` |
| AC-8 | The owner | `PUT` a booking with a changed `price` and a changed `status` | `status` changes; `price` stays as stored |
| AC-9 | A category used by treatments | `DELETE` it | 409; it and the treatments remain |
| AC-10 | The owner | `DELETE` a faq | 204 or 200; `GET` of it answers 404 |
| AC-11 | The owner | `PUT` a treatment whose `category` names no record | 422 naming `category` |
| AC-12 | The owner | `PUT` to an id that does not exist | 404 |
| AC-13 | The owner | A name of exactly 60 characters | Accepted |
| AC-14 | The owner | Two `PUT`s to one record in turn | The second one's values are stored |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | No session / customer session | 401 / 403 (AC-1, AC-2) |
| Invalid input | Unknown, too long, missing, wrongly typed or dangling field | 422 naming the field (AC-5, AC-6, AC-7, AC-11) |
| Boundary | At `max` / one over | Accepted / refused (AC-5, AC-13) |
| Conflict | Delete of a referenced record | 409 (AC-9) |
| Not found | Unknown id on change | 404 (AC-12) |
| Concurrent edit | Two owners change one record | Last write wins (AC-14) |

**Data touched** — every field the schema names, except the read-only ones.

**Requirement DATA-005 — Pictures**

*As the* owner, *I want* to upload a picture and keep its address in a record, *so that* a treatment or a gallery entry shows it.

Behaviour:

1. `POST /v1/uploads` (multipart, field `file`) with the owner's session keeps the picture through the project's upload package (converted to WebP and resized, stored at the storage host) and answers `{"url": …}`; an image field stores that URL.
2. Without a session the answer is 401; for a customer 403. A file that is not a picture, or is too large for the package, answers 422 with a message and stores nothing.
3. When no storage host is configured, the pictures are served by the server itself from `/v1/files/`.
4. The seeded pictures keep their `/images/…` paths; the front end serves them.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | The owner | A JPEG is posted | 200 with a `url`; opening it returns a WebP picture |
| AC-2 | No session | A picture is posted | 401 |
| AC-3 | A customer | A picture is posted | 403 |
| AC-4 | The owner | A text file is posted | 422; nothing stored |
| AC-5 | A seeded treatment | Its `image` is read | It still starts with `/images/` |
| AC-6 | No storage host | An upload succeeds | Its url is under `/v1/files/` and opens |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | No session / customer | 401 / 403 |
| Invalid input | Not a picture, or too large | 422 with a message |
| Upstream failure | The storage host refuses | An error message is returned and nothing is saved; the management screen's write notice shows it |

**Requirement DATA-006 — What visitors make: bookings, and why no anonymous add exists**

*As the* owner, *I want* the bookings guests make to be theirs and protected from abuse, *so that* the list of bookings holds real people only and is not flooded.

Behaviour:

1. The `bookings` table starts empty (DATA-001); bookings reach it only through the booking endpoint (BOOK-001), which only a customer may call; the owner's writes on it are changes and deletions, never additions.
2. The booking page requires an account to confirm a booking, so no booking is added by a caller with no session: `POST /v1/bookings` without a session answers 401. (The general rule for collections that visitors add to without an account — an add without a session, rate-limited to 20 an hour — is not used: no collection of this site is added to without an account. The contact form's messages go to Agent Team.)
3. A signed-in customer may add at most 20 bookings an hour; the 21st answers 429. An owner or admin session answers 403 to `POST /v1/bookings` whatever the count, so the limit is a customer's alone and none of BOOK-001's choice checks runs for them.
4. The server sets everything a visitor must not choose: reference, status, end, price, placed_at, the customer's email and account, and the timestamps (BOOK-001).
5. Changing or deleting a booking is the owner's alone through the general writes (DATA-004); a customer cancels only through the cancel action (BOOK-005).

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | A fresh deployment | `GET /v1/bookings` as the owner | `total` is 0 |
| AC-2 | No session | `POST /v1/bookings` | 401 |
| AC-3 | A customer | 20 bookings are added in an hour (each valid) | All are accepted; the 21st answers 429 |
| AC-4 | The owner's or an admin's session | `POST /v1/bookings` with a valid body, once and then 21 times in an hour | 403 every time and no booking is saved; the count never answers 429 |
| AC-5 | A customer | `PUT` or `DELETE` on `/v1/bookings/<id>` | 403 |
| AC-6 | A customer's request sets `status` to `completed` and `price` to 1 | It is added | The stored status and price are the server's (BOOK-001), not the request's |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | No session / customer changing or deleting / owner or admin adding | 401 / 403 / 403 (AC-2, AC-4, AC-5) |
| Rate limit | More than 20 adds in an hour by one customer | 429 |

**Requirement DATA-007 — A visitor's record is theirs**

*As a* customer, *I want* to see only my own bookings, and *as the* owner to see all of them, *so that* no guest can read another guest's name, phone or note.

Behaviour:

1. `GET /v1/bookings` (the list) and `GET /v1/bookings/<id>` answer: 401 without a session; for a signed-in customer, only their own bookings, matched on their account and never on an email, name or id the request carries (a record that is not theirs answers 404, and a list never includes it); for the owner's session, all.
2. Every other collection is public to read (no private fields exist in it), and the owner's session sees all.
3. The booking's private fields (customer name, email, phone, note) never reach a caller who is not that booking's customer or the owner. Free and taken times are answered by an endpoint that holds no names (BOOK-003).
4. The same filters, search and sort as DATA-002 apply to a customer's own bookings only.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | Customer A has 2 bookings and B has 3 | A reads `GET /v1/bookings` | `total` is 2 and every item is A's |
| AC-2 | The same | A reads `/v1/bookings?email=<B's email>` | Still only A's |
| AC-3 | The same | A reads `/v1/bookings/<B's booking id>` | 404 |
| AC-4 | No session | `GET /v1/bookings` and `GET /v1/bookings/<id>` | 401 or 404 for the one, 401 for the list |
| AC-5 | The owner's session | `GET /v1/bookings` | `total` is 5 |
| AC-6 | A guest or customer | `GET /v1/treatments` | 200 (public) |
| AC-7 | A guest | Any response of the public collections is searched for a customer's name, email, phone or note | None appears |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Not permitted | No session | 401 |
| Not found | Another customer's id | 404, the same as an id that does not exist |

**Data touched** — bookings: customer, email, phone, note (private); reference, treatment, minutes, therapist, date, start, end, price, status, placed_at (the customer's own and the owner's).

**Requirement DATA-008 — The front end reads and writes through the API, and waits for it once**

*As a* visitor, *I want* the pages to show the database's records without jumping, *so that* nothing moves when the records arrive.

Behaviour:

1. The front end's data module keeps every export it has — `useCollection`, `useRecord`, `saveRecord`, `deleteRecord`, `uploadPicture`, `schema` and the types — and what each returns; the base address is `VITE_API_URL`, or `/api` when it is not set.
2. `useCollection` fetches page by page: the first page on mount, `loadMore` appends the next. It sends its whole query (filters, `q`, `search`, `sort`, range) to the server; search and filters never run over the page already loaded. It reports `loading` and an error state while it waits or fails. `useRecord` fetches one record.
3. `saveRecord`, `deleteRecord` and `uploadPicture` call the writes above with the session (credentials included), throw an Error carrying the server's message on any answer that is not 2xx, and after a write make every `useCollection` and `useRecord` that reads that collection fetch again, so the site's pages, the management lists and the database show the same record at once.
4. Every request a hook makes passes through the first-data tracker; on the first load the page's content waits, hidden, until those requests have ended, for at most 1.5 s.
5. `schema.json` stays in the front end. Every other file in `src/data/` (the JSON records and their loader) is deleted.
6. No component changes: paging and lazy loading were designed against this contract.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | The Treatments page with 14 bookable treatments | It loads | One request for the first page is made; "Show more" shows the 13th and 14th treatment without a full reload |
| AC-2 | The menu's search words | A term matching only the 13th record is typed | The server is asked with `q`, and that record shows |
| AC-3 | The owner changes a treatment's price in the management area | The site's menu is open in the same browser | After the save the menu shows the new price without a manual reload |
| AC-4 | The owner saves a write the server refuses with 422 | The management form is open | It shows the server's message and nothing else changes |
| AC-5 | Any page | Its first load is watched | Its content stays hidden until the record requests have ended, at most 1.5 s, and nothing moves afterwards |
| AC-6 | The repository | `src/data/` is listed | Only `schema.json` (and the module that calls the API) remain |
| AC-7 | The data module | Its exports are listed | They are those the pages already import, with unchanged return shapes |
| AC-8 | `VITE_API_URL` unset | A request is sent | It goes to `/api/v1/...` |
| AC-9 | The server is unreachable | A page is opened | `loading` ends and the hook reports an error, and the page is drawn without records and without a crash |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Upstream failure | The API cannot be reached or answers 5xx | The hook reports an error after its request ends; the page draws as for no records, and the first-load wait ends by 1.5 s (AC-9) |
| Write refused | The server answers a non-2xx | An Error with the server's message is thrown; the management screen shows it in its notice |
| Not applicable | Roles | Not applicable: the front end sends the session and the server decides |

### 4.2 The management area on the new data

**Requirement DATA-009 — The owner manages every collection in the management area**

*As the* owner, *I want* the management area's lists and forms to read and write the database, *so that* the menu, prices, therapists' working days, plans, reviews, gallery, questions, booking rules and bookings are mine to keep up to date.

Behaviour:

1. Each management list (Bookings, Treatments, Kinds of care, Therapists, Plans, Reviews, Gallery, Questions) shows its collection page by page with a search box, its filters, sortable columns and page numbers, backed by the server's paging, search, filtering and sorting (DATA-002); after an edit, `sort=-updated_at` puts the edited record first.
2. "Add" opens a form built from the schema; "Save changes" writes the record (DATA-004); "Delete" asks "Delete <name>?" first and then deletes. The Bookings list has no "Add".
3. Bookings: the owner changes a booking's status (Waiting for us, Confirmed, Completed, Cancelled, No-show) and the guest's details; the reference, end time, price and booked-on date are shown and not typed.
4. Booking rules (opening hours, start-time step, gap, lead time, days ahead, cancel hours, confirm at once) is a single record the owner edits; the booking endpoint (BOOK-001) and the cancel endpoint (BOOK-005) use the saved values at the next request.
5. Therapists: the owner sets status (Taking bookings or Away), working days, shift start and finish, days off; the availability (BOOK-003) uses them at the next request.
6. Overview reads bookings, therapists and treatments through the same hooks; its counts, "Next bookings" and "Most booked treatments" follow the database.
7. When a write fails the list or form shows the server's message in a notice and the record is unchanged.

**Acceptance criteria**

| # | Given | When | Then |
|---|---|---|---|
| AC-1 | 30 treatments | The owner opens Treatments, types a word in the search box | The list shows the server's matches over all 30, with the right total and pages |
| AC-2 | The owner | Adds a treatment with every required field | It shows in the list, on `/treatments` once its status is "Bookable", and in the database |
| AC-3 | The owner | Saves a treatment with a name over 60 characters | The form's notice shows the server's message naming `name` |
| AC-4 | The owner | Presses "Delete" on a faq and confirms | The faq is gone from the list, the Contact page and the database |
| AC-5 | A booking in the list | The owner changes its status to "No-show" | The list, the guest's account and the database show "No-show" |
| AC-6 | A booking | Its form is opened | The reference, end time, price to pay and booked-on date are shown and not editable |
| AC-7 | The Booking rules' cancel hours changed from 4 to 6 | A guest reads the treatment page | It reads "Free cancellation until 6 hours before" |
| AC-8 | A therapist set to "Away" | Free times are read | That therapist has none (BOOK-003) |
| AC-9 | An empty list or a filter without a match | The list is opened | "Nothing here yet" or "Nothing matches those filters" with "Clear filters" shows |
| AC-10 | The Bookings list | Its toolbar is read | There is no "Add" button |
| AC-11 | A record is being changed | The owner presses Cancel in the dialog | Nothing is written |

**Failure, boundary and permission behaviour**

| Case | Condition | Expected behaviour |
|---|---|---|
| Invalid input | Required field empty | The form shows an error on the field and does not send |
| Write refused | The server answers 422, 409 or 401 | A notice shows the server's message; for a lost session the owner is sent to `/admin/sign-in` on the next page load |
| Empty result | No record, or no match | The list's empty panel (AC-9) |

## 5. Screens

| Screen | Section in the design | Functions it serves | States that must exist |
|---|---|---|---|
| Management lists: Bookings, Treatments, Kinds of care, Therapists, Plans, Reviews, Gallery, Questions | List screen | DATA-002, DATA-004, DATA-009 | default, loading (the table's own), empty ("Nothing here yet"), filtered-empty ("Nothing matches those filters"), write-failed notice |
| Add / edit dialog | List screen's dialog | DATA-004, DATA-005, DATA-009 | default, field errors, write-failed notice |
| Delete question | List screen's "Delete <name>?" | DATA-004 | default |
| Treatment record page (`/admin/treatments/:id`) | Treatment | DATA-004, DATA-005 | default, field errors, write-failed notice |
| Booking rules | Booking rules | DATA-009 | default, write-failed notice |
| Overview | Overview | DATA-008, DATA-009 | default; its three empty lines ("No bookings are coming up yet…", "Nobody is on shift today…", "No treatment has been booked yet…") shown only after loading ends |
| Management loading shell | "Opening the owner's side" | DATA-008 | loading |
| Public pages (reading) | Every public page | DATA-002, DATA-003, DATA-008 | the states the `site` module lists |

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Page size | A list answers at most 100 items per request, whatever `limit` is asked |
| First draw | A page's content waits at most 1.5 s on first load for its record requests, then draws, with no later movement |
| Integrity | A seeded collection holds every record of its source file with its values unchanged; a write that is refused changes nothing |
| Privacy | Bookings hold a guest's name, email, phone and note; only the guest and the spa's owner and admins can read them; no public response includes them |
| Search | Case and accent insensitive, including `đ` |
| Abuse | A customer adds at most 20 bookings an hour |

## 7. Dependencies and assumptions

- **Depends on:** `auth` for the session that every write and every private read asks for; `booking` for the bookings' own endpoints.
- **Assumption:** no collection is added to by a visitor with no account: a booking needs a signed-in customer (the design makes a guest sign in to confirm). The "public add rate-limited to 20 an hour" rule therefore has no route to guard; the same 20-an-hour limit protects the customer add (DATA-006).
- **Assumption:** deleting a record that others refer to is refused (409) rather than cascading, so a booking's treatment or therapist can never vanish under it.
- **Assumption:** the design's examples in `bookings.json` become test fixtures; none is seeded.
- **Assumption:** the owner's two edits to one record are resolved by last write wins; no screen warns of a clash (the design draws none).

| Open question | Proposed default | Who decides |
|---|---|---|
| Should the owner be able to delete a treatment that has past bookings? | No: refused with 409; set its status to Draft instead | Stakeholder |

## 8. Traceability

| Plan item | Requirement ids | Test cases |
|---|---|---|
| Site data from the database | DATA-001 – DATA-009 | `test-cases/site-data-from-the-database.md` |
