// Package testdb gives a test a Postgres schema of its own, with every
// migration applied, so packages that test at once never see each other's rows.
package testdb

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"os"
	"testing"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/migrate"
	"github.com/ThanhNV121097/project-4fb918ec/backend/migrations"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Pool is a pool whose search_path is a fresh schema, migrated. The test is
// skipped when TEST_DATABASE_URL is not set; the schema is dropped afterwards.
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
	//nolint:gosec // schema is "t_" plus hex from crypto/rand, never input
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
		//nolint:gosec // the same generated name
		_, _ = admin.Exec(ctx, `DROP SCHEMA `+schema+` CASCADE`)
		admin.Close()
	})
	if err := migrate.Up(ctx, pool, migrations.FS); err != nil {
		t.Fatal(err)
	}
	return pool
}
