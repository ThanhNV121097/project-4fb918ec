# Service design — Site data from the database (story 2, module `data`)

Requirements: DATA-001 – DATA-005, DATA-008, DATA-009 (DATA-006 / DATA-007 and every `bookings` endpoint belong to stories 5 and 6). Tables: `docs/architecture/erd/site-data-from-the-database.md`.

This story serves **eight collections** — `treatments`, `categories`, `therapists`, `plans`, `reviews`, `gallery`, `faqs`, `settings` — through one schema-driven list, get and write layer, plus `POST /v1/uploads` and `GET /v1/files/{name}`, and rewrites the front end's one data module to call them. It extends the project-wide contract (error envelope and catalog, pagination, auth model, check order, record enums — the merged `services.md` §2, §3.5, §3.8, §3.10) and **uses it unchanged**: the paths, status codes and `details[].code` values below are that contract made precise enough to build and test. Every path is written without `/api`; the edge strips it. A failed query is `INTERNAL` (500); `UNAVAILABLE` (503) is only a refused or lost connection (`apikit.Classify` already does both).

## 1. Decisions made at this gate

| # | Decision | Why / what it settles |
|---|---|---|
| S1 | `/v1/bookings…` answers **404 NOT_FOUND to every method and every caller** until story 5 mounts its routes, **before** the session is looked at. | The story says so; whether a collection is served is not a secret, so "unknown or not yet served" is checked first. The registry simply has no `bookings` entry yet. |
| S2 | On `PUT`/`DELETE` of an id the order is session 401 → role 403 → **id lookup 404** → body shape 400 → fields 422 → state 409. | The story text lists "422, then 404/409"; the merged contract (§2.2) puts the 404 where the row is looked up, before 422. The merged contract wins. No acceptance criterion differs: SC-29/30/32 use existing ids. |
| S3 | Writes are decided by a **`principal.Authenticator` seam**: this story defines it and a default that identifies nobody; story 3 supplies the real one. Until story 3 lands every write answers 401 (safe, as the overview says). Tests pass a test authenticator. | Story 2 comes before the session exists (stories 3 and 4 are still in review). The seam keeps story 2 from owning any session code, and story 3 from editing story 2's handlers. |
| S4 | The URL `POST /v1/uploads` answers is the one **`upload.Store.URL` builds**: `/api/v1/files/<name>.webp` when `STORAGE_URL` is empty, `<STORAGE_URL>/<name>.webp` otherwise. The route that serves it is `GET /v1/files/{name}` (the `/api` is the edge's). | The merged §3.10 example shows `/v1/files/…`; the browser's address is `/api/v1/files/…` and a stored value must be what the browser loads. "Under `/v1/files/`" (SC-34) still holds as a substring, and a test opens the URL through the stripped path. |
| S5 | Upload failures are answered by the handler, **not** by `upload.Status` (which says 413/415): not a picture → 422 `NOT_A_PICTURE`; over the package's limit → 422 `FILE_TOO_LARGE`. A storage failure of the local directory → 500 `INTERNAL`. | The merged contract and SRS say 422. `503` in §3.10 cannot occur: the package writes `UPLOAD_DIR` and never calls the storage host (`STORAGE_URL` is only the address pictures are served from). |
| S6 | `GET /v1/files/{name}` is registered with a **one-segment wildcard**, not as the subtree `/v1/files/`. | In Go's `ServeMux` `GET /v1/files/` and `GET /v1/{collection}/{id}` overlap and neither is more specific: registering both panics at start. With `{name}` the literal segment wins. `upload.Store.Files()` reads the last path segment, so it is mounted as is. |
| S7 | `limit` above 100 is clamped to 100 and **the answer's `limit` says 100**; the front end divides by the answer's `limit`. The management form's `pageSize: 200` for a `ref:` list therefore gets the first 100 records. | DATA-002 AC-2. The largest referenced collection today is 14 treatments; a second look is due only if one passes 100. |
| S8 | Records are served with `_source`, `_invented` (always, `[]` when none), `updated_at`, `id`, and the schema's fields — **never** `position`, `created_at`, or `_picture` (ERD D2). A nullable field with no value is `null`. | One shape for the front end. |
| S9 | The front end's `collections()` becomes a **read-through cache** of what the API has returned; reading a collection's key starts one fetch if nothing is cached (§8.4). | The management area's `nameIn("categories", r.category)` and `fieldsOf()` read `collections()` synchronously, and "no component changes" is a hard rule. Without it the Treatments list would show the id `facial` where it showed "Facial care". |
| S10 | No public write exists, so **no rate limit is built here**, and `ratelimit` is not imported. | The story's decision; DATA-006 rule 2. |

## 2. Cross-cutting rules this story applies

- **Auth**: guests read the eight collections and the files; only role `admin` writes or uploads. A customer's session gets 403 on every write and on upload. Roles come from the session only, never from a request value.
- **Check order on every write**: (1) collection served? 404 → (2) session 401 → (3) role 403 → (4) `POST /v1/settings` 409 `SINGLETON` → (5) `PUT`/`DELETE`: id exists? 404, then `DELETE` of the settings record 409 `SINGLETON` → (6) `Content-Type: application/json`, one JSON object, ≤ 1 MiB, no body on `DELETE` → 400 → (7) every field rule → 422 listing **all** failing fields → (8) references and database conflicts → 422 `UNKNOWN_REFERENCE` / 409.
- **Error envelope, catalog, `details[].code`**: exactly the merged §2.3. Codes used by this story: `MALFORMED_REQUEST`, `VALIDATION_FAILED` (`REQUIRED`, `TOO_LONG`, `OUT_OF_RANGE`, `INVALID_FORMAT`, `INVALID_TYPE`, `NOT_ONE_OF`, `UNKNOWN_FIELD`, `UNKNOWN_REFERENCE`, `NOT_A_PICTURE`, `FILE_TOO_LARGE`), `UNAUTHENTICATED`, `PERMISSION_DENIED`, `NOT_FOUND`, `CONFLICT` (`IN_USE`, `SINGLETON`), `INTERNAL`, `UNAVAILABLE`. **No new code is added.** `RATE_LIMITED` is not produced here.
- **Detail messages name the field in words** ("Name is longer than 60 characters."): the management form shows them, and SC-28/43 read "naming `name`" off both `details[].field` and the text.
- **Caching**: every collection and record answer carries `Cache-Control: no-store`. File answers are `immutable` (the package sets it).
- **Time**: instants are RFC 3339 in the spa's zone (`BUSINESS_TIMEZONE`, default `Asia/Ho_Chi_Minh`), whole seconds — so a seeded `2026-12-01T09:00:00+07:00` is served character for character (SC-6). Ordering uses the stored microseconds.
- **Per-statement timeout**: 5 s, from the request context. **One log line per request** (`request_id`, method, route pattern, status, duration, `user_role` = `guest`/`customer`/`admin`; no query string, no body) is written by a middleware added in this story.

## 3. Backend structure

### 3.1 Routing

`server.Handler(pool *pgxpool.Pool, opts ...Option)` keeps its call shape (a variadic parameter changes no caller); story 3 passes `server.WithAuthenticator(a)`. A new `internal/server/records.go` holds one function, `mountRecords(mux, deps)`, called by one line in `routes`.

| Pattern | Handler | Notes |
|---|---|---|
| `GET /v1/{collection}` | list | |
| `GET /v1/{collection}/{id}` | one | any query parameter → 400 `MALFORMED_REQUEST` |
| `POST /v1/{collection}` | add | |
| `PUT /v1/{collection}/{id}` | change | |
| `DELETE /v1/{collection}/{id}` | delete | |
| `POST /v1/uploads` | upload | literal segment beats `{collection}` |
| `GET /v1/files/{name}` | `upload.FromEnv().Files()` | S6 |

Stories 3–7 register their fixed paths (`/v1/auth/…`, `/v1/availability`, `/v1/bookings` add, `/v1/bookings/{id}/cancel`) beside these; a literal always beats `{collection}`. The path guard (`apikit.PathGuard`) already answers 404 to `..`, `%2f` and empty segments.

### 3.2 The session seam — `internal/principal`

| Name | Meaning |
|---|---|
| `type Identity struct { UserID string; Role string }` | `Role` is `""` (guest), `"customer"` or `"admin"`. `UserID` is a uuid string, empty for a guest. |
| `type Authenticator interface { Identify(r *http.Request) (Identity, error) }` | An error is an infrastructure failure (→ 500/503 through `apikit.Fail`); "no session" is a zero `Identity`, not an error. |
| `principal.Anonymous` | The default: always the zero `Identity`. |
| `principal.Middleware(a)` / `principal.From(ctx)` | Resolve once per request, put the `Identity` in the context. |
| `principal.RequireAdmin(id) *apikit.Error` | nil for `admin`; 401 `UNAUTHENTICATED` for a guest; 403 `PERMISSION_DENIED` for anything else. |

Story 3 implements `Authenticator` against `sessions` and passes it in; no handler of this story changes. Tests use a header-driven authenticator in a `_test.go` file.

### 3.3 The registry — `internal/records`

One table-driven `Collection` per served name, hand-written (the rules beyond `schema.json` — closed sets, ranges, cross-field pairs — live here, and the backend image's build context does not contain the front end).

| Part | Contents |
|---|---|
| `Collection` | `Name`, `Table`, `Fields []Field`, `SlugFrom` (field the new id is made from), `Singleton bool`, optional `Scope` (a per-caller `WHERE` fragment; nil for all eight collections here, story 6 sets it for `bookings`) |
| `Field` | `Key`, `Column`, `Kind` (`Text, Long, Image, Int, Price, Bool, List, Ref, Date, Time`), `Required`, `ReadOnly`, `Hidden`, `Private`, `Nullable`, `Max` (characters), `Options`, `Ref` (target collection), `Min`/`MaxValue`, `Search` (in the default search set) |
| Parity test | A Go test reads `../frontend/src/data/schema.json` when it exists (it does in CI and in the repository; it skips only in the image build) and fails if any of the eight collections' keys, types, `max`, `required`, `readonly`, `hidden`, `options`, `ref:` target or `private` differ from the registry. `bookings` is excluded by name, with a comment story 5 removes. |

**Default search set** (when `search` is absent), per collection: `treatments`: `name, summary, description, aftercare` · `categories`: `name, blurb` · `therapists`: `name, role, bio` · `reviews`: `name, body` · `plans`: `name, tagline, best_for` · `gallery`: `caption` · `faqs`: `question, answer` · `settings`: none (so `q` matches nothing there). Rule: a text or longtext field with no `options`, not read-only, not hidden, not a date or time.

## 4. Reading

### 4.1 `GET /v1/{collection}`

**Auth**: none. **Collection not served** (unknown, or `bookings` — S1): 404 `NOT_FOUND`.

**Query parameters**

| Name | Type | Rule |
|---|---|---|
| `page` | integer | default 1; below 1 → 1; not an integer → 422 `INVALID_TYPE` naming `page`; beyond 1,000,000 answers an empty page |
| `limit` | integer | default 12; below 1 → 12; above 100 → 100 (S7); not an integer → 422 `INVALID_TYPE` naming `limit` |
| `<field>` | per field | Any schema field of the collection, plus `id` and `_source`. Equality, **exact and case-sensitive** (the values come from the option lists). Repeat it for "either": `category=facial&category=body`. A **list** field matches when its array overlaps the values (`col && $n::text[]`): `therapists?categories=facial`. A boolean is `true` / `false`; a number or price is an integer; a date is `YYYY-MM-DD`; a time `HH:MM`. A value of the wrong form → 422 `INVALID_TYPE` naming the parameter. **Empty values are dropped**: `?category=` filters nothing (SC-20), and `?a=&a=x` is `a=x`. `updated_at` has no equality filter: `updated_at=…` → 422 `INVALID_TYPE` ("use `updated_at_from` and `updated_at_to`"). |
| `<field>_from`, `<field>_to` | number, price, date, time, or `updated_at` | Both ends inclusive. Other kinds → 422 `INVALID_TYPE` naming the parameter; an unparsable value → 422 `INVALID_FORMAT`. For `updated_at`, a date-only `_from` is that day's start and a date-only `_to` is that day's end in the spa's zone; a full RFC 3339 instant is used as given. |
| `q` | string | ≤ 200 characters (else 422 `TOO_LONG`). Split on whitespace; the **first 8 words** count. **Every** word must be found, in **any** of the searched fields, ignoring capitals and accents (`đ`→`d`): `strpos(fold_text(concat_ws(' ', <fields, lists joined by ' '>)), fold_text($word)) > 0` for each word, so `%` and `_` in a word are plain characters and no `LIKE` escaping exists to get wrong. Blank `q` filters nothing. |
| `search` | comma list or repeated | Fields `q` looks in. Each must be a text, longtext or list field of the collection: unknown name → 422 `UNKNOWN_FIELD`; another kind → 422 `INVALID_TYPE`; never a field the caller may not read (none exists in these eight). Absent → the default search set (§3.3). Without `q` it does nothing. |
| `sort` | one field | A schema field, `id`, or `updated_at`; `-` prefix for descending. Anything else → 422 `UNKNOWN_FIELD`. Text fields sort by `fold_text(col)`, then `col`, so accented letters sort with their base letter; `NULLS LAST` both ways; **always** `, id ASC` as the last key (SC-18). **No `sort`: `ORDER BY position, id`** — the owner's order (SC-16). |

Any other parameter name → **422 `VALIDATION_FAILED`**, detail `UNKNOWN_FIELD` naming it (`?nonsense=1`, SC-21) — an exception the merged §2.5 already records for list queries. A name ending `_from` / `_to` whose stem is unknown names the whole parameter.

Column and table names in the SQL come **only from the registry**; request values are bound as `$n` parameters. A request with several unknown or malformed parameters lists each in `details`.

**Response `200`**

```json
{
  "items": [
    { "id": "signature-lotus-facial", "category": "facial", "name": "Signature Lotus Facial",
      "summary": "A six-step facial built around white lotus, for tired or dull skin.",
      "image": "/images/use-signature-lotus-facial.webp", "image_back": "/images/treatments-signature-lotus-facial.webp", "image_detail": "",
      "minutes": 60, "price": 590000, "minutes_long": 90, "price_long": 790000,
      "popular": true, "tint": 1, "status": "live", "description": "…", "steps": ["…"], "herbs": ["…"], "good_for": ["…"], "aftercare": "…",
      "updated_at": "2026-12-01T09:00:00+07:00", "_source": "assumed", "_invented": [] }
  ],
  "total": 12, "page": 1, "limit": 12
}
```

`total` counts every match (one `count(*)` with the same `WHERE`), not the page. No match → `200 {"items": [], "total": 0, "page": 1, "limit": 12}`. A page past the end → `items: []`, `total` unchanged. `page` and `limit` are the **effective** values.

**Errors**: 404 `NOT_FOUND`; 422 `VALIDATION_FAILED` (`UNKNOWN_FIELD`, `INVALID_TYPE`, `INVALID_FORMAT`, `TOO_LONG`); 500 `INTERNAL`; 503 `UNAVAILABLE`. No 401/403: all eight are public.

### 4.2 `GET /v1/{collection}/{id}`

`200` the record, not wrapped (reference fields hold the referenced id: SC-23). `404 NOT_FOUND` for an unknown id or collection, with no record body. Any query parameter → 400 `MALFORMED_REQUEST`. `500` / `503` as above. `GET /v1/settings/spa` is the one settings record.

## 5. Writing

All three methods are for role `admin` only, in the order of §2. Responses carry the record **as stored** (a `SELECT` after the write, in the same transaction).

### 5.1 `POST /v1/{collection}` — add

`201`, header `Location: /v1/{collection}/{id}`, body the record. `POST /v1/settings` → 409 `CONFLICT` / `SINGLETON` (step 4, before the body is read).

The server makes: `id` (slug of the collection's `SlugFrom` — `name`; `question` for `faqs`; `caption` for `gallery`, else `picture`; fold accents with the same letter map as `fold_text`, `đ`→`d`, anything but `a-z0-9` becomes `-`, runs collapsed, trimmed, cut to 72 characters; if the id is taken or empty-after-folding, `-` plus 4 random lowercase hex characters, up to 5 tries then 500), `position` (`COALESCE(max(position) + 1, 0)` in the `INSERT`), `created_at`, `updated_at` (`now()`), `source` (`owner`). An absent field takes its column default.

### 5.2 `PUT /v1/{collection}/{id}` — change (merge, not replace)

`200`, the record. In **one transaction**: `SELECT … FOR UPDATE` the row (absent → 404) → merge the keys sent over the stored record → validate → `UPDATE` only the columns sent, `updated_at = now()` → read back. The row lock applies two `PUT`s in arrival order; the later wins and nothing is merged beyond the keys it sent (SC-33). A key not sent is unchanged; `null` clears a **nullable** field (`therapists.joined`, `reviews.treatment`); `""` is also taken as "none" for those two; `null` for any other field → 422 `REQUIRED`. Cross-field rules run on the **merged** record, so changing only `minutes` is checked against the stored `minutes_long`.

### 5.3 `DELETE /v1/{collection}/{id}` — delete

`204`, no body, no cascade. A body → 400. `settings` → 409 `SINGLETON`. Otherwise `DELETE … WHERE id = $1`; a foreign-key violation (SQLSTATE `23503`) becomes **409 `CONFLICT`**, detail `IN_USE`, `field` = the referencing table taken from the constraint name `fk_<table>_<column>` (`treatments`, `reviews`, later `bookings`), message "3 treatments still use this kind of care." — nothing is deleted (SC-31). A `categories` delete first checks `therapists.categories` (`$1 = ANY(categories)`, one row-count query) and answers the same 409 with `field: "therapists"`. A deleted id is then 404 on `GET` (SC-32).

### 5.4 Body rules (POST and PUT)

The body is read with `apikit.Decode` into an object of raw values, then each key is judged by the registry:

| Case | Answer |
|---|---|
| Not JSON, not an object, over 1 MiB, wrong `Content-Type` | 400 `MALFORMED_REQUEST` |
| A key the collection's schema does not hold (`colour`) | 422 `UNKNOWN_FIELD` naming it (SC-29) — the merged §2.5 exception for record writes |
| `id`, `updated_at`, `_source`, and every field the schema marks `readonly` | **accepted and ignored**, so the form can send the whole record back (DATA-004 rule 3); never stored, never an error |
| A required field absent on `POST`, blank after trimming, or `null` | 422 `REQUIRED` naming it (SC-29) |
| Wrong JSON type (a number for a text, a float for an integer) | 422 `INVALID_TYPE` |
| Text longer than `Max` characters, counted in runes **after** trimming | 422 `TOO_LONG` (SC-28); exactly `Max` is accepted |
| Outside a number's range, a rating of 7 | 422 `OUT_OF_RANGE` |
| Not in a closed set (`status`, `minutes`, `kind`, a weekday) | 422 `NOT_ONE_OF` |
| A date that is not a real `YYYY-MM-DD`, a time that is not `HH:MM`, a picture address that is not empty, `/…`, `http://…` or `https://…` or is over 500 characters | 422 `INVALID_FORMAT` / `TOO_LONG` |
| A `ref:` field, or an entry of `therapists.categories`, naming no record | 422 `UNKNOWN_REFERENCE` naming the field (SC-30) |
| `reviews.date` blank or absent on `POST` | the spa's today from `bizclock` |

Strings are trimmed first; list entries are trimmed, **blank entries dropped**, at most 50 entries of at most 300 characters. A request that fails several rules reports **all** of them in `details`. Nothing is written when any fails; a database `CHECK` that still fires is the backstop (422 with no field).

**Per-collection rules** are the merged §3.5.5 table (names, maxima, closed sets, defaults) with these cross-field pairs: `treatments` — `minutes_long` is `0`, or `60`/`90` and greater than `minutes`, and `price_long` is `0` exactly when `minutes_long` is `0` (otherwise > 0); the error names `minutes_long` or `price_long`. `therapists` — `shift_end` after `shift_start`; `days` from `mon…sun`; every `days_off` entry a real date; `joined` 2000–2100 or null. `settings` — `close` after `open`; `slot_step` 5–240; `buffer_minutes` 0–240; `days_ahead` 1–365; `lead_minutes`, `cancel_hours` ≥ 0. `reviews` — `rating` 1–5. `plans` — `visits` ≥ 1, `minutes` 60/90, `price` ≥ 0, `valid_days` ≥ 0. `treatments` — `minutes` 60/90, `price` ≥ 0, `status` `draft`/`live` (default `draft`), `tint` 0–32767. Prices are integers up to 10¹² (`OUT_OF_RANGE` above).

**Errors**

| Code | HTTP | Trigger |
|---|---|---|
| `NOT_FOUND` | 404 | Collection not served (incl. `bookings`, S1); unknown id on `PUT`/`DELETE` |
| `UNAUTHENTICATED` | 401 | No session; nothing changes (SC-24) |
| `PERMISSION_DENIED` | 403 | A customer's session (SC-25) |
| `MALFORMED_REQUEST` | 400 | §5.4 first row; a body on `DELETE` |
| `VALIDATION_FAILED` | 422 | Any field rule above |
| `CONFLICT` | 409 | `IN_USE` (delete of a referenced record); `SINGLETON` (`POST`/`DELETE` of `settings`) |
| `INTERNAL`, `UNAVAILABLE` | 500, 503 | a failed query / a refused connection |

## 6. Pictures

### 6.1 `POST /v1/uploads`

`multipart/form-data`, one part `file`. Role `admin` (401 / 403 as §2, **before** the body is read). `upload.FromEnv().FromRequest(w, r, "file")` converts to WebP, resizes to 2000 px, writes under `UPLOAD_DIR` under a name made from the bytes, and the handler answers **`201`** `{"url": "<upload.Store.URL(name)>"}` (S4). The SRS says 200; any 2xx satisfies the front end and the merged §3.10 says 201, which is kept.

| Case | Answer |
|---|---|
| Not multipart, or no `file` part (`http.ErrNotMultipart`, `http.ErrMissingFile`) | 400 `MALFORMED_REQUEST` |
| `upload.ErrType` (a text file, or an image the decoder cannot read) | 422 `VALIDATION_FAILED`, detail `NOT_A_PICTURE`, field `file`; nothing stored |
| `upload.ErrTooLarge` (over 5 MiB, or over 40 MP) | 422, detail `FILE_TOO_LARGE`, field `file`; nothing stored |
| Any other error from the package (disk) | 500 `INTERNAL`; nothing saved |

The seeded `/images/…` paths stay as they are in `image` columns and are served by the front end (SC-36); the generic write accepts them (D7 allows a path starting with `/`).

### 6.2 `GET /v1/files/{name}`

`200` the WebP with `Cache-Control: public, max-age=31536000, immutable`; `404 NOT_FOUND` for a name that is not `^[0-9a-f]{32}\.webp$` or does not exist (the package) and for any path that climbs (`apikit.PathGuard`). Public.

## 7. Front end — `src/data/index.ts` (the only front-end file this story rewrites)

### 7.1 What is kept and what each returns

Every export stays, with the same type and meaning: `Source`, `Row`, `Field`, `Collection`, `schema`, `Filter`, `Query`, `useCollection`, `useRecord`, `saveRecord`, `deleteRecord`, `uploadPicture`, `newId`, `setCollection`, `collections`, `stretched`, `LONG_WORD`, `SLOW_DATA_MS`. `schema.json` stays beside it; the eight JSON files and the `import.meta.glob` that read them are deleted. Nothing else in `src/data/` remains (SC-40).

`useCollection(name, query)` returns `{ items, total, pages, page, hasMore, loading, error, loadMore }`; `useRecord(name, id)` returns `{ item, loading, error }`. Types and meanings are the old ones (`total` = every match, `pages` = how many pages of the effective page size, `page` = the page `items` holds).

### 7.2 Requests

- Base: `import.meta.env.VITE_API_URL ?? "/api"`, trailing slash trimmed, then `/v1/…` (SC-37: unset → `/api/v1/…`). `credentials: "include"` on every request.
- **One function sends every read** (`get(path, signal)`), and it wraps `fetch` in `track()` from `src/lib/first-data.ts`. Writes are not tracked.
- `Query` → parameters: `where` — a scalar `k=v`; an array `k=a&k=b`; `{from, to}` → `k_from`, `k_to`; empty (`""`, `[]`, a range with neither end, `undefined`) omitted · `q` · `search` joined by `,` · `sort` · `limit = min(pageSize ?? 12, 100)` · `page`.
- **Table mode** (`query.page` given): `items` is that page alone. **Catalogue mode** (no `page`): the first page on mount; `loadMore()` requests the next and **appends**; `hasMore = items.length < total`.
- A change of `name`, `where`, `q`, `search` or `sort` clears `items` and starts again at page 1 (never a filter run over rows already loaded: SC-37, SC-41). A page change in table mode keeps the previous page on screen until the new one arrives. Every request has an `AbortController`; an answer that is no longer the latest is dropped.
- `pages = max(1, ceil(total / answer.limit))`. A table-mode `page` past the end (the filter narrowed while on page 7) is re-requested **once** at the last page and reported as such.
- `loading` is true from the request's start to its end (including `loadMore` and refetch); `error` is an `Error` after a network failure or a non-2xx, `items` keep what they had, `loading` goes false. On an unreachable server the page draws as for no records and does not throw (SC-39).
- `useRecord`: `GET /v1/<name>/<id>` (id URL-encoded); `404` → `{ item: undefined, loading: false, error: null }` (a missing record is not a failure; the page shows its own not-found); another failure sets `error`.
- Walk modes kept: with `agentteam:slow-data` hooks answer "nothing, loading" for `SLOW_DATA_MS` before their first request is read, and with `agentteam:long-data` `stretched()` is applied to every page received.

### 7.3 Writes

| Function | Request | Returns |
|---|---|---|
| `saveRecord(name, row)` | `row.id` falsy → `POST /v1/<name>` with the row **without** `id`; otherwise `PUT /v1/<name>/<id>` with the whole row (read-only keys are ignored by the server) | the stored record as `Row` |
| `deleteRecord(name, id)` | `DELETE /v1/<name>/<id>` | `void` |
| `uploadPicture(file)` | `POST /v1/uploads`, `FormData` field `file` | the `url` string |

On any non-2xx they throw an `Error` whose `message` is the envelope's `details[].message` joined with a space when details exist, else `error.message` (so the form's notice reads "Name is longer than 60 characters.", SC-38, SC-43); the error also carries `status`, `code` and `details`. A network failure throws `Error("The server could not be reached. Check your connection and try again.")`. After a **successful** write every `useCollection` and `useRecord` reading that collection fetches again (table mode: its current page; catalogue mode: pages 1…n it holds, in parallel), and the cache of §7.4 is refreshed — a per-collection version number each hook subscribes to. A failed write changes nothing.

### 7.4 `collections()`, `setCollection()`, `newId()`

- `collections()` is a **read-through cache** by collection name, filled by every page any hook or the cache's own fetch receives (merged by id, replaced by a refetch, a deleted id removed). Reading a key of a collection that is in `schema.collections`, has nothing cached and has no request in flight starts **one** `GET /v1/<name>?limit=100` (tracked, ≤ 1 per collection per write-version, silent on failure — a failure is not retried until the next write); when it ends, subscribers re-render. A name not in the schema (a test's `"things"`) is never fetched. This is what lets `nameIn()` and `fieldsOf()` resolve a category's name without a component change (S9). Reading `collections().bookings` before story 5 therefore makes one request that answers 404, and nothing else.
- `setCollection(name, rows)` replaces the cache of `name` and notifies (the Studio canvas and the unit tests use it); hooks read the server, not the cache.
- `newId(collection)` is kept as a pure helper for a temporary key; `saveRecord` does not use it (the server makes ids).
- Tests that exercised the in-memory writes (`src/test/admin.test.ts`, `src/test/limits.test.tsx`) are updated to stub `fetch`; that is a test change, not a component change.

## 8. Test hooks the design requires

- Backend tests use `TEST_DATABASE_URL` (empty database), apply the migrations, and build `Handler` with a test `Authenticator` that reads a header (`X-Test-Role: admin|customer`) — **in a `_test.go` file only**.
- Fixtures for SC-10 / SC-37 insert two extra treatments (14 in all) and a 13th that only a search finds; SC-14 uses the seeded "Herbal Hair Wash Ritual" (its summary holds "Gội đầu dưỡng sinh"); SC-15 inserts a treatment whose description (not name) holds "lotus" and one whose name does.
- No test inserts into `bookings` and none reads a bookings example.

## 9. Traceability

| Requirement | Where |
|---|---|
| DATA-001 | ERD §3–§7; migrations 1–4 |
| DATA-002 | §4.1; SC-10 – SC-22 |
| DATA-003 | §4.2; SC-23 |
| DATA-004 | §5; SC-24 – SC-33 |
| DATA-005 | §6; SC-34 – SC-36 |
| DATA-008 | §7; SC-37 – SC-40 |
| DATA-009 | §5 and §7 (the management area calls only the three writes and the hooks); SC-41 – SC-43 |
| DATA-006, DATA-007 | not here: stories 5 and 6; `bookings` answers 404 (S1) |
