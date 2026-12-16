package auth_test

import (
	"bytes"
	"context"
	"log"
	"strings"
	"testing"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/config"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/password"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/testdb"
)

func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	orig := log.Writer()
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(orig) })
	return &buf
}

func TestBootstrapCreatesOneOwnerAndNeverOverwrites(t *testing.T) {
	pool := testdb.Pool(t)
	ctx := context.Background()
	cfg := config.Config{AdminEmail: "Owner@Example.com", AdminPassword: "first-password"}

	if err := auth.Bootstrap(ctx, pool, cfg); err != nil {
		t.Fatal(err)
	}
	var email, name, role, hash string
	if err := pool.QueryRow(ctx, `SELECT email, name, role, password_hash FROM users`).Scan(&email, &name, &role, &hash); err != nil {
		t.Fatal(err)
	}
	if email != "owner@example.com" || name != "owner" || role != "admin" {
		t.Fatalf("got %q %q %q", email, name, role)
	}
	if hash == "first-password" || !password.Check(hash, "first-password") {
		t.Fatal("the password is not stored as a hash of itself")
	}

	logs := captureLog(t)
	cfg.AdminPassword = "second-password"
	if err := auth.Bootstrap(ctx, pool, cfg); err != nil {
		t.Fatal(err)
	}
	var n int
	var after string
	if err := pool.QueryRow(ctx, `SELECT count(*), max(password_hash) FROM users`).Scan(&n, &after); err != nil {
		t.Fatal(err)
	}
	if n != 1 || after != hash {
		t.Fatalf("a second start changed the owner: %d users, hash changed %v", n, after != hash)
	}
	if !password.Check(after, "first-password") || password.Check(after, "second-password") {
		t.Fatal("the first password must still sign in and the new one must not")
	}
	if !strings.Contains(logs.String(), "already exists") {
		t.Fatalf("log: %q", logs.String())
	}
}

func TestBootstrapWithoutConfigurationStartsWithoutOwner(t *testing.T) {
	pool := testdb.Pool(t)
	logs := captureLog(t)
	if err := auth.Bootstrap(context.Background(), pool, config.Config{AdminEmail: "owner@example.com"}); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM users`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 || !strings.Contains(logs.String(), "no owner account") {
		t.Fatalf("users=%d log=%q", n, logs.String())
	}
}

func TestBootstrapRefusesWhatItCannotUse(t *testing.T) {
	for name, cfg := range map[string]config.Config{
		"short password": {AdminEmail: "owner@example.com", AdminPassword: "short"},
		"no at sign":     {AdminEmail: "owner", AdminPassword: "long-enough-password"},
	} {
		t.Run(name, func(t *testing.T) {
			pool := testdb.Pool(t)
			if err := auth.Bootstrap(context.Background(), pool, cfg); err != nil {
				t.Fatal(err)
			}
			var n int
			if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM users`).Scan(&n); err != nil {
				t.Fatal(err)
			}
			if n != 0 {
				t.Fatalf("%d users made", n)
			}
		})
	}
}

func TestBootstrapNeverPromotesACustomer(t *testing.T) {
	pool := testdb.Pool(t)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `INSERT INTO users (email, name, password_hash) VALUES ('owner@example.com', 'Linh', 'x')`); err != nil {
		t.Fatal(err)
	}
	cfg := config.Config{AdminEmail: "owner@example.com", AdminPassword: "long-enough-password"}
	if err := auth.Bootstrap(ctx, pool, cfg); err != nil {
		t.Fatal(err)
	}
	var role string
	if err := pool.QueryRow(ctx, `SELECT role FROM users`).Scan(&role); err != nil {
		t.Fatal(err)
	}
	if role != "customer" {
		t.Fatalf("role became %q", role)
	}
}
