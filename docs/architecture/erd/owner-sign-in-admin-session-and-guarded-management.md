# ERD extension — Owner sign-in: admin session and guarded management area

Story: `docs/auth/stories/owner-sign-in-admin-session-and-guarded-management-area.md` · Requirements: AUTH-001, AUTH-002, AUTH-003, AUTH-004 (AUTH-009 as it applies to the shared sign-in endpoint).

## 1. What this story adds to the schema

The project ERD already defines every column, constraint and index this story needs: `users` (§3.1) and `sessions` (§3.2), plus `bookings.user_id` and `idx_bookings_user_id_starts_at` (§3, "Added by story 3"). **This story creates them; it does not change them.** They are not restated here. No table, column, index, constraint or enum value is added, changed or dropped relative to the project ERD, so the contract the other stories were built against stands.

What this story *does* decide, because the project ERD left it to the implementer:

| Point | Decision | Why |
|---|---|---|
| Constraint and index names | Exactly those in the project ERD (`uq_users_email`, `ck_users_email_lower`, `ck_users_name_length`, `ck_users_phone_length`, `ck_users_role`, `uq_sessions_token_hash`, `ck_sessions_token_hash_length`, `ck_sessions_expiry`, `idx_sessions_user_id`, `idx_sessions_expires_at`, `fk_sessions_user_id`, `fk_bookings_user_id`, `idx_bookings_user_id_starts_at`) | The store maps a unique violation to a conflict **by constraint name** (`uq_users_email` → `EMAIL_TAKEN` in the customer story); a renamed constraint would silently turn it into `INTERNAL`. |
| `users.updated_at` | Default `now()` at insert; the application sets it on any later `UPDATE`. **No trigger.** | No endpoint in the product updates a user (no profile, no password change), so there is nothing to keep in step today; a trigger would be machinery for zero writers. |
| `users.password_hash` | `internal/password.Hash` output (bcrypt, cost 12, `$2a$…`, 60 characters), stored as `text` | The package is the scaffold's; no column-length cap is needed. |
| `sessions.token_hash` | SHA-256 of the **32 raw bytes** of the token (not of the base64 text). The cookie carries the token as unpadded base64url (43 characters). A cookie that does not decode to exactly 32 bytes is a guest without a query. | A malformed cookie never reaches the database; the hash input has one canonical form. |
| `sessions.expires_at` | Written by the application as `now() + interval '14 days'` **in the same INSERT** (database clock), and read with `expires_at > now()`. | One clock for write and read; the CHECK `expires_at > created_at` then holds by construction. |
| Roles at bootstrap | The owner's row is the only one the server creates from configuration, with the literal role `'admin'`. There is no `UPDATE users SET role` anywhere in the code. | AUTH-001 data rule: "a customer cannot become an admin through any endpoint". |
| Email collision at bootstrap | If `ADMIN_EMAIL` is already the email of a **customer**, no admin is created and the start logs that (never promotes). | Promotion by configuration would turn a public sign-up into an owner by a typo in an environment value. The owner picks a different address. |

## 2. Queries this story runs (all parameterised, hand-written pgx)

| # | Statement | When | Index used |
|---|---|---|---|
| 1 | `INSERT INTO users (email, name, role, password_hash) SELECT $1, $2, 'admin', $3 WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin') ON CONFLICT ON CONSTRAINT uq_users_email DO NOTHING` — one statement, one row affected or zero | Owner bootstrap at every start (AUTH-001) | `uq_users_email`; the `NOT EXISTS` reads a table of a few hundred rows (no index, project ERD §3.1). The single statement is the guard against two replicas starting together: the unique index decides. |
| 2 | `SELECT id, email, name, phone, role, password_hash FROM users WHERE email = $1` ($1 trimmed, lower-cased) | Every sign-in | `uq_users_email` |
| 3 | `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '14 days')` | Successful sign-in | `uq_sessions_token_hash` |
| 4 | `SELECT u.id, u.email, u.name, u.phone, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()` | Every request that carries a cookie (the auth middleware) | `uq_sessions_token_hash` |
| 5 | `DELETE FROM sessions WHERE token_hash = $1` | Sign-out | `uq_sessions_token_hash` |
| 6 | `DELETE FROM sessions WHERE expires_at < now()` | At start (after bootstrap) and every hour while the process runs | `idx_sessions_expires_at` |

The password hash is selected only by query 2 and only into the sign-in handler's local variable; queries 4 and the `/me` body never carry it.

## 3. Privacy and retention

Unchanged from the project ERD §7. This story stores one admin row with a name and an email. Nothing is logged except the request id and the outcome code; the start-up lines name only the **reason** the owner was or was not created (never the email's password, never the hash).

## 4. Migration plan

Files are `code/backend/migrations/<timestamp>_<name>.{up,down}.sql`; the timestamps are fixed by the data story's design so they sort after the catalog files. Both files run in one transaction each (`internal/migrate`); neither uses `CONCURRENTLY` because every table is created together with its indexes, empty.

| # | File | Forward | Backward | Safe on a populated table? |
|---|---|---|---|---|
| 1 | `20261216091000_accounts` | `CREATE TABLE users`, `CREATE TABLE sessions`, with every constraint and index of project ERD §3.1/§3.2. `gen_random_uuid()` is built in (PG 13+; the project runs PG 16), so no extension. | `DROP TABLE sessions; DROP TABLE users;` (reverse dependency order). Must run **after** file 2's down, because `bookings.user_id` references `users`. | Forward: new tables, safe. Backward: **destroys every account and session**, including the owner's. It is a rollback of the whole auth story, not a routine step; the owner's row is recreated from `ADMIN_*` at the next start, customers' accounts are lost. Take a dump first if customers exist. |
| 2 | `20261216091100_bookings_user` | Begins with `DO $$ BEGIN IF to_regclass('public.bookings') IS NULL THEN RAISE EXCEPTION 'bookings table is missing: the data story migrations must be applied first'; END IF; IF EXISTS (SELECT 1 FROM bookings) THEN RAISE EXCEPTION 'bookings is not empty'; END IF; END $$;` then `ALTER TABLE bookings ADD COLUMN user_id uuid NOT NULL, ADD CONSTRAINT fk_bookings_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;` then `CREATE INDEX idx_bookings_user_id_starts_at ON bookings (user_id, starts_at DESC);` | `DROP INDEX idx_bookings_user_id_starts_at; ALTER TABLE bookings DROP CONSTRAINT fk_bookings_user_id, DROP COLUMN user_id;` | Forward: safe **only while `bookings` is empty**, which is guaranteed until the booking story ships (nothing can insert a booking: the owner cannot add one, customers have no endpoint). The guard turns a populated table into a loud failure instead of a half-applied `NOT NULL`. Backward: drops the link between every booking and its customer; refuse with rows is **not** added (the column is dropped losslessly for the bookings themselves, but their owner is lost — take a dump first). |

**Ordering dependency.** File 2 needs `bookings`, created by the data story's `20261216090200_booking_table`. Both stories are on one plan and the data story is ahead (plan order 2 → 3), but if the backend PR for this story is started before that migration is on `main`, the Dev rebases on `main` first; the guard in file 2 fails with a readable message rather than a SQL error if they did not. The two tables of file 1 do not depend on the data story and may be tested alone.

**Rollback order for this story**: 2 → 1. The project-wide order is the reverse of the file order.

## 5. Open points (none blocking)

| Point | Owner |
|---|---|
| A `CUSTOMER_*` starting account (services §2.2) is **not** built by this story (its story file excludes it). The `users` insert is the same shape as query 1 with role `'customer'`; the booking story's backend adds it where its first test needs a customer. | TL, none |
| No "end every session of a user" call is built; `idx_sessions_user_id` exists for the FK cascade and for it when a password change is ever built. | none |
