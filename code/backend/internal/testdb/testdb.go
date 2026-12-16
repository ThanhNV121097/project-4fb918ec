// Package testdb gives a test a Postgres schema of its own, with every
// migration applied, so packages that test at once never see each other's rows.
package testdb

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"io/fs"
	"os"
	"regexp"
	"testing"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/migrate"
	"github.com/ThanhNV121097/project-4fb918ec/backend/migrations"
	"github.com/jackc/pgx/v5/pgxpool"
)

var concurrently = regexp.MustCompile(`(?i)\bCONCURRENTLY\b`)

// extensionLock serialises the one statement below across the packages that
// test at once; it is held for that statement only.
const extensionLock int64 = 727274002

// Schema is a pool whose search_path is a fresh, empty schema. The test is
// skipped when TEST_DATABASE_URL is not set; the schema is dropped afterwards.
//
// An extension belongs to the whole database, not to a schema: left to the
// first migration, two packages create it at once (a duplicate key on
// pg_extension) and the first schema dropped takes it, and the operator
// classes of the bookings constraint, from under the others. So it is made
// once here, in the default schema, before any migration runs.
func Schema(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	ensureExtension(ctx, t, admin)
	var b [6]byte
	_, _ = rand.Read(b[:])
	schema := "t_" + hex.EncodeToString(b[:])
	if _, err := admin.Exec(ctx, `CREATE SCHEMA `+schema); err != nil {
		admin.Close()
		t.Fatal(err)
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		admin.Close()
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		admin.Close()
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		_, _ = admin.Exec(ctx, `DROP SCHEMA `+schema+` CASCADE`)
		admin.Close()
	})
	return pool
}

// ensureExtension tries btree_gist and tolerates a refusal: the migration that
// needs it treats a refusal as "no backstop", and so does the test.
func ensureExtension(ctx context.Context, t *testing.T, admin *pgxpool.Pool) {
	t.Helper()
	tx, err := admin.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, extensionLock); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `SAVEPOINT ext`); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `CREATE EXTENSION IF NOT EXISTS btree_gist`); err != nil {
		if _, err := tx.Exec(ctx, `ROLLBACK TO SAVEPOINT ext`); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
}

// Pool is a Schema with every migration applied.
//
// The files are applied here and not through migrate.Up so that a test of
// CREATE INDEX CONCURRENTLY elsewhere never waits on this session.
func Pool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	pool := Schema(t)
	ctx := context.Background()
	names, err := fs.Glob(migrations.FS, "*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range names {
		body, err := fs.ReadFile(migrations.FS, name)
		if err != nil {
			t.Fatal(err)
		}
		stmts := []string{string(body)}
		if concurrently.Match(body) {
			stmts = migrate.Statements(string(body))
		}
		for _, stmt := range stmts {
			if _, err := pool.Exec(ctx, stmt); err != nil {
				t.Fatalf("%s: %v", name, err)
			}
		}
	}
	return pool
}
