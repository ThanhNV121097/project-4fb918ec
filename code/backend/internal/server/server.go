// Package server builds the HTTP handler. A story adds its routes in a file of
// its own in this package, each a function that takes the mux, and calls it
// from routes below with one line.
package server

import (
	"net/http"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Handler is the whole API. Routes are written WITHOUT the /api prefix the
// deployment puts in front of them: the proxy strips it.
func Handler(pool *pgxpool.Pool) http.Handler {
	store := auth.NewStore(pool)
	mux := http.NewServeMux()
	routes(mux, pool, store)
	return apikit.RequestID(apikit.PathGuard(store.Middleware(mux)))
}

func routes(mux *http.ServeMux, pool *pgxpool.Pool, store *auth.Store) {
	mux.Handle("GET /healthz", apikit.Health(pool.Ping))
	registerAuth(mux, store)
}
