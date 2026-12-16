# Migrations

One pair per change: `YYYYMMDDHHMMSS_what.up.sql` and `YYYYMMDDHHMMSS_what.down.sql`.
Applied in filename order on every start and recorded in `schema_migrations`, so a
second start does nothing. A file that has run is never edited: write a new one.

- Each file runs in one transaction.
- A file containing `CREATE INDEX CONCURRENTLY` runs outside a transaction, one
  statement at a time (Postgres refuses it inside one). Keep such a file to plain
  statements ending in `;` — no function bodies, no `;` inside a string. Use it
  for any index added to a table that already holds rows.
- Seed data is a migration too, written to be safe to run once on an empty table.
