package auth

import (
	"context"
	"fmt"
	"log"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/config"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/password"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxEmail = 254
	maxName  = 100
)

// Bootstrap makes the owner's account from the environment when no admin
// exists. A configuration problem is a log line and a normal start; only a
// database failure is an error. An existing admin is never touched, and an
// address that already belongs to a customer is never promoted.
func Bootstrap(ctx context.Context, pool *pgxpool.Pool, cfg config.Config) error {
	s := NewStore(pool)
	email := strings.ToLower(strings.TrimSpace(cfg.AdminEmail))
	if email == "" || cfg.AdminPassword == "" {
		log.Print("no owner account: ADMIN_EMAIL and ADMIN_PASSWORD are not both set")
		return nil
	}
	exists, err := s.adminExists(ctx)
	if err != nil {
		return fmt.Errorf("auth: bootstrap: %w", err)
	}
	if exists {
		log.Print("owner account already exists; configuration ignored")
		return nil
	}
	if !validEmail(email) {
		log.Print("no owner account: ADMIN_EMAIL is not a valid address")
		return nil
	}
	hash, err := password.Hash(cfg.AdminPassword)
	if err != nil {
		log.Print("no owner account: ADMIN_PASSWORD does not meet the password rules")
		return nil
	}
	taken, err := s.emailTaken(ctx, email)
	if err != nil {
		return fmt.Errorf("auth: bootstrap: %w", err)
	}
	if taken {
		log.Print("no owner account: ADMIN_EMAIL is already a customer's address")
		return nil
	}
	created, err := s.createAdminIfNone(ctx, email, ownerName(cfg.AdminName, email), hash)
	if err != nil {
		return fmt.Errorf("auth: bootstrap: %w", err)
	}
	if created {
		log.Print("owner account created")
	} else {
		log.Print("owner account already exists; configuration ignored")
	}
	return nil
}

func validEmail(email string) bool {
	at := strings.Index(email, "@")
	return at > 0 && at < len(email)-1 && utf8.RuneCountInString(email) <= maxEmail
}

// ownerName is the configured name, else the email's first part, cut to the
// column's 100 characters.
func ownerName(configured, email string) string {
	name := strings.TrimSpace(configured)
	if name == "" {
		name = email[:strings.Index(email, "@")]
	}
	if utf8.RuneCountInString(name) > maxName {
		name = string([]rune(name)[:maxName])
	}
	return name
}

// PurgeExpiredEvery removes expired sessions once now and then every interval
// until ctx ends. A failure is logged and tried again next time.
func PurgeExpiredEvery(ctx context.Context, pool *pgxpool.Pool, interval time.Duration) {
	s := NewStore(pool)
	purge := func() {
		if err := s.PurgeExpired(ctx); err != nil && ctx.Err() == nil {
			log.Printf("purging expired sessions: %v", err)
		}
	}
	purge()
	go func() {
		t := time.NewTicker(interval)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				purge()
			}
		}
	}()
}
