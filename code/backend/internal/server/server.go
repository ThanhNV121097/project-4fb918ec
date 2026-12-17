// Package server builds the HTTP handler. A story adds its routes in a file of
// its own in this package, each a function that takes the mux, and calls it
// from routes below with one line.
package server

import (
	"log"
	"net/http"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/booking"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/principal"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Option changes how Handler is built.
type Option func(*options)

type options struct {
	auth principal.Authenticator
}

// WithAuthenticator replaces the session-backed authenticator, which tests do
// to sign a caller in without a users table.
func WithAuthenticator(a principal.Authenticator) Option {
	return func(o *options) { o.auth = a }
}

// sessionAuthenticator tells the records routes who the session cookie names,
// from what auth's middleware already resolved for this request.
type sessionAuthenticator struct{}

func (sessionAuthenticator) Identify(r *http.Request) (principal.Identity, error) {
	if err := auth.ContextError(r.Context()); err != nil {
		return principal.Identity{}, err
	}
	u, ok := auth.FromContext(r.Context())
	if !ok {
		return principal.Identity{}, nil
	}
	return principal.Identity{UserID: u.ID, Role: u.Role}, nil
}

// Handler is the whole API. Routes are written WITHOUT the /api prefix the
// deployment puts in front of them: the proxy strips it.
func Handler(pool *pgxpool.Pool, opts ...Option) http.Handler {
	o := options{auth: sessionAuthenticator{}}
	for _, opt := range opts {
		opt(&o)
	}
	store := auth.NewStore(pool)
	mux := http.NewServeMux()
	routes(mux, pool, store)
	// The log sits inside the mux's caller so it reads the route pattern the mux sets.
	return apikit.RequestID(apikit.PathGuard(store.Middleware(principal.Middleware(o.auth)(accessLog(mux)))))
}

func routes(mux *http.ServeMux, pool *pgxpool.Pool, store *auth.Store) {
	mux.Handle("GET /healthz", apikit.Health(pool.Ping))
	registerAuth(mux, store)
	placed := booking.NewStore(pool)
	mountRecords(mux, pool, placed)
	mountBookings(mux, placed)
	mountCancel(mux, placed)
}

type recorder struct {
	http.ResponseWriter
	status int
}

func (r *recorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

func (r *recorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }

// accessLog writes one line per request: no query string, no body.
func accessLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &recorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		log.Printf("request_id=%s method=%s route=%q status=%d duration_ms=%d user_role=%s",
			w.Header().Get(apikit.RequestIDHeader), r.Method, r.Pattern, rec.status,
			time.Since(start).Milliseconds(), principal.Label(principal.From(r.Context())))
	})
}
