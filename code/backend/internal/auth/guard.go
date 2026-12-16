package auth

import (
	"context"
	"net/http"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
)

// CookieName is the session cookie.
const CookieName = "st_session"

type ctxKey struct{}

// resolved is what the middleware learned about the caller.
type resolved struct {
	user User
	ok   bool
	err  error
}

// Middleware resolves the session cookie on every request and keeps the outcome
// in the request's context. It never rejects: a guest, an expired cookie and an
// unknown cookie all pass through as "no user". A database failure is kept and
// surfaces only where a guard or /me asks, so a public read still works during
// an outage.
func (s *Store) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie(CookieName); err == nil && c.Value != "" {
			u, ok, err := s.Resolve(r.Context(), c.Value)
			r = r.WithContext(context.WithValue(r.Context(), ctxKey{}, resolved{user: u, ok: ok, err: err}))
		}
		next.ServeHTTP(w, r)
	})
}

// FromContext is the user the middleware resolved, if any. It does not touch
// the database.
func FromContext(ctx context.Context) (User, bool) {
	res, _ := ctx.Value(ctxKey{}).(resolved)
	return res.user, res.ok
}

// ContextError is the failure to resolve the session, if the middleware met
// one; a guest has none.
func ContextError(ctx context.Context) error {
	res, _ := ctx.Value(ctxKey{}).(resolved)
	return res.err
}

// RequireUser answers 401 itself and reports false when nobody is signed in;
// a failure to resolve the session is 500 or 503, never "signed out".
func RequireUser(w http.ResponseWriter, r *http.Request) (User, bool) {
	res, _ := r.Context().Value(ctxKey{}).(resolved)
	if res.err != nil {
		apikit.Fail(w, r, res.err)
		return User{}, false
	}
	if !res.ok {
		apikit.Write(w, r, apikit.Unauthenticated())
		return User{}, false
	}
	return res.user, true
}

// RequireAdmin is RequireUser, then 403 for anyone who is not an admin. It is
// the only place a handler learns a role: call it first, before the body is
// read and before a rate limiter.
func RequireAdmin(w http.ResponseWriter, r *http.Request) (User, bool) {
	return requireRole(w, r, RoleAdmin)
}

// RequireCustomer is RequireUser, then 403 for anyone who is not a customer.
func RequireCustomer(w http.ResponseWriter, r *http.Request) (User, bool) {
	return requireRole(w, r, RoleCustomer)
}

func requireRole(w http.ResponseWriter, r *http.Request, role string) (User, bool) {
	u, ok := RequireUser(w, r)
	if !ok {
		return User{}, false
	}
	if u.Role != role {
		apikit.Write(w, r, apikit.E(http.StatusForbidden, apikit.CodeDenied, "You do not have access to this."))
		return User{}, false
	}
	return u, true
}
