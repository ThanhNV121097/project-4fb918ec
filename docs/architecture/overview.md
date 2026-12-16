# Architecture — Sen Trắng Spa

Shape: **fullstack** — frontend + backend + database. A booking site for one spa in Đà Nẵng: public pages, customer accounts, an owner's management area, and bookings that cannot clash. Data model and API contracts are written per story by the technical-design step (`erd.md`, `services.md`); this document fixes the foundation they extend.

## 1. Stack

| Part | Choice | Notes |
|---|---|---|
| Frontend | Vite 6 + React 19 + TypeScript + Tailwind 4, react-router-dom 6 | The approved design in `code/frontend/`. Served by nginx on :3000. Never replaced; stories mount screens into it. |
| Backend | Go (module `github.com/ThanhNV121097/project-4fb918ec/backend`), `net/http` `ServeMux`, pgx v5 | One `main` package: `cmd/api`. Image builds `./cmd/api`. |
| Database | PostgreSQL 16 | Own `postgres` service in compose (`local` profile); a shared instance in a deployment, reached only through `DATABASE_URL`. |
| Container + CI | `docker-compose.yml`, `deploy.yml`, `.github/workflows/*` | Committed with the repository; never edited by a story. |

## 2. Layout

```
code/backend/
  cmd/api/main.go            read config → connect → migrate → listen (in that order)
  internal/config/           every env key, read once
  internal/migrate/          applies migrations/*.up.sql once each (schema_migrations, advisory lock)
  internal/server/           Handler(pool): routes; one file per story adds its routes here
  internal/apikit/           scaffold: error envelope, request id, path guard, health, Decode
  internal/upload/ password/ ratelimit/ bizclock/   scaffold, see §4
  migrations/                YYYYMMDDHHMMSS_name.{up,down}.sql, embedded (migrations/embed.go)
code/frontend/               the design; src/pages, src/components, src/data (records), src/lib, content.json, theme.css
docs/{auth,booking,data,site}/   SRS, stories, test cases per module
docs/architecture/           this file; erd.md and services.md grow story by story
```

A story adds `internal/server/<story>.go` (routes), `internal/<story>/` (store and logic) and a migration. It never edits another story's files; the one shared line is its call in `server.routes`.

## 3. Run, build, check

| Task | Command |
|---|---|
| Everything | `docker compose --profile local up --build` (postgres, backend :8080, frontend :3000) |
| Backend alone | `cd code/backend && DATABASE_URL=… go run ./cmd/api` |
| Backend checks | `go build ./... && go vet ./... && golangci-lint run --config=.golangci.yml ./... && go test -race ./...` |
| Frontend checks | `cd code/frontend && npm ci && npm run lint && npm run build && npm test` |

Backend tests that need Postgres read `TEST_DATABASE_URL`, apply the migrations to that empty database themselves, and skip when it is unset. CI provides one.

## 4. Environment

| Key | Read by | Meaning |
|---|---|---|
| `DATABASE_URL` | backend | Whole DSN; the runtime injects it. Required. |
| `PORT` / `APP_PORT` | backend | Listen port: `PORT`, else `APP_PORT`, else 8080. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | backend | The owner's account, created at start when no admin exists (AUTH-001). Supplied by the owner in Agent Team; names fixed here. Name is optional. |
| `CUSTOMER_EMAIL`, `CUSTOMER_PASSWORD`, `CUSTOMER_NAME` | backend | A starting customer account, created at start when no user has that email (see `services.md` §2.2). Either of the first two empty: none. Name is optional. |
| `UPLOAD_DIR`, `STORAGE_URL` | backend (`internal/upload`) | Where pictures are written; the host that serves them (empty: the backend serves `/api/v1/files/`). |
| `BUSINESS_TIMEZONE`, `APP_ENV`, `BUSINESS_NOW` | backend (`internal/bizclock`) | Zone (default `Asia/Ho_Chi_Minh`); `production` disables the test-only clock `BUSINESS_NOW`. |
| `POSTGRES_USER/PASSWORD/DB`, `BACKEND_PORT`, `FRONTEND_PORT` | compose | Local stack only. |
| `VITE_API_URL` | frontend (build time) | API base; unset means `/api`. |

Each service has a tracked `.env.example`: root, `code/backend/`, `code/frontend/`. No secrets are committed.

## 5. Decisions

| Decision | Rejected alternative and why |
|---|---|
| Backend self-migrates on boot from SQL files embedded in the binary; `/healthz` is green only after that and a database ping. | A separate migrate job — the runtime starts an empty database and nothing else would run it. An ORM's auto-migrate — hides the schema in code. |
| Plain SQL migrations through `internal/migrate`, one transaction per file; a `CONCURRENTLY` file runs statement by statement outside one. | golang-migrate / goose — a dependency for 120 lines that we need to bend anyway for `CONCURRENTLY`. |
| pgx v5 with `pgxpool`, hand-written SQL, parameters only. | `database/sql` + lib/pq (driver in maintenance); sqlc/GORM (a generator or reflection layer for ~10 tables). |
| Routes are `/v1/...` with **no `/api` prefix**; the deployment proxy strips it. Frontend base is `VITE_API_URL` or `/api`. | Serving `/api/v1` in Go — the contract would differ between local and deployed. |
| Sessions: a random token in an HttpOnly, SameSite=Lax, 14-day cookie (`Secure` when the request came over HTTPS); only a **hash** of the token is stored in a `sessions` table; sign-out deletes the row. Nothing in browser storage. | JWT — cannot be revoked at sign-out (AUTH-004 AC-4). Token in localStorage — readable by scripts. |
| Roles are `customer` and `admin` on the user row. One sign-in endpoint serves both doors and the same rate limiter (20/hour/address, AUTH-009); the owner's door refuses customers after checking the password. Registration never sets a role. | A separate admin user table — two stores for one concept. |
| A booking's no-clash rule is enforced in the database transaction that inserts it: lock the therapist (`pg_advisory_xact_lock` on a key of the therapist) → re-check every rule of BOOK-001 against live bookings → insert; the loser gets 409. The free-times read and the insert share one Go function so a shown time is always bookable. | Check-then-insert without a lock (race, BOOK-001 AC-9). An exclusion constraint alone — cannot express lead time, shifts, days off or the gap. |
| Moments are `timestamptz`, sent with the spa's offset; "today", opening and lead time come from `bizclock`, never `time.Now()` or `current_date`. Booking day and start also stored as the spa-local `date` and `time` the contract uses. | Storing local strings only — loses ordering across a clock change; trusting the server's UTC clock — wrong from midnight to 7. |
| Record collections (treatments, categories, therapists, plans, reviews, gallery, faqs, settings, bookings) are one table each, served by one generic, schema-driven list/get/write layer; `bookings` has its own add and cancel routes. | A hand-written handler per collection — nine copies of paging, search and the 401/403 rules. |
| The contact form is sent by the frontend to Agent Team; **no backend route and no table** for messages (SITE-011). | A `messages` table and inbox — the owner chose Agent Team; it would be unread data. |
| Online payment, confirmation email, third-party sign-in are drawn inside `<AfterLaunch>` and not built. Guests pay at the spa. | Building them now — each needs the owner's keys or accounts. |

## 6. Conventions

- Go: packages lower-case, one concern each; errors wrapped with `%w`; every handler answers failures through `apikit.Fail`, every body is read with `apikit.Decode`, JSON field names `snake_case`; ids are text keys (slugs) for records, uuid for users and sessions.
- Public writes without a session (a message, a sign-up) wrap their route in `ratelimit.New(n, window)` — sign-ups and sign-ins 10–20 an hour per address, any other public write 20; a route behind a session is limited per user only where the SRS says so (bookings: 20/hour per customer). Check order on a write: session 401 → role 403 → rate 429 → fields 422 → rules 409.
- Passwords: `password.Hash` / `password.Check` only; never logged or returned. Pictures: `upload.FromEnv().FromRequest`; the files route is `upload.FromEnv().Files()` at `/v1/files/`.
- SQL: `$n` parameters; names `snake_case`, plural tables; every migration has a `.down.sql`; an index on a table with rows uses `CREATE INDEX CONCURRENTLY`.
- Frontend: one file and one route per page in `src/pages/`; a story edits only its own page, components, `src/lib/<story>.ts` and one additive line in `src/App.tsx`. Every colour, size and radius is a token from `theme.css` by its Tailwind name; every word is `<T k=…/>` from `content.json`; eslint limits (300 lines per file, complexity 20) are errors.
- Branches `feature/<story-slug>`; commits imperative, English.

## 7. Stories and what each lays down

| # | Story | Backend / database | Frontend |
|---|---|---|---|
| 1 | The site as designed | none — done, on mock records | the design |
| 2 | Site data from the database | One table per collection from `src/data/schema.json` (`max` → `CHECK (char_length(…) <= n)`, `ref:` → foreign key, `position`, `updated_at`, `source`); seed of every collection except `bookings` as plain `INSERT INTO t (cols) VALUES (…)` literals (the sitemap build reads treatment ids from them); paged, searched `GET /v1/<collection>`; `GET /v1/<collection>/{id}`; `POST /v1/uploads`; `/v1/files/`. Writes need an admin (wired when story 3 lands). | `src/data/index.ts` calls the API; the JSON files are deleted. |
| 3 | Owner sign-in | `users`, `sessions`; owner bootstrap from `ADMIN_*`; `POST /v1/auth/sign-in`, `POST /v1/auth/sign-out`, `GET /v1/auth/me`; admin guard used by every write. | `src/lib/session.ts` keeps `useSession`, `signIn`, `signOut`, `useRole`, `allowed`, now backed by `/v1/auth/me`; no storage. |
| 4 | Customer accounts | `POST /v1/auth/register`; shared sign-in limiter. | Register and sign-in pages call it; `?next=` kept to same-site paths, never `/admin`. |
| 5 | Make a booking | `bookings` with a `ST-` reference sequence from 1001; `GET /v1/availability`; `POST /v1/bookings` (customer only); rules of BOOK-001 in one shared function. | Book page reads availability, never the bookings list. |
| 6 | Your account | `GET /v1/bookings` and `/{id}` scoped to the session's account (another's id is 404); cancel action `POST /v1/bookings/{id}/cancel` before the cancel cut-off. | Account and confirmation pages. |
| 7 | This week | Reads the availability endpoint; no new table. | Schedule page. |

Order is the plan's: 2 → 3 → 4 → 5 → 6 → 7. Story 2's writes are guarded properly once 3 exists; until then they refuse everything, which is safe.

## 8. Risks and notes

- **Local stack and `/api`.** The committed `nginx.conf` serves the site only; it does not proxy `/api`, and `docker-compose.yml` still names `NEXT_PUBLIC_API_URL` (a name this Vite app does not read). Under `docker compose up` the pages render but the API is at `http://localhost:8080` and the bundle calls `/api`. A running project (`run_project`) and a deployment both put `/api` in front of the backend and strip it, which is the supported way to exercise the whole stack. These files are committed scaffold; not changed here.
- **Same-origin only.** The backend sets no CORS headers: `/api` and the site share one origin. Cross-origin local development is not supported.
- **Rate limiter is in memory** (`internal/ratelimit`): one backend replica per deployment, counters reset on restart.
- **Free times must equal bookable times.** One function decides both (BOOK-003 rule 3); never copy its rules into a handler.
- **Tokens.** Every token the design system names exists in `src/theme.css`; nothing was added. Known contrast deviations are listed in `design/design-system.md` §4 and are the owner's approved design.
- **Frontend mock session** `src/lib/session.ts` and `src/lib/demo.ts` are deleted or rewritten by the story that replaces them, never earlier.
- **Go version.** `go.mod` carries the toolchain version written by `go mod tidy`; the backend Dockerfile pins a builder at least as new. Bump both together.
