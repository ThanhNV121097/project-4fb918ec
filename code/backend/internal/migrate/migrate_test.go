package migrate

import (
	"context"
	"os"
	"reflect"
	"testing"
	"testing/fstest"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestStatementsDropCommentsAndSplit(t *testing.T) {
	got := Statements("-- an index\nCREATE INDEX CONCURRENTLY a ON t (x);\n\n  -- another\nCREATE INDEX CONCURRENTLY b ON t (y);\n")
	want := []string{"CREATE INDEX CONCURRENTLY a ON t (x)", "CREATE INDEX CONCURRENTLY b ON t (y)"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestUpAppliesOnceAndConcurrentlyFilesRunOutsideATransaction(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DROP TABLE IF EXISTS migrate_probe`)
		_, _ = pool.Exec(ctx, `DELETE FROM schema_migrations WHERE version LIKE '29990101%'`)
	})

	files := fstest.MapFS{
		"29990101000000_probe.up.sql":       {Data: []byte(`CREATE TABLE migrate_probe (id int PRIMARY KEY, name text); INSERT INTO migrate_probe VALUES (1, 'a');`)},
		"29990101000001_probe_index.up.sql": {Data: []byte("-- built without locking writes\nCREATE INDEX CONCURRENTLY migrate_probe_name ON migrate_probe (name);\n")},
	}
	for i := 0; i < 2; i++ {
		if err := Up(ctx, pool, files); err != nil {
			t.Fatalf("run %d: %v", i+1, err)
		}
	}
	var rows, applied int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM migrate_probe`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM schema_migrations WHERE version LIKE '29990101%'`).Scan(&applied); err != nil {
		t.Fatal(err)
	}
	if rows != 1 || applied != 2 {
		t.Fatalf("rows=%d applied=%d, want 1 and 2", rows, applied)
	}
}
