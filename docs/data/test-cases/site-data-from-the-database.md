# Test cases — Site data from the database

Module: `data` · Story: `docs/data/stories/site-data-from-the-database.md` (SC-1 – SC-43) · Requirements: DATA-001 – DATA-005, DATA-008, DATA-009 · Contract: `docs/architecture/services.md` §2.3, §2.4, §2.5, §3.5, §3.8, §3.10

Risk level: **high**. The story writes the owner's records (prices, names, the menu) and every write is gated on the owner's session; a seed or write defect reaches every visitor.

Conventions
- Paths are written as the backend mounts them (`/v1/...`); the browser reaches them as `/api/v1/...`.
- Write cases sign in through the page, with `{{secret:ADMIN_PASSWORD}}` for the owner account (`ADMIN_EMAIL`) and `{{secret:CUSTOMER_PASSWORD}}` for the customer account (`CUSTOMER_EMAIL`), both created at start (services §2.2). Sessions come from stories 3 and 4; until they merge, write cases use these accounts through their sign-in.
- "Seed commit" means the commit that holds `code/frontend/src/data/*.json` before they are deleted; every expected seed value is read from that commit.

## A. Schema and seed (DATA-001)

**Scenario**: Eight tables hold the file's record counts after a fresh start
**Given**: a fresh database; the server starts with the migrations and the seed applied
**When**: `GET /v1/<name>?limit=100` is read for each of `treatments`, `categories`, `therapists`, `plans`, `reviews`, `gallery`, `faqs`, `settings`
**Then**: each `total` equals the number of records in that collection's file at the seed commit; `settings` total is 1
Traces: SC-1 (DATA-001 AC-1)
Check: fetch_url

**Scenario**: The seeded records match their files record by record in position order
**Given**: a fresh seeded database
**When**: for each of the eight collections `GET /v1/<name>?limit=100` is read, and page 2 as well where `total` is above 100
**Then**: the item ids come in the file's order; each item's fields (including the API's `_source`, which is the file's `_source`) equal the file's record; no field is missing and no field is added
Traces: SC-2 (DATA-001 AC-2)
Check: fetch_url

**Scenario**: The treatment "Signature Lotus Facial" keeps its file values
**Given**: a fresh seeded database
**When**: `GET /v1/treatments/signature-lotus-facial`
**Then**: 200; `name`, `price`, `price_long`, `minutes`, `minutes_long`, `category`, `steps`, `herbs` and `good_for` equal the record `signature-lotus-facial` in the treatments file at the seed commit, value for value and in list order
Traces: SC-3 (DATA-001 AC-3)
Check: fetch_url

**Scenario**: Every reference in the seed names an existing record
**Given**: a fresh seeded database
**When**: `GET /v1/treatments?limit=100` is read; each distinct `category` value is requested by `GET /v1/categories/<value>`; `GET /v1/therapists?limit=100` is read and each id in every `categories` list is requested by `GET /v1/categories/<id>`
**Then**: each request answers 200; no reference answers 404
Traces: SC-4 (DATA-001 AC-4)
Check: fetch_url

**Scenario**: The database refuses a 61-character treatment name and accepts 60
**Given**: a fresh database; the `treatments.name` column carries `CHECK (char_length(name) <= 60)`
**When**: a row is inserted directly into `treatments` with a 61-character name, then one with a 60-character name, through SQL and not through the API
**Then**: the 61-character insert fails with a CHECK violation and no row is stored; the 60-character insert succeeds
Traces: SC-5 (DATA-001 AC-5)
Check: manual — the case needs a direct SQL insert, which no listed instrument runs. The `_test.go` that performs both inserts, run through `run_tests`, is the instrument; until that test exists this case is UNVERIFIED. The API-level refusal is SC-28.

**Scenario**: A seeded record's `updated_at` equals the file's value
**Given**: a fresh seeded database
**When**: `GET /v1/treatments/signature-lotus-facial` and `GET /v1/categories/<its category>` are read
**Then**: each record's `updated_at` equals the `updated_at` its file holds for that record, the same instant with its `+07:00` offset
Traces: SC-6 (DATA-001 AC-6)
Check: fetch_url

**Scenario**: Restarting the server does not duplicate records
**Given**: a seeded database; the counts of the eight collections are read and recorded as N1
**When**: the backend is stopped, started again, and the counts are read
**Then**: the counts equal N1 for every collection
Traces: SC-7 (DATA-001 AC-7)
Check: fetch_url

**Scenario**: Restarting the server does not overwrite an owner's edit
**Given**: the owner's session; the owner has changed `signature-lotus-facial`'s `price` to 480000 with `PUT`; the record's `updated_at` is read as U1
**When**: the backend is stopped, started again, and `GET /v1/treatments/signature-lotus-facial` is read
**Then**: `price` is 480000 and `updated_at` equals U1
Traces: SC-7 (DATA-001 AC-7)
Check: fetch_url

**Scenario**: No migration or seed inserts the bookings examples
**Given**: the repository on this story's branch
**When**: the migration and seed files under `code/backend/` are searched for the example references of `bookings.json` and for any insert into `bookings`
**Then**: no match outside a `_test.go` file or a `testdata/` file; no migration or seed statement inserts into `bookings`
Traces: SC-8 (DATA-001 AC-8)
Check: manual — reading repository source is not an instrument in the listed set; a `_test.go` that greps the migrations, run through `run_tests`, would answer it. UNVERIFIED until such a test exists.

**Scenario**: A record added after seeding is last in the default order
**Given**: a seeded database; the owner's session; the faqs collection read with no sort as L1
**When**: the owner `POST /v1/faqs` with `{"question": "Do you take walk-ins?", "answer": "Please book first."}`; then `GET /v1/faqs?limit=100` with no sort is read
**Then**: the POST answers 201; the new record is the last item of the list; the list before the POST is L1 with that record appended
Traces: SC-9 (DATA-001 AC-9)
Check: fetch_url

## B. Reading (DATA-002, DATA-003)

**Scenario**: Page 2 of treatments holds the remaining records and the paging envelope
**Given**: the treatments collection holds 14 records (the requirement's example; see Open points)
**When**: `GET /v1/treatments?page=2&limit=12`
**Then**: 200; `items` holds 2 records; `total` is 14; `page` is 2; `limit` is 12
Traces: SC-10 (DATA-002 AC-1)
Check: fetch_url

**Scenario**: A limit above 100 is clamped, and a limit or page below 1 falls back to 12 and 1
**Given**: a seeded database
**When**: `GET /v1/treatments?limit=1000` is read; then `GET /v1/treatments?limit=0&page=0` is read
**Then**: the first answers `limit` 100 with at most 100 items; the second answers `limit` 12, `page` 1 and at most 12 items
Traces: SC-11 (DATA-002 AC-2)
Check: fetch_url

**Scenario**: Repeating a filter matches either value
**Given**: a seeded database with treatments of categories `facial` and `body`
**When**: `GET /v1/treatments?category=facial&category=body&limit=100` is read
**Then**: every item's `category` is `facial` or `body`; no item of another category appears; `total` equals the number of seeded treatments whose category is `facial` or `body`
Traces: SC-12 (DATA-002 AC-3)
Check: fetch_url

**Scenario**: A price range includes both ends
**Given**: the owner's session; the owner has set one treatment's `price` to 400000, another's to 600000, and a third's to 399999 with `PUT`
**When**: `GET /v1/treatments?price_from=400000&price_to=600000&limit=100` is read
**Then**: the treatments at 400000 and at 600000 are in `items`; the treatment at 399999 is not; every item's `price` is between 400000 and 600000 inclusive
Traces: SC-13 (DATA-002 AC-4)
Check: fetch_url

**Scenario**: Search ignores case and accents, including đ
**Given**: a seeded database; the treatment "Gội đầu dưỡng sinh" exists
**When**: `GET /v1/treatments?q=goi dau` and `GET /v1/treatments?q=GỘI ĐẦU` (both URL-encoded) are read
**Then**: both answer 200; both `items` contain the record named "Gội đầu dưỡng sinh"
Traces: SC-14 (DATA-002 AC-5)
Check: fetch_url

**Scenario**: A search restricted to the name ignores the description
**Given**: the owner's session; the owner has created a treatment `{"name": "Herbal Steam Ritual", "category": "facial", "minutes": 60, "price": 300000, "description": "A steam ritual finished with lotus petals."}`; the seeded "Signature Lotus Facial" has "Lotus" in its name
**When**: `GET /v1/treatments?q=lotus&search=name&limit=100` is read
**Then**: `items` contains "Signature Lotus Facial" and does not contain "Herbal Steam Ritual"
Traces: SC-15 (DATA-002 AC-6)
Check: fetch_url

**Scenario**: With no sort, records come in the owner's order, not id order
**Given**: a seeded database; the file's order of treatments is known
**When**: `GET /v1/treatments?limit=100` is read with no `sort` parameter
**Then**: the ids come in the file's order (position, then id) and are not in ascending id order
Traces: SC-16 (DATA-002 AC-7)
Check: fetch_url

**Scenario**: The record the owner edited last is first with `sort=-updated_at`
**Given**: the owner's session; the owner has changed `signature-lotus-facial`'s `aftercare` with `PUT`
**When**: `GET /v1/treatments?sort=-updated_at&limit=100` is read
**Then**: the first item's id is `signature-lotus-facial`; the items' `updated_at` values are in descending order
Traces: SC-17 (DATA-002 AC-8)
Check: fetch_url

**Scenario**: Sorting by price ascending and descending
**Given**: a seeded database
**When**: `GET /v1/treatments?sort=price&limit=100` and then `GET /v1/treatments?sort=-price&limit=100` are read
**Then**: the prices of the first answer are non-decreasing; the prices of the second are non-increasing; equal prices are ordered by id
Traces: SC-18 (DATA-002 AC-9)
Check: fetch_url

**Scenario**: A list field matches when any of its values equals the value
**Given**: a seeded database; at least one therapist's `categories` list holds `facial`
**When**: `GET /v1/therapists?categories=facial&limit=100` is read
**Then**: every item's `categories` list contains `facial`; every seeded therapist whose list holds `facial` is in `items`
Traces: SC-19 (DATA-002 AC-10)
Check: fetch_url

**Scenario**: An empty filter value narrows nothing
**Given**: a seeded database
**When**: `GET /v1/treatments?category=&limit=100` and `GET /v1/treatments?limit=100` are read
**Then**: both answer 200 with the same `total` and the same items in the same order
Traces: SC-20 (DATA-002 AC-11)
Check: fetch_url

**Scenario**: An unknown filter or sort field is refused and named
**Given**: a seeded database
**When**: `GET /v1/treatments?nonsense=1` is read; then `GET /v1/treatments?sort=colour` is read
**Then**: each answers 422 with the error code `VALIDATION_FAILED`; the error details names `nonsense` in the first and `colour` in the second, each with code `UNKNOWN_FIELD`; no `items` are returned
Traces: SC-21 (DATA-002 AC-12)
Check: fetch_url

**Scenario**: An unknown collection answers 404, and a search that matches nothing answers an empty list
**Given**: a seeded database
**When**: `GET /v1/nonsense-collection` is read; then `GET /v1/treatments?q=zzqqxx&limit=100` is read
**Then**: the first answers 404 with the error code `NOT_FOUND`; the second answers 200 with the body `{"items": [], "total": 0, "page": 1, "limit": 100}`
Traces: SC-21 (DATA-002 AC-12)
Check: fetch_url

**Scenario**: Records keep the file's field names
**Given**: a seeded database
**When**: `GET /v1/therapists?limit=100` and `GET /v1/treatments?limit=100` are read
**Then**: therapist items carry `shift_start`, `shift_end` and `days_off`; treatment items carry `minutes_long`, `price_long` and `_source`; no field is renamed to another spelling
Traces: SC-22 (DATA-002 AC-13)
Check: fetch_url

**Scenario**: `total` counts every match across all pages
**Given**: a seeded database; a word W that exactly five seeded treatments contain in their text, with at least one of the five beyond the first 12 in position order (W is taken from the seed; the five ids are read first with `q=W&limit=100`)
**When**: `GET /v1/treatments?q=W&limit=12` and `GET /v1/treatments?q=W&limit=12&page=2` are read
**Then**: both report `total` 5; the first holds the first 12 matches' worth (up to 5 items); the second holds the remaining matches in the same order
Traces: SC-22 (DATA-002 AC-14)
Check: fetch_url

**Scenario**: A record by id answers 200 with the record itself
**Given**: a seeded database
**When**: `GET /v1/treatments/signature-lotus-facial` is read
**Then**: 200; the body is the record object, not wrapped in `items`; its `category` value is the id of an existing category
Traces: SC-23 (DATA-003 AC-1, AC-3)
Check: fetch_url

**Scenario**: An unknown id answers 404 with no record
**Given**: a seeded database with no treatment whose id is `nope`
**When**: `GET /v1/treatments/nope` is read
**Then**: 404 with the error code `NOT_FOUND`; the body carries no record field
Traces: SC-23 (DATA-003 AC-2)
Check: fetch_url

## C. Writes (DATA-004)

**Scenario**: A PUT with no session is refused and changes nothing
**Given**: no session cookie; `signature-lotus-facial` has price P and `updated_at` U0
**When**: `PUT /v1/treatments/signature-lotus-facial` with `{"price": 1}` is sent; then the record is read
**Then**: the PUT answers 401 with the error code `UNAUTHENTICATED`; the read shows `price` P and `updated_at` U0
Traces: SC-24 (DATA-004 AC-1)
Check: fetch_url

**Scenario**: A customer's session cannot add a treatment
**Given**: a customer session, signed in with the customer account
**When**: `POST /v1/treatments` with `{"name": "Customer Attempt", "category": "facial", "minutes": 60, "price": 300000}` is sent; then `GET /v1/treatments?q=Customer%20Attempt` is read
**Then**: the POST answers 403 with the error code `PERMISSION_DENIED`; the read's `total` is 0
Traces: SC-25 (DATA-004 AC-2)
Check: fetch_url

**Scenario**: The owner adds a faq and receives the record as stored
**Given**: the owner's session
**When**: `POST /v1/faqs` with `{"question": "Do you offer gift cards?", "answer": "Yes, at the front desk."}` is sent
**Then**: 201; the body has a server-made non-empty `id`, an `updated_at` set to the moment of the write with the `+07:00` offset, `question` and `answer` exactly as sent; the `Location` header is `/v1/faqs/<id>`
Traces: SC-26 (DATA-004 AC-3)
Check: fetch_url

**Scenario**: The owner changes a treatment's price and the change is read back
**Given**: the owner's session; `signature-lotus-facial` has `updated_at` U0
**When**: `PUT /v1/treatments/signature-lotus-facial` with `{"price": 480000}` is sent; then `GET /v1/treatments/signature-lotus-facial` is read
**Then**: the PUT answers 200 with `price` 480000; the GET shows `price` 480000 and an `updated_at` later than U0
Traces: SC-27 (DATA-004 AC-4)
Check: fetch_url

**Scenario**: A 61-character name is refused and nothing changes
**Given**: the owner's session; `signature-lotus-facial` has name N0 and `updated_at` U0
**When**: `PUT /v1/treatments/signature-lotus-facial` with a 61-character `name` is sent; then the record is read
**Then**: the PUT answers 422 with the error code `VALIDATION_FAILED`; `details` holds field `name` with code `TOO_LONG`; the read shows name N0 and `updated_at` U0
Traces: SC-28 (DATA-004 AC-5)
Check: fetch_url

**Scenario**: A 60-character name is accepted
**Given**: the owner's session
**When**: `PUT /v1/treatments/signature-lotus-facial` with a 60-character `name` is sent
**Then**: 200; the body's `name` equals the 60-character value exactly
Traces: SC-28 (DATA-004 AC-13)
Check: fetch_url

**Scenario**: A field the schema does not hold is refused and named
**Given**: the owner's session
**When**: `PUT /v1/treatments/signature-lotus-facial` with `{"colour": "red"}` is sent; then the record is read
**Then**: 422 with the error code `VALIDATION_FAILED`; `details` holds `{"field": "colour", "code": "UNKNOWN_FIELD"}`; the read shows the record unchanged
Traces: SC-29 (DATA-004 AC-6)
Check: fetch_url

**Scenario**: A missing required name is refused and named, and no record is added
**Given**: the owner's session; the treatments `total` read as T0
**When**: `POST /v1/treatments` with `{"category": "facial", "minutes": 60, "price": 300000}` (no `name`) is sent; then the treatments `total` is read
**Then**: 422 with the error code `VALIDATION_FAILED`; `details` holds field `name` with code `REQUIRED`; the total is still T0
Traces: SC-29 (DATA-004 AC-7)
Check: fetch_url

**Scenario**: A treatment whose category names no record is refused
**Given**: the owner's session; `signature-lotus-facial` has category C0
**When**: `PUT /v1/treatments/signature-lotus-facial` with `{"category": "no-such-category"}` is sent; then the record is read
**Then**: 422 with the error code `VALIDATION_FAILED`; `details` holds field `category` with code `UNKNOWN_REFERENCE`; the read shows category C0
Traces: SC-30 (DATA-004 AC-11)
Check: fetch_url

**Scenario**: Deleting a category that treatments use answers 409 and nothing is removed
**Given**: the owner's session; the category `facial` is used by at least one treatment
**When**: `DELETE /v1/categories/facial` is sent; then `GET /v1/categories/facial` and `GET /v1/treatments?category=facial&limit=100` are read
**Then**: the DELETE answers 409 with the error code `CONFLICT`, and its detail code is `IN_USE` naming the field `treatments`; the category read answers 200; the treatment list still holds the treatments
Traces: SC-31 (DATA-004 AC-9)
Check: fetch_url

**Scenario**: A faq can be deleted, and a PUT to an unknown id answers 404
**Given**: the owner's session; a faq F exists
**When**: `DELETE /v1/faqs/<F>` is sent; then `GET /v1/faqs/<F>` is read; then `PUT /v1/faqs/no-such-faq` with `{"answer": "x"}` is sent
**Then**: the DELETE answers 204 with no body; the GET answers 404 `NOT_FOUND`; the PUT answers 404 `NOT_FOUND`
Traces: SC-32 (DATA-004 AC-10, AC-12)
Check: fetch_url

**Scenario**: Of two PUTs in turn to one record, the second is the stored value
**Given**: the owner's session; a faq F exists
**When**: `PUT /v1/faqs/<F>` with `{"answer": "First answer."}` is sent; then `PUT /v1/faqs/<F>` with `{"answer": "Second answer."}` is sent; then the record is read
**Then**: each PUT answers 200; the read shows `answer` "Second answer."
Traces: SC-33 (DATA-004 AC-14)
Check: fetch_url

**Scenario**: A wrongly typed field is refused with INVALID_TYPE and named
**Given**: the owner's session
**When**: `POST /v1/treatments` with `{"name": "Typed", "category": "facial", "minutes": "60", "price": 300000}` is sent (minutes as a string)
**Then**: 422 with the error code `VALIDATION_FAILED`; `details` holds `{"field": "minutes", "code": "INVALID_TYPE"}`; no record is added
Traces: contract (§3.8 Validation; §2.3 detail codes)
Check: fetch_url

**Scenario**: A body that is not a JSON object, or has the wrong Content-Type, answers 400
**Given**: the owner's session
**When**: `PUT /v1/faqs/<F>` is sent with the body `[1]` and `Content-Type: application/json`; then with a valid object body and `Content-Type: text/plain`
**Then**: both answer 400 with the error code `MALFORMED_REQUEST`; the faq is unchanged
Traces: contract (§2.1; §3.8 Errors)
Check: fetch_url

**Scenario**: The session check runs before the body is validated
**Given**: no session; then a customer session
**When**: `POST /v1/treatments` with `{"nonsense": true}` is sent by each
**Then**: the request without a session answers 401 and the customer's answers 403; neither answers 422
Traces: contract (§2.2 check order; §3.8 Errors)
Check: fetch_url

**Scenario**: A read-only field sent on a write is ignored, not refused
**Given**: the owner's session; `signature-lotus-facial` has `updated_at` U0
**When**: `PUT /v1/treatments/signature-lotus-facial` with `{"updated_at": "2001-01-01T00:00:00+07:00", "price": 450000}` is sent
**Then**: 200; the body's `updated_at` is later than U0 and not 2001-01-01; the body's `price` is 450000
Traces: contract (§2.5 declared-and-ignored fields; DATA-004 behaviour 3)
Check: fetch_url

**Scenario**: A query on the by-id read answers 400, and a non-numeric limit answers 422
**Given**: a seeded database
**When**: `GET /v1/treatments/signature-lotus-facial?limit=5` is read; then `GET /v1/treatments?limit=abc` is read
**Then**: the first answers 400 with the error code `MALFORMED_REQUEST`; the second answers 422 with the error code `VALIDATION_FAILED` and detail code `INVALID_TYPE` naming `limit`
Traces: contract (§3.5.3; §2.4)
Check: fetch_url

**Scenario**: The owner cannot add a second settings record
**Given**: the owner's session; the settings collection holds its one record
**When**: `POST /v1/settings` with a valid settings body is sent
**Then**: 409 with the error code `CONFLICT` and detail code `SINGLETON`; `GET /v1/settings?limit=100` still has `total` 1
Traces: contract (§3.8 Request body, SINGLETON)
Check: fetch_url

## D. Pictures (DATA-005)

**Scenario**: The owner uploads a JPEG and receives a picture URL
**Given**: the owner's session; a JPEG under the upload limit
**When**: `POST /v1/uploads` is sent as multipart with one part named `file` holding the JPEG
**Then**: a success status with the body `{"url": "<u>"}`, where the status is 200 per DATA-005 AC-1 (see Open points); `GET <u>` answers 200 with a WebP body (`RIFF` … `WEBP` header)
Traces: SC-34 (DATA-005 AC-1)
Check: fetch_url

**Scenario**: With no storage host the picture is served from `/v1/files/`
**Given**: the run has no `STORAGE_URL`; the owner's session
**When**: the owner posts a JPEG to `/v1/uploads`; then the returned url is read with GET
**Then**: the url starts with `/v1/files/`; the GET answers 200 with a WebP body
Traces: SC-34 (DATA-005 AC-6)
Check: fetch_url

**Scenario**: An upload without an owner's session is refused, and a customer's is forbidden
**Given**: no session; then a customer session
**When**: `POST /v1/uploads` with a JPEG is sent by each
**Then**: without a session 401 with the error code `UNAUTHENTICATED`; by the customer 403 with the error code `PERMISSION_DENIED`; neither returns a url
Traces: SC-35 (DATA-005 AC-2, AC-3)
Check: fetch_url

**Scenario**: A text file is refused as not a picture and nothing is stored
**Given**: the owner's session; a plain-text file `notes.txt`
**When**: `POST /v1/uploads` is sent as multipart with the text file as part `file`
**Then**: 422 with the error code `VALIDATION_FAILED` and detail code `NOT_A_PICTURE`; no url is returned
Traces: SC-35 (DATA-005 AC-4)
Check: fetch_url

**Scenario**: A seeded treatment's image still starts with `/images/`
**Given**: a seeded database
**When**: `GET /v1/treatments/signature-lotus-facial` is read
**Then**: the `image` field starts with `/images/`
Traces: SC-36 (DATA-005 AC-5)
Check: fetch_url

## E. Front end and management area (DATA-008, DATA-009)

**Scenario**: The treatments page shows twelve, and after "Show more" the 13th and 14th
**Given**: 14 treatments in the database; the browser opens `/treatments` with `VITE_API_URL` unset
**When**: the page is opened; then the visitor presses "Show more"
**Then**: before the press the list shows 12 treatment names; after the press it shows 14, and the names at positions 13 and 14 equal those of `GET /v1/treatments?limit=100` at those positions; the page is not reloaded
Traces: SC-37 (DATA-008 AC-1, AC-8)
Check: interact_page

**Scenario**: A search word found only on the 13th treatment shows that treatment
**Given**: as above; the 13th treatment in position order has a name word W that no name among the first 12 contains
**When**: the visitor types W into the menu's search box and presses Enter
**Then**: the list shows the 13th treatment's name; every name shown contains W
Traces: SC-37 (DATA-008 AC-2)
Check: interact_page

**Scenario**: A price saved in the management area shows on the menu without a reload
**Given**: the owner signs in on the sign-in page with the owner account; the menu's "Signature Lotus Facial" shows its current price P
**When**: the owner opens the management area's Treatments list, opens "Signature Lotus Facial", sets the price to 480000 and presses "Save changes"; then, in the same browser tab, the owner opens the menu at `/treatments`
**Then**: the form reports the save; the menu shows the treatment at the new price 480000 and not P
Traces: SC-38 (DATA-008 AC-3)
Check: interact_page

**Scenario**: A refused delete shows the server's message and changes nothing
**Given**: the owner is signed in; the Kinds of care list shows the category `facial`, which treatments use
**When**: the owner presses "Delete" on it and confirms "Delete Facial?" (the dialog's own wording)
**Then**: a notice shows the server's message for the refused delete; the category stays in the Kinds of care list; the menu still shows the treatments of that kind
Traces: SC-38 (DATA-008 AC-4; DATA-009 write-failed notice)
Check: interact_page

**Scenario**: With the API unreachable the menu draws without records and without a crash
**Given**: the backend is stopped, so the gateway answers the API with 502; the browser opens `/treatments`
**When**: the page has finished loading
**Then**: the page's heading and layout are drawn with no treatment cards; no error screen, blank page or uncaught error text is shown; no loading indicator remains
Traces: SC-39 (DATA-008 AC-9)
Check: render_url

**Scenario**: Searching the management list is answered over all records
**Given**: the owner is signed in; the management Treatments list; a treatment whose name word W1 sits beyond the first page of the list
**When**: the owner types W1 into the list's search box
**Then**: the list shows the treatment carrying W1, which was not on the first page before the search; the list's count and pages reflect the server's total for W1
Traces: SC-41 (DATA-009 AC-1)
Check: interact_page

**Scenario**: A search with no match shows the filtered-empty panel, and Clear filters restores the list
**Given**: the owner is signed in; the management Treatments list shows its first page
**When**: the owner types `zzqqxx` into the search box; then presses "Clear filters"
**Then**: the panel "Nothing matches those filters" is shown while the search runs; after "Clear filters" the list shows the first treatments again and the panel is gone
Traces: SC-41 (DATA-009 AC-9)
Check: interact_page

**Scenario**: A treatment added in the management area shows on the menu, and a faq deleted after confirmation leaves the Contact page
**Given**: the owner is signed in; the Questions list holds a faq the owner can delete
**When**: the owner presses "Add" on Treatments, fills in name "Lotus Test Ritual", a category, minutes 60, price 300000 and status "Bookable", and presses "Save changes"; the owner opens `/treatments`; then the owner presses "Delete" on that faq in Questions and confirms "Delete <question>?"; the owner opens the Contact page
**Then**: "Lotus Test Ritual" is in the Treatments list and on `/treatments`, which reads the database through the API; the deleted faq is gone from the Questions list and from the Contact page
Traces: SC-42 (DATA-009 AC-2, AC-4)
Check: interact_page

**Scenario**: Cancelling the delete dialog writes nothing
**Given**: the owner is signed in; the Questions list holds a faq F; the Contact page shows F
**When**: the owner presses "Delete" on F and then presses Cancel in the "Delete <question>?" dialog; the owner reloads the Questions list and opens the Contact page
**Then**: F is still in the Questions list and on the Contact page; the dialog has closed
Traces: SC-42 (DATA-009 AC-11)
Check: interact_page

**Scenario**: A treatment name of 61 characters shows the server's message naming "name"
**Given**: the owner is signed in; "Signature Lotus Facial" is open on its record page with name N0
**When**: the owner types a 61-character value into the Name field and presses "Save changes"
**Then**: the notice shows the server's message, which names the field `name` and the 60-character limit; the Name field and the Treatments list still show N0
Traces: SC-43 (DATA-009 AC-3)
Check: interact_page

**Scenario**: The Booking rules' cancel hours and a therapist's status are saved and read back by the site
**Given**: the owner is signed in; Booking rules shows cancel hours 4; a therapist T shows status "Taking bookings"
**When**: the owner sets cancel hours to 6 in Booking rules and presses "Save changes"; opens therapist T, sets status "Away" and saves; then opens `/treatments/signature-lotus-facial` in the same browser
**Then**: the treatment page reads "Free cancellation until 6 hours before"; reopening Booking rules shows 6; reopening therapist T shows "Away"
Traces: SC-43 (DATA-009 AC-7, AC-8)
Check: interact_page

**Scenario**: `src/data/` holds only `schema.json` and the API module
**Given**: the repository on this story's branch after the front end is built
**When**: the directory `code/frontend/src/data/` is listed and each file's exports are compared with the imports the pages already use
**Then**: the directory holds `schema.json` and `index.ts` only; `index.ts` exports `useCollection`, `useRecord`, `saveRecord`, `deleteRecord`, `uploadPicture` and `schema`, with the return shapes unchanged
Traces: SC-40 (DATA-008 AC-6, AC-7)
Check: manual
Why manual: listing a repository directory is not an instrument in the listed set. `run_tests` on the frontend can cover the exports once a test reads them; until then this case is UNVERIFIED.

## Not checked here

Each line names the criterion, why no listed instrument can answer it here, and the story that owns the rest.

- DATA-006 AC-1 and every `bookings` endpoint (DATA-006, DATA-007): owned by stories 5 and 6. Until they merge `/v1/bookings` answers 404; the zero-row check of `bookings` (SC-1) is read there as `GET /v1/bookings` total 0 (story 5). Not checked here.
- SC-37 AC-1 "one request for the first page": no listed instrument counts network requests; the case checks what the visitor sees.
- SC-37 AC-2 "the server is asked with `q`": same reason; the case checks that the term's record shows.
- SC-39 first clause (content hidden until record requests end, at most 1.5 s, nothing moving afterwards): needs a delayed API response, which no listed instrument produces. The unreachable clause is checked by its own case.
- DATA-005 upstream failure (storage host refuses; 503 UNAVAILABLE, nothing saved, notice shows the message): needs a refused storage host, which no listed instrument arranges.
- DATA-005 file too large (422 `FILE_TOO_LARGE`): a failure the requirement names but no story criterion does; to be added to the story's criteria by PM before a case is written.
- DATA-004 `IN_USE` for a treatment or therapist with bookings: needs bookings, owned by story 5.
- Concurrent PUTs (DATA-004 AC-14 read as true simultaneity): SC-33 covers the serial order the story states; simultaneous requests are not produced by any listed instrument.

## Open points for TL

1. **Unknown field on a record write.** The brief's general rule is `400 MALFORMED_REQUEST` for a field the contract does not define. Services §2.5 and DATA-004 AC-6 make the record-write exception `422 VALIDATION_FAILED` with detail `UNKNOWN_FIELD`. The cases follow the exception (the SC-29 case and the contract cases for fixed bodies at 400). TL to confirm before the backend is reviewed.
2. **Upload success status.** DATA-005 AC-1 says 200; services §3.10 says 201. The case accepts the status the story's test run receives and records which one it was; it does not judge the code. TL to pick one.
3. **Treatment count of 14.** The paging and sort cases use the requirement's example of 14 treatments. If the seed holds a different number, the cases read the seed's `total` and the paging numbers are recomputed from it, not assumed.
4. **`position` is not in the API.** Services §3.5.5 hides it, so the order cases (SC-9, SC-16) are checked by the sequence of items, not by reading the value.
5. **Field name of `source`.** DATA-001 stores it as the column `source`; the API names it `_source` (services §3.5.5). The cases read the API's `_source`.

## Coverage index

SC-1 → seed counts · SC-2 → seed record by record · SC-3 → Lotus values · SC-4 → seed references · SC-5 → DB CHECK (manual) · SC-6 → seed updated_at · SC-7 → restart ×2 · SC-8 → bookings examples (manual) · SC-9 → new record last · SC-10 → page 2 · SC-11 → limit clamp, below-1 · SC-12 → repeated category · SC-13 → price range · SC-14 → accent search · SC-15 → name-only search · SC-16 → default order · SC-17 → sort=-updated_at · SC-18 → price sort · SC-19 → list field filter · SC-20 → empty filter · SC-21 → unknown field 422, unknown collection 404 + empty list · SC-22 → field names, total across pages · SC-23 → by-id 200, 404 · SC-24 → PUT no session · SC-25 → customer POST 403 · SC-26 → faq POST 201 · SC-27 → price PUT · SC-28 → 61 refused, 60 accepted · SC-29 → unknown field, missing name · SC-30 → dangling category · SC-31 → IN_USE 409 · SC-32 → faq delete, PUT 404 · SC-33 → two PUTs · SC-34 → JPEG upload, /v1/files/ · SC-35 → no session/customer, text file · SC-36 → /images/ · SC-37 → Show more, search 13th · SC-38 → price on menu, refused delete · SC-39 → API unreachable · SC-40 → `src/data/` listing (manual) · SC-41 → server search, filtered-empty · SC-42 → add/delete journey, cancel writes nothing · SC-43 → 61-char notice, cancel hours and therapist status.

Criterion count: 43 story criteria (SC-1 – SC-43), each with at least one case. Contract cases: 13 (marked `Traces: contract`).

**Scenario**: `src/data/` holds only `schema.json` and the API module
**Given**: the repository on this story's branch after the front end is built
**When**: the directory `code/frontend/src/data/` is listed and each file's exports are compared with the imports the pages already use
**Then**: the directory holds `schema.json` and `index.ts` only; `index.ts` exports `useCollection`, `useRecord`, `saveRecord`, `deleteRecord`, `uploadPicture` and `schema`, with the return shapes unchanged
Traces: SC-40 (DATA-008 AC-6, AC-7)
Check: manual — listing a repository directory and reading exports is not an instrument in the listed set; `run_tests` on the frontend covers the imports and can be extended to cover the listing. UNVERIFIED until then.
