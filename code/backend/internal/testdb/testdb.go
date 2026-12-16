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

// Pool is a pool whose search_path is a fresh schema, migrated. The test is
// skipped when TEST_DATABASE_URL is not set; the schema is dropped afterwards.
//
// The files are applied here and not through migrate.Up: Up holds a database-wide
// advisory lock, and a package that tests CREATE INDEX CONCURRENTLY under it
// waits on every session queued for that lock, which deadlocks.
func Pool(t *testing.T) *pgxpool.Pool {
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
