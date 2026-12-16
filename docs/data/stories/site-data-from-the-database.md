# Story — Site data from the database

Module: `data` · Requirements: DATA-001 – DATA-005, DATA-008, DATA-009 (DATA-006 and DATA-007 belong to the booking stories, see Out of scope)

## User story

As the **owner / admin** of Sen Trắng Spa, I want the treatments, kinds of care, therapists, plans, reviews, gallery, questions and booking rules to live in the database and be served and changed through one paged API, so that what I edit in the management area is what visitors see, and nothing I approved in the design is lost.
(Visitors are the readers of the public collections; customers' bookings are covered by stories 5 and 6.)

## Decisions taken (assumptions)

- Tables: nine, one per collection in `src/data/schema.json`. `bookings` is created **empty** with no endpoints in this story.
- Endpoints for `bookings` (list, get, POST, PUT, DELETE) are built by story 5 "Make a booking: bookings, free times and confirmation" and story 6 "Your account: your bookings and cancelling". Until they merge, `/v1/bookings…` answers 404; this is not a defect of this story. Generic collection routes here cover the eight other collections only.
- Write checks run in the order 401, 403, 422, 404/409. A customer session gets 403 on every write.
- Deleting a record still referenced by another gets 409 (category with treatments; treatment or therapist with bookings, once bookings exist).
- Unknown filter or sort field answers 422 naming the field. `settings` is one record, editable (PUT) and not deletable in practice by the UI; the API treats it like any collection.
- Without a configured storage host, pictures are served from `/v1/files/`.
- No collection of this site is added to by a visitor without an account, so no anonymous POST and no public rate limit is built here.

## In scope

1. Migration creating the nine tables (types, `max` CHECKs, `position`, `source`, `updated_at` + index `(updated_at DESC, id)`, foreign keys for `ref:`).
2. Seed migration for the eight non-booking collections, exactly as the JSON files hold them; idempotent on restart.
3. `GET /v1/<collection>` (paging, filters, ranges, accent/case-insensitive `q`, `search`, `sort`) and `GET /v1/<collection>/<id>`.
4. `POST`, `PUT`, `DELETE` per collection behind the owner's session, with validation.
5. `POST /v1/uploads` and `/v1/files/`.
6. Front end: rewrite `src/data/index.ts` to call the API (paging, `loadMore`, loading/error, `track()`, refetch after writes); delete every other file in `src/data/` except `schema.json`.
7. Management area keeps working on the new data with no component changes.

## Out of scope

- Every `bookings` endpoint, the booking price/status/reference rules, free times, privacy of a customer's own bookings, the 20-an-hour customer limit (DATA-006, DATA-007): stories 5 and 6. No test case for them here. The `bookings.json` examples are not seeded; they move into the test fixtures of those stories (any fixture needed here is in a `_test.go` file or `testdata/`).
- Sign-in, session creation and the management-area guard: stories 3 and 4 (this story only reads the session they provide).
- Any component, page or route change; import/export, history, soft delete.
- Contact message form (goes to Agent Team).

## UI scope

No new screens. Every existing public page and management list/dialog/record page (Treatments, Kinds of care, Therapists, Plans, Reviews, Gallery, Questions, Booking rules, Overview, the treatment record page) keeps its design and states; they now show server data. States that must hold: loading (table's own, hidden first load up to 1.5 s), empty ("Nothing here yet"), filtered-empty ("Nothing matches those filters" + "Clear filters"), write-failed notice, field errors. The Bookings list and the booking screens stay on the mock/404 behaviour until stories 5 and 6.

## Acceptance criteria

**Schema and seed**

- SC-1 [DATA-001 AC-1]: On a fresh database after start-up, the eight non-booking tables hold exactly as many records as their JSON files, and `bookings` exists with zero rows.
- SC-2 [DATA-001 AC-2]: Reading each seeded collection in position order matches its file record by record: same ids, field values, lists and order.
- SC-3 [DATA-001 AC-3]: The treatment "Signature Lotus Facial" has the same name, `price`, `price_long`, minutes and lists as in the file.
- SC-4 [DATA-001 AC-4]: Every `ref:` value in the seed (e.g. a treatment's `category`) names an existing record.
- SC-5 [DATA-001 AC-5]: Inserting a 61-character value into a text column with `max` 60 is refused by the database; 60 characters is accepted.
- SC-6 [DATA-001 AC-6]: A seeded record's `updated_at` equals the file's own value.
- SC-7 [DATA-001 AC-7]: Starting the server twice leaves the counts and values unchanged (nothing duplicated or overwritten, including records the owner has since edited).
- SC-8 [DATA-001 AC-8]: No migration or non-test file under `code/backend/` inserts into `bookings` or contains the bookings examples.
- SC-9 [DATA-001 AC-9]: A record added after seeding gets the largest existing position plus one.

**Reading**

- SC-10 [DATA-002 AC-1]: With 14 treatments, `GET /v1/treatments?page=2&limit=12` returns 2 items, `total` 14, `page` 2, `limit` 12.
- SC-11 [DATA-002 AC-2]: `?limit=1000` returns at most 100 items and reports `limit` 100; `limit` or `page` below 1 behave as 12 and 1.
- SC-12 [DATA-002 AC-3]: `?category=facial&category=body` returns records of either kind only.
- SC-13 [DATA-002 AC-4]: `?price_from=400000&price_to=600000` returns only prices in that range, both ends included.
- SC-14 [DATA-002 AC-5]: `?q=goi dau` and `?q=GỘI ĐẦU` both find "Gội đầu dưỡng sinh"; `đ` matches `d`.
- SC-15 [DATA-002 AC-6]: `?q=lotus&search=name` returns only records whose name contains it, not those matching in the description.
- SC-16 [DATA-002 AC-7]: With no sort, order is position then id (the owner's order).
- SC-17 [DATA-002 AC-8]: After a record is edited, `?sort=-updated_at` lists it first.
- SC-18 [DATA-002 AC-9]: `?sort=price` and `?sort=-price` order ascending and descending.
- SC-19 [DATA-002 AC-10]: `therapists?categories=facial` includes a therapist whose list holds `facial`.
- SC-20 [DATA-002 AC-11]: `?category=` (empty) does not narrow the list.
- SC-21 [DATA-002 AC-12]: An unknown filter or sort field answers 422 naming it; an unknown collection answers 404; no match answers 200 with `items: []`, `total: 0`.
- SC-22 [DATA-002 AC-13, AC-14]: Records use the file's field names (`shift_start`, `minutes_long`), and `total` counts matches across all pages.
- SC-23 [DATA-003 AC-1, AC-2, AC-3]: `GET /v1/treatments/signature-lotus-facial` is 200 with the record, an unknown id is 404, and a reference field holds the referenced id.

**Writes**

- SC-24 [DATA-004 AC-1]: A `PUT` with no session answers 401 and the record is unchanged.
- SC-25 [DATA-004 AC-2]: A customer's session on `POST` answers 403.
- SC-26 [DATA-004 AC-3]: The owner's `POST /v1/faqs` answers 201 with a server-made id and `updated_at`, and the record is last in default order.
- SC-27 [DATA-004 AC-4]: The owner's `PUT` of a treatment `price` of 480000 is read back as 480000 with a newer `updated_at`.
- SC-28 [DATA-004 AC-5, AC-13]: A treatment `name` of 61 characters answers 422 naming `name` and changes nothing; exactly 60 is accepted.
- SC-29 [DATA-004 AC-6, AC-7]: An unknown field (`colour`) or a missing required field (`name`) answers 422 naming the field.
- SC-30 [DATA-004 AC-11]: A treatment whose `category` names no record answers 422 naming `category`.
- SC-31 [DATA-004 AC-9]: Deleting a category used by treatments answers 409 and both remain.
- SC-32 [DATA-004 AC-10, AC-12]: Deleting a faq succeeds and its `GET` is then 404; a `PUT` to an unknown id is 404.
- SC-33 [DATA-004 AC-14]: Two `PUT`s in turn leave the second one's values stored.

**Pictures**

- SC-34 [DATA-005 AC-1, AC-6]: The owner posting a JPEG to `/v1/uploads` gets `{"url": …}` that opens as a WebP; with no storage host the url is under `/v1/files/`.
- SC-35 [DATA-005 AC-2, AC-3, AC-4]: An upload with no session is 401, by a customer 403, of a text file 422 with nothing stored.
- SC-36 [DATA-005 AC-5]: A seeded treatment's `image` still starts with `/images/`.

**Front end and management area**

- SC-37 [DATA-008 AC-1, AC-2, AC-8]: Treatments page makes one request for the first page to `/api/v1/…` (when `VITE_API_URL` is unset); "Show more" appends the 13th and 14th; a search term matching only the 13th sends `q` to the server and shows that record.
- SC-38 [DATA-008 AC-3, AC-4]: After the owner saves a price change, an open menu shows the new price without a reload; a server-refused write throws an Error with the server's message, shown in the form's notice, with nothing else changed.
- SC-39 [DATA-008 AC-5, AC-9]: On first load a page's content stays hidden until its record requests end (at most 1.5 s) and does not move afterwards; with the server unreachable the hook ends loading with an error and the page draws without records, without crashing.
- SC-40 [DATA-008 AC-6, AC-7]: `src/data/` holds only `schema.json` and `index.ts`, whose exports and return shapes are unchanged.
- SC-41 [DATA-009 AC-1, AC-9]: In a management list the search box and filters are answered by the server across all records with correct totals and pages; empty and filtered-empty panels show.
- SC-42 [DATA-009 AC-2, AC-4, AC-11]: Adding a treatment or deleting a faq (after "Delete <name>?" confirmation) shows in the list, the public page and the database; cancelling the dialog writes nothing.
- SC-43 [DATA-009 AC-3, AC-7, AC-8]: A 61-character name shows the server's message naming `name`; changing the Booking rules' cancel hours is saved as one record and read back by the site; a therapist's status, working days and shift are saved for the booking stories to read.

## Dependencies

- Needs the session and roles from story 3 "Owner sign-in: admin session and guarded management area" and story 4 "Customer sign-up and sign-in: accounts"; until they land, write tests use a test session.
- Stories 5, 6 and 7 depend on this one's tables and generic read/write code.
- No external accounts or keys are needed. The storage host for pictures is optional (`/v1/files/` is the fallback).

## Notes

- This story has 43 criteria, slightly over the guideline; the read criteria are tightly coupled to the writes and the front-end rewrite, so it is kept as one slice.
