// Package migrate applies the *.up.sql files of a directory, in filename
// order, once each, and records them in schema_migrations. Running it again is
// a no-op. A process-wide advisory lock makes two servers starting together
// apply each file once.
package migrate

import (
	"context"
	"fmt"
	"io/fs"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// lockID is an arbitrary number every instance of this backend agrees on.
const lockID int64 = 727274001

// Postgres refuses CREATE INDEX CONCURRENTLY (and the like) inside a
// transaction, so a file that uses it is run statement by statement outside one.
var concurrently = regexp.MustCompile(`(?i)\bCONCURRENTLY\b`)

// Up applies every pending migration found in files.
func Up(ctx context.Context, pool *pgxpool.Pool, files fs.FS) error {
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return fmt.Errorf("migrate: connect: %w", err)
	}
	defer conn.Release()

	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1)`, lockID); err != nil {
		return fmt.Errorf("migrate: lock: %w", err)
	}
	defer func() { _, _ = conn.Exec(context.Background(), `SELECT pg_advisory_unlock($1)`, lockID) }()

	if _, err := conn.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (
		version text PRIMARY KEY,
		applied_at timestamptz NOT NULL DEFAULT now())`); err != nil {
		return fmt.Errorf("migrate: schema_migrations: %w", err)
	}

	done, err := applied(ctx, conn)
	if err != nil {
		return err
	}
	names, err := fs.Glob(files, "*.up.sql")
	if err != nil {
		return fmt.Errorf("migrate: list: %w", err)
	}
	for _, name := range names { // Glob returns them sorted
		version := strings.TrimSuffix(name, ".up.sql")
		if done[version] {
			continue
		}
		body, err := fs.ReadFile(files, name)
		if err != nil {
			return fmt.Errorf("migrate: read %s: %w", name, err)
		}
		if err := apply(ctx, conn, version, string(body)); err != nil {
			return fmt.Errorf("migrate: %s: %w", name, err)
		}
	}
	return nil
}

func applied(ctx context.Context, conn *pgxpool.Conn) (map[string]bool, error) {
	rows, err := conn.Query(ctx, `SELECT version FROM schema_migrations`)
	if err != nil {
		return nil, fmt.Errorf("migrate: read applied: %w", err)
	}
	defer rows.Close()
	done := map[string]bool{}
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, fmt.Errorf("migrate: read applied: %w", err)
		}
		done[v] = true
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("migrate: read applied: %w", err)
	}
	return done, nil
}

func apply(ctx context.Context, conn *pgxpool.Conn, version, body string) error {
	const record = `INSERT INTO schema_migrations (version) VALUES ($1)`
	if concurrently.MatchString(body) {
		for _, stmt := range Statements(body) {
			if _, err := conn.Exec(ctx, stmt); err != nil {
				return err
			}
		}
		_, err := conn.Exec(ctx, record, version)
		return err
	}
	tx, err := conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, body); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, record, version); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Statements splits a file of plain statements on ";" after dropping whole-line
// "--" comments. It does not understand quoting or function bodies, which is
// why only a CONCURRENTLY file goes through it.
func Statements(body string) []string {
	var kept []string
	for _, line := range strings.Split(body, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "--") {
			continue
		}
		kept = append(kept, line)
	}
	var out []string
	for _, s := range strings.Split(strings.Join(kept, "\n"), ";") {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return out
}
