// Package auth is who is signed in: the users and sessions tables, the cookie
// that names a session, the middleware that resolves it on every request, the
// guards a handler calls first, and the owner's account made at start.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Roles. Only the server assigns one; no endpoint takes a role from a request.
const (
	RoleAdmin    = "admin"
	RoleCustomer = "customer"
)

// SessionDays is how long a session lives, fixed from sign-in.
const SessionDays = 14

// ErrNotFound is a lookup that matched no row.
var ErrNotFound = errors.New("auth: not found")

// ErrEmailTaken is a registration whose email already has an account.
var ErrEmailTaken = errors.New("auth: email taken")

// User is the signed-in caller. ID is the user's uuid as text, for SQL scoping
// on the server; it is never serialised.
type User struct {
	ID, Email, Name, Phone, Role string
}

// Account is a user with the hash their password is checked against. It only
// ever lives in the sign-in handler's local variable.
type Account struct {
	User
	PasswordHash string
}

// Store reads and writes users and sessions.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store over pool.
func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// UserByEmail finds an account by its lower-cased email.
func (s *Store) UserByEmail(ctx context.Context, email string) (Account, error) {
	var a Account
	err := s.pool.QueryRow(ctx,
		`SELECT id::text, email, name, phone, role, password_hash FROM users WHERE email = $1`, email,
	).Scan(&a.ID, &a.Email, &a.Name, &a.Phone, &a.Role, &a.PasswordHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Account{}, ErrNotFound
	}
	return a, err
}

// CreateSession starts a session for userID and returns the cookie's token.
// Only the token's SHA-256 is stored, so a leaked table signs nobody in.
func (s *Store) CreateSession(ctx context.Context, userID string) (string, error) {
	return insertSession(ctx, s.pool, userID)
}

// execer is what a pool and a transaction share.
type execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

func insertSession(ctx context.Context, db execer, userID string) (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	hash := sha256.Sum256(raw)
	_, err := db.Exec(ctx,
		`INSERT INTO sessions (user_id, token_hash, expires_at)
		 VALUES ($1::uuid, $2, now() + interval '14 days')`, userID, hash[:])
	if err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(raw), nil
}

// Registration is the values of a new customer account, already validated; the
// email is lower-cased and the hash is the project's password hash.
type Registration struct {
	Email, Name, Phone, PasswordHash string
}

// Register creates a customer and their first session in one transaction, so a
// failure leaves no account behind for a visitor told it failed. The role is
// fixed here: no caller can choose it. The unique email decides a race, and its
// loser gets ErrEmailTaken.
func (s *Store) Register(ctx context.Context, in Registration) (token string, err error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var id string
	err = tx.QueryRow(ctx,
		`INSERT INTO users (email, name, phone, role, password_hash)
		 VALUES ($1, $2, $3, 'customer', $4) RETURNING id::text`,
		in.Email, in.Name, in.Phone, in.PasswordHash).Scan(&id)
	if err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "uq_users_email" {
			return "", ErrEmailTaken
		}
		return "", err
	}
	token, err = insertSession(ctx, tx, id)
	if err != nil {
		return "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return token, nil
}

// tokenHash decodes a cookie value to the hash the table is keyed by. A value
// that is not exactly 32 bytes of base64url never reaches the database.
func tokenHash(token string) ([]byte, bool) {
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(raw) != 32 {
		return nil, false
	}
	hash := sha256.Sum256(raw)
	return hash[:], true
}

// Resolve is the user a live session belongs to. ok is false for a malformed,
// unknown or expired token; err is only an infrastructure failure.
func (s *Store) Resolve(ctx context.Context, token string) (u User, ok bool, err error) {
	hash, valid := tokenHash(token)
	if !valid {
		return User{}, false, nil
	}
	err = s.pool.QueryRow(ctx,
		`SELECT u.id::text, u.email, u.name, u.phone, u.role
		   FROM sessions s JOIN users u ON u.id = s.user_id
		  WHERE s.token_hash = $1 AND s.expires_at > now()`, hash,
	).Scan(&u.ID, &u.Email, &u.Name, &u.Phone, &u.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, false, nil
	}
	if err != nil {
		return User{}, false, err
	}
	return u, true, nil
}

// DeleteSession ends the session a token names. A token that names none is not
// an error.
func (s *Store) DeleteSession(ctx context.Context, token string) error {
	hash, valid := tokenHash(token)
	if !valid {
		return nil
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, hash)
	return err
}

// PurgeExpired removes sessions past their expiry.
func (s *Store) PurgeExpired(ctx context.Context) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE expires_at < now()`)
	return err
}

// adminExists reports whether any user holds the admin role.
func (s *Store) adminExists(ctx context.Context) (bool, error) {
	var exists bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE role = 'admin')`).Scan(&exists)
	return exists, err
}

// createAdminIfNone inserts the owner in one statement, so two servers starting
// together make one: the unique email decides. It reports whether a row was made.
func (s *Store) createAdminIfNone(ctx context.Context, email, name, hash string) (bool, error) {
	tag, err := s.pool.Exec(ctx,
		`INSERT INTO users (email, name, role, password_hash)
		 SELECT $1::text, $2::text, 'admin', $3::text
		  WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')
		 ON CONFLICT ON CONSTRAINT uq_users_email DO NOTHING`, email, name, hash)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

// emailTaken reports whether any user has this email.
func (s *Store) emailTaken(ctx context.Context, email string) (bool, error) {
	var taken bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE email = $1)`, email).Scan(&taken)
	return taken, err
}
