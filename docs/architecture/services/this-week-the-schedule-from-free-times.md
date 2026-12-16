# Service design — This week: the schedule from free times (story 7, module `booking`)

Requirement: BOOK-007 (reads BOOK-003). Tables: `docs/architecture/erd/this-week-the-schedule-from-free-times.md` (no schema change). Paths are written without `/api`; the edge strips it.

This story builds **no endpoint**. The page reads two public endpoints that earlier stories own — `GET /v1/availability` (merged §3.9, built by story 5) and `GET /v1/therapists` (merged §3.5, built by story 2) — and the UI PR's mock is swapped for the first. It extends the merged contract and **uses it unchanged**: no endpoint, error code or `details[].code` is added. What it adds is what the page asks, what must hold for that exact request, the frontend swap, and the tests that prove BOOK-007 against the real endpoint.

## 1. Endpoints this story uses

| Endpoint | Auth | Owner | Used how |
|---|---|---|---|
| `GET /v1/availability?minutes=60&days=7` | none | story 5 | once per page load |
| `GET /v1/therapists?limit=50` (through `useCollection("therapists", { pageSize: 50 })`) | none | story 2 | once per page load, as every other page does |
| `GET /v1/bookings`, `GET /v1/settings` | — | — | **never called by this page** (SC-2) |

## 2. Decisions made at this gate

The UI PR (#21) mock, `src/lib/mock/this-week-the-schedule-from-free-times.ts`, was read here. It returns the merged §3.9 envelope field for field (`minutes`, `from`, `days`, `therapists[].therapist`, `days[].date`, `times[].start`, `times[].is_free`), and `src/lib/schedule.ts` maps it to `therapist → date → {start, free}`. That shape is sound and is kept; the swap is one function.

| # | Decision | Rejected alternative, and why |
|---|---|---|
| S1 | **The page's request is exactly `GET /v1/availability?minutes=60&days=7`.** No `from` (the server's today, `bizclock`), no `treatment`, no `therapist`. Without `treatment` the answer holds **every** therapist, an `away` one with `times: []` on every day (merged §3.9), which is how the page draws "Off" for Away (SC-7) with no second request and no `status` check in the browser. | Sending `treatment` to narrow: the page has none, and with it an `away` therapist would vanish from the answer instead of drawing "Off". Sending `therapist` per row: six requests for one table. |
| S2 | **Off = the answer has that therapist-day and its `times` is empty** (`isOff`). A therapist or a day the answer does not contain is **not** off: it is unanswered and draws as for no records (hours, no times, no label). This is the whole behaviour of SC-17 (failed read) and of the first paint before the answer lands. | Treating a missing day as off: a failed read would stamp "Off" on every day of every therapist, which is false information, not an empty state. |
| S3 | **One read per load, never refetched, never cached.** `useWeek()` requests on mount; the day picker (`?day=`) changes state only (SC-5). No `from` is sent, so a page left open past midnight keeps its first answer; the visitor's reload is the refresh (SC-13, SC-18). `Cache-Control: no-store` comes from the server (merged §2.1) and the client adds no `cache` option of its own. | Polling or refetching on focus: nobody asked, and each refetch is a full availability read on a public endpoint. |
| S4 | **The request is public: `credentials: "omit"`.** The endpoint reads no session, so the page sends none; a signed-in and a signed-out visitor get byte-identical answers (SC-1). This is the one client in the project that omits the cookie, because it is the only one whose server side ignores it. | `credentials: "include"` as the booking client: sends the session cookie to an endpoint that must not depend on it, for no gain. |
| S5 | **Every non-`200`, a body that is not JSON, a body without a `therapists` array and `fetch` throwing all reject** the client's promise, and `useWeek` turns a rejection into the empty week. There is no error state, no message and no retry (BOOK-007 failure "Upstream failure"). A `422` or a `400` cannot occur for this fixed query and is treated as any other failure if it ever does. | A failure banner: the design draws none and the story forbids new copy. A retry loop: hides a broken deploy behind spinning requests. |
| S6 | **No new rate limit.** The merged contract limits writes and sign-in only; reads are not limited. This read costs three tiny queries (ERD A1). | A per-IP limit on a public, anonymous read the SRS wants every visitor to reach: it would 429 a spa's shared Wi-Fi. Revisit if the access log shows abuse. |
| S7 | **The page's data requests are the therapists read and one availability read; shared chrome is not the page.** `SiteFooter` reads `categories` on every page. SC-2 is asserted as: no request to `/v1/bookings`, none to `/v1/settings`, exactly one to `/v1/availability`, exactly one to `/v1/therapists`. | Asserting "no other request at all": fails on the footer for a reason unrelated to this story. |
| S9 | **Conflict with SC-9 / BOOK-007 AC-6, resolved in favour of the merged contract.** The story says that with Minh Thư's 14:00 booked, "15:00 is a link". With the seeded `buffer_minutes = 15` a 60-minute booking 14:00–15:00 makes 15:00 `TIME_TAKEN` (story 5 §6: 15:00 taken, 15:30 accepted), so the endpoint answers `is_free: false` for 15:00 and the page, which only draws `is_free`, strikes it through. The page does not change and the buffer rule does not bend: a time the page showed as a link that `POST /v1/bookings` then refuses with 409 is the exact defect BOOK-003 rule 3 forbids. Tests of SC-9 and SC-10 therefore use a start the buffer leaves free (16:00 after a 14:00 booking, or 15:00 in a fixture with `buffer_minutes = 0`); the page's behaviour (taken = struck, free = link to `/book?therapist=minh-thu&date=<day>&time=<HH:MM>`) is unchanged. | Making the page link a buffer-blocked time, or adding a "visible but unbookable" third state: a state the design does not draw and a link the Book page would have to refuse. |
| S8 | **The client module is `src/lib/schedule.ts`, already named by the UI PR** (the repository's `src/lib/{story-slug}.ts` convention is not applied: the UI PR chose the page's name and the file holds the mapping and the helpers that `Schedule.tsx` and the tests import, which the swap would only strip a function from). | Renaming to the story slug: churn in an approved UI file with no reader benefit. |

## 3. The request, exactly

```
GET /v1/availability?minutes=60&days=7
Accept: application/json
```

Success (`200`, `Cache-Control: no-store`) is merged §3.9's envelope with `minutes: 60`, `days: 7`, `from` = the spa's today and `therapists[]` in team order, **every** therapist present, each with exactly seven `days[]` entries. The fields are the only ones that exist:

| Field | Page uses it for |
|---|---|
| `therapists[].therapist` | joins to the therapists collection by `id` |
| `…days[].date` | joins to the day picker's `YYYY-MM-DD` |
| `…times[]` empty / non-empty | Off / working (S2) |
| `…times[].start` | the hourly list (`toMinutes(start) % 60 === 0`); the link's `time` |
| `…times[].is_free` | link or struck-through text |

`from` and `minutes` and `days` are echoed and **not read** by the page. The page does not use the answer's `from` to build its days (S3 above and ERD T3).

Errors a consumer can see are merged §3.9's, none reachable by this fixed query except:

| HTTP | `error.code` | When | Page |
|---|---|---|---|
| 500 | `INTERNAL` | a query failed | empty week (S5) |
| 503 | `UNAVAILABLE` | the database refused the connection | empty week (S5) |
| 400 / 422 | `MALFORMED_REQUEST` / `VALIDATION_FAILED` | not reachable: the query is a constant | empty week (S5) |

## 4. Frontend: what changes when the mock goes

The pages, copy, tokens and layout are approved and **do not change**. The BE PR touches these frontend files and no others:

| File | Change |
|---|---|
| `src/lib/schedule.ts` | `getAvailability(minutes, days)` stays the one function the hook calls, but is **defined here** instead of imported from the mock: `fetch(`${base}/v1/availability?minutes=${minutes}&days=${days}`, { credentials: "omit", headers: { Accept: "application/json" } })`, `base = (import.meta.env.VITE_API_URL ?? "/api")` with the trailing slash trimmed (the data module's base). It rejects per S5 (non-`ok`, not JSON, `therapists` not an array). `toWeek`, `useWeek`, `isOff`, `hourlyTimes` and the `AvailabilityAnswer` type are unchanged. `useWeek` keeps `track(...)` so the first-load hold waits for the answer, and gains an `AbortController` aborted on unmount in place of the `live` flag only if it stays simpler; the empty-week-on-failure behaviour is unchanged. |
| `src/lib/mock/this-week-the-schedule-from-free-times.ts` | **deleted** (it imports `data/bookings.json` and `data/settings.json`, which the data story deletes). |
| `src/test/schedule.test.ts` (new) | `toWeek`, `isOff`, `hourlyTimes` over a literal answer; `getAvailability` against a stubbed `fetch`: the URL is exactly `…/v1/availability?minutes=60&days=7`, one call, `credentials: "omit"`, a `500`, a non-JSON body, a body with no `therapists` and a thrown `fetch` each reject. |

`src/lib/booking.ts` keeps every export: `src/test/booking.test.ts` still exercises `slotsFor`, `worksOn` and `nextDays`, and `Schedule.tsx` still imports `nextDays`. After this story nothing in `src/pages` calls `slotsFor` or `worksOn`; deleting them is a separate cleanup, not this PR. Nothing in `App.tsx`, `content.json`, `theme.css` or `index.css` changes (`/schedule` is mounted, `pages.schedule.*` is reused).

Production builds make one availability request per load. In development React's StrictMode runs the mount effect twice, so the browser flows of SC-2 and SC-5 are run against the production build (`npm run build` served), not `vite dev`.

## 5. Backend: what the BE PR adds

No handler, route, table or migration. The BE PR adds **tests** to the availability handler's suite (story 5's `internal/server/availability_test.go` file or a sibling named `week_test.go`; neither base name is a collection name) and nothing else in `code/backend/`. They call the real handler against a migrated Postgres (`TEST_DATABASE_URL`) with the `bizclock` fixed to Wednesday 2026-12-16 and fixtures written as literals:

| SC | Test |
|---|---|
| 1 | no cookie: `GET /v1/availability?minutes=60&days=7` → `200`, `Cache-Control: no-store`; the same request with an admin cookie and a customer cookie returns the **identical body** |
| 3 | serialise the answer for a database holding a booking by "Linh Trần" with email, phone and a note: none of those strings, nor `bk-`, `ST-`, `pending`, `confirmed`, `price`, `status`, occurs; the top-level keys are exactly `minutes, from, days, therapists`; each therapist has exactly `therapist, days`; each day exactly `date, times`; each time exactly `start, is_free` |
| 4 | `from` = `2026-12-16`, `days` = 7, `minutes` = 60 echoed; every therapist has exactly seven consecutive dates |
| 6 | Lan Anh (Mon–Sat, 09:00–17:00, `days_off = {2026-12-24}`), `BUSINESS_NOW` on 2026-12-21 → `times` non-empty Mon 21 … Sat 26 except Thu 24 (`[]`), Sun 27 `[]` |
| 7 | a therapist with `status = 'away'` is **present** with `times: []` on all seven days (not omitted) |
| 8 | Minh Thư (13:00–21:00) on a working day: the starts at `:00` are 13:00 … 20:00 (the `:30` ones are there too, the page filters), none before 13:00 and none whose end passes 21:00 |
| 9, 10, 18 | a live booking 14:00–15:00 of Minh Thư, `buffer_minutes = 15`: `14:00` and `15:00` are `is_free: false` (S9), `16:00` is `true`; with `buffer_minutes = 0`, `15:00` is `true`; after the booking becomes `cancelled`, `14:00` is `true` in the next read, with no other step |
| 13 | the owner's `PUT /v1/therapists/minh-thu` with `shift_start: "14:00"` → the next read starts at 14:00 (no cache) |
| 14 | `BUSINESS_NOW` 2026-12-16T15:00+07:00 with `lead_minutes = 120`: today's 16:00 is `false`, 17:00 is `true` |
| 15 | every start of a therapist-day held by live bookings is `false` and the day still lists them (`times` non-empty) |
| 17 | not a backend case (frontend, below) |

**Hourly stays in the page, not the endpoint.** The `:30` starts are in the answer (merged §3.9 is one shape for both pages, story 5 B1); the page keeps the `% 60 === 0` filter (SC-8). Adding a server filter would give the endpoint a second parameter this contract does not have.

## 6. Which acceptance criteria are proved where

| SC | Proved by |
|---|---|
| 1, 3, 4, 6, 7, 8, 9, 13, 14, 15, 18 | the backend tests of §5 |
| 2 | frontend test with a stubbed `fetch` recording calls while `Schedule` renders: no call whose path contains `/v1/bookings` or `/v1/settings`; exactly one to `/v1/availability?minutes=60&days=7`; exactly one to `/v1/therapists`; plus a browser flow at Verify against the production build |
| 5, 10, 11, 12, 16 | the UI PR's page tests (day picker, `?day=`, link target, "Off", table hidden below 768px, tinted column), re-run unchanged against an availability fixture; the browser flow at Verify at 375 px and 1440 px |
| 17 | frontend test: `fetch` rejecting and answering `500`: the page renders the seven days, each therapist and the shift hours, no times, no "Off", and no uncaught error (`window.onerror` and `unhandledrejection` stay silent) |
| 1 (no redirect), 2, 3 (rendered markup) | browser flow at Verify, signed out: URL stays `/schedule`; the network log holds the two requests and `document.body.innerHTML` holds no `bk-`, `ST-`, email, phone or "pending"/"confirmed" |

## 7. Where code lives

| File | Contents |
|---|---|
| `code/frontend/src/lib/schedule.ts` | the client and mapping (§4) |
| `code/frontend/src/test/schedule.test.ts` | §4 tests |
| `code/backend/internal/server/week_test.go` (or the story 5 availability test file) | §5 tests |

No `.env.example` change, no secret, no setup step at a provider.

## 8. Open points (none blocking)

| Point | Owner |
|---|---|
| This story's BE and FE swap need story 5's `GET /v1/availability` merged; the order is story 5 BE, then this one. | orchestrator |
| `GET /v1/availability` has no rate limit (S6). | none, revisit on evidence |
| S9: story SC-9 and BOOK-007 AC-6 say 15:00 is a link after a 14:00 booking; with the 15-minute buffer it is taken. Test cases must use 16:00 (or a zero-buffer fixture). The SRS example should say 16:00. | Test (test cases), PM (SRS wording) |
