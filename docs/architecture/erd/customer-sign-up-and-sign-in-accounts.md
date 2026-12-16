# ERD extension — Customer sign-up and sign-in: accounts

Story: `docs/auth/stories/customer-sign-up-and-sign-in-accounts.md` · Requirements: AUTH-005, AUTH-006, AUTH-007, AUTH-008, AUTH-009.

## 1. What this story adds to the schema

**Nothing.** Every column the story reads or writes already exists in the project ERD, in the tables the owner sign-in story creates (`users`, `sessions`, §3.1 and §3.2 of the project ERD, migration 5 "accounts"). This story is an **application** story on top of them: one new insert path (`INSERT INTO users … role = 'customer'`) and the existing session insert. No table, column, index, constraint or enum value is added, changed or dropped.

That was checked against the story's data, field by field:

| Registration field | Column | Where it is enforced | Note |
|---|---|---|---|
| `name` (1–100 characters, trimmed) | `users.name` | handler (422) and `ck_users_name_length` (backstop) | stored trimmed |
| `email` (3–254, trimmed, lower-cased) | `users.email` | handler (422) and `ck_users_email_lower` (backstop) | the unique index makes AUTH-005 AC-4 true under a race |
| `phone` (optional, ≤ 30) | `users.phone` `NOT NULL DEFAULT ''` | handler (422) and `ck_users_phone_length` | absent and `""` both store `''` (SC-7): "not given" has one representation, so no nullable column and no `IS NULL` check in any reader |
| `password` | `users.password_hash` | `internal/password.Hash` | the plain value is never stored or logged (SC-11) |
| `role` sent by the browser | — | discarded | the insert names `'customer'` as a literal, never a request field (SC-8) |
| session | `sessions` row (`token_hash`, `expires_at = now() + 14 days`) | created in the **same transaction** as the user | see §2 |

No `ON DELETE` decisions are added: no new foreign key. The existing `sessions.user_id → users(id) ON DELETE CASCADE` is the only one touched.

## 2. Write path (how the existing tables are used)

| # | Statement | When | Index used |
|---|---|---|---|
| 1 | `INSERT INTO users (email, name, phone, role, password_hash) VALUES ($1,$2,$3,'customer',$4) RETURNING id, created_at` | registration, after the handler validated every field | `uq_users_email` decides a duplicate: SQLSTATE `23505` on that constraint → `409 EMAIL_TAKEN` |
| 2 | `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '14 days')` | the same transaction as #1 | `uq_sessions_token_hash` |
| 3 | `SELECT id, email, name, phone, role, password_hash FROM users WHERE email = $1` | customer sign-in (shared endpoint, owner story) | `uq_users_email` |

Decisions:

- **No "select then insert" duplicate check.** The unique index is the only authority; a pre-check would still need the index for the race and adds a round trip. The store maps `23505` on `uq_users_email` to `EMAIL_TAKEN` and any other `23505` to `INTERNAL`.
- **User and session are written in one transaction.** A registration that created an account but failed to create its session would leave the visitor with an account they believe was not made, and a second try would answer `EMAIL_TAKEN`. Rolling both back keeps "nothing is created" true for every failure.
- **The password is hashed before the transaction opens**, so the hash's cost does not hold a connection or a lock.
- **Email is lower-cased by the application** (`strings.ToLower` after trimming) before every comparison and insert; the database check only guards it. Sign-in lower-cases the same way, so `LINH@Example.com` finds `linh@example.com` (SC-21).
- **No second normalisation of the password** (no Unicode NFC, no trimming). A Vietnamese password typed with a composed vs decomposed accent would hash differently across devices; browsers deliver composed text, so this is accepted rather than adding a dependency. Recorded in the services file as a known edge.

## 3. Privacy and retention

Unchanged from the project ERD §7: name, email, phone and the hash are stored per account; nothing is deleted by any screen. Nothing new is logged: registration logs the request id and the outcome code, never the email, name, phone or password.

## 4. Migration plan

| Step | Forward | Backward | Safe on a populated table? |
|---|---|---|---|
| — | **No migration file in this story.** `users`, `sessions` and their constraints and indexes come from the owner sign-in story's `…_accounts.up.sql` (project migration 5). | Nothing to undo here. Rolling this story back is a code revert; accounts it created stay valid rows of an existing table. | Yes — no DDL runs. |

If the backend step discovers a missing constraint that registration needs, it must not edit migration 5 once merged: it adds a new numbered migration and tells TL. None is expected.
