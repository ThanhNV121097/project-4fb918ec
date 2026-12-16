// Package principal is who is asking. The story that owns sessions supplies an
// Authenticator; handlers only ever read the Identity it produced, never a role
// or an id the request carries.
package principal

import (
	"context"
	"net/http"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
)

// Roles an Identity can hold. A guest has none.
const (
	RoleCustomer = "customer"
	RoleAdmin    = "admin"
)

// Identity is the caller. The zero value is a guest.
type Identity struct {
	UserID string
	Role   string
}

// Authenticator resolves a request to an Identity. No session is a zero
// Identity and not an error: an error is a failure to find out (the database
// is down) and answers 500 or 503.
type Authenticator interface {
	Identify(r *http.Request) (Identity, error)
}

type anonymous struct{}

func (anonymous) Identify(*http.Request) (Identity, error) { return Identity{}, nil }

// Anonymous identifies nobody. It is the default until sessions exist, so every
// write is refused with 401 rather than let through.
var Anonymous Authenticator = anonymous{}

type ctxKey struct{}

// Middleware resolves the caller once per request and keeps it in the context.
func Middleware(a Authenticator) func(http.Handler) http.Handler {
	if a == nil {
		a = Anonymous
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id, err := a.Identify(r)
			if err != nil {
				apikit.Fail(w, r, err)
				return
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, id)))
		})
	}
}

// From is the caller of a request that went through Middleware.
func From(ctx context.Context) Identity {
	id, _ := ctx.Value(ctxKey{}).(Identity)
	return id
}

// RequireAdmin is nil for the owner or an admin, 401 for a guest and 403 for
// anyone else.
func RequireAdmin(id Identity) *apikit.Error {
	switch id.Role {
	case RoleAdmin:
		return nil
	case "":
		return apikit.Unauthenticated()
	default:
		return apikit.E(http.StatusForbidden, apikit.CodeDenied, "You are not allowed to do this.")
	}
}

// Label is the caller's role for a log line: guest, customer or admin.
func Label(id Identity) string {
	if id.Role == "" {
		return "guest"
	}
	return id.Role
}
