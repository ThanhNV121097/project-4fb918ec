// Package config reads the process environment once, at start. Every key the
// backend reads is named here and in code/backend/.env.example, nowhere else.
package config

import (
	"errors"
	"os"
	"strings"
)

// Config is what the server needs to start.
type Config struct {
	// Port is $PORT, else $APP_PORT, else 8080.
	Port string
	// DatabaseURL is the whole DSN; the runtime injects it.
	DatabaseURL string
	// AdminEmail and AdminPassword create the owner's account when no admin
	// exists (AUTH-001). Both empty means no owner is created.
	AdminEmail    string
	AdminPassword string
	// AdminName is optional; the owner's name defaults to the email's first part.
	AdminName string
	// CustomerEmail and CustomerPassword create a starting customer account
	// when no user has that email, so the owner can try the booking flow as a
	// customer. Either empty means none is created. CustomerName is optional.
	CustomerEmail    string
	CustomerPassword string
	CustomerName     string
}

// Load reads the environment. DATABASE_URL is the only key without a default.
func Load() (Config, error) {
	c := Config{
		Port:          first(os.Getenv("PORT"), os.Getenv("APP_PORT"), "8080"),
		DatabaseURL:   strings.TrimSpace(os.Getenv("DATABASE_URL")),
		AdminEmail:    strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_EMAIL"))),
		AdminPassword: os.Getenv("ADMIN_PASSWORD"),
		AdminName:     strings.TrimSpace(os.Getenv("ADMIN_NAME")),

		CustomerEmail:    strings.ToLower(strings.TrimSpace(os.Getenv("CUSTOMER_EMAIL"))),
		CustomerPassword: os.Getenv("CUSTOMER_PASSWORD"),
		CustomerName:     strings.TrimSpace(os.Getenv("CUSTOMER_NAME")),
	}
	if c.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is not set")
	}
	return c, nil
}

func first(values ...string) string {
	for _, v := range values {
		if v = strings.TrimSpace(v); v != "" {
			return v
		}
	}
	return ""
}
