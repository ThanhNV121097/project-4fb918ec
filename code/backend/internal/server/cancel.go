package server

import (
	"context"
	"io"
	"net/http"
	"sort"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/booking"
)

// cancelAPI is the one booking route a customer changes a booking through.
type cancelAPI struct{ store *booking.Store }

// mountCancel registers POST /v1/bookings/{id}/cancel. It has no limiter: it
// touches only the caller's own rows and a repeat is a 409.
func mountCancel(mux *http.ServeMux, store *booking.Store) {
	a := &cancelAPI{store: store}
	mux.HandleFunc("POST /v1/bookings/{id}/cancel", a.cancel)
}

// cancel is the customer's cancel. The order is the contract's: the session
// (401, 403), the scoped lookup (404), the request's shape (400), then the
// rules inside the transaction (409). The lookup comes before the shape so a
// stranger sending a body learns nothing a stranger sending none does not.
func (a *cancelAPI) cancel(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.RequireCustomer(w, r)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	id := r.PathValue("id")
	mine, err := a.store.Owns(ctx, user.ID, id)
	if err != nil {
		fail(w, r, err)
		return
	}
	if !mine {
		apikit.Write(w, r, apikit.NotFound())
		return
	}
	if q := r.URL.Query(); len(q) > 0 {
		names := make([]string, 0, len(q))
		for k := range q {
			names = append(names, k)
		}
		sort.Strings(names)
		details := make([]apikit.Detail, len(names))
		for i, k := range names {
			details[i] = apikit.Detail{Field: k, Code: "UNKNOWN_FIELD", Message: k + " is not a parameter of this request."}
		}
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "This request takes no query parameters.", details...))
		return
	}
	if extra, err := io.ReadAll(io.LimitReader(r.Body, 1)); err != nil || len(extra) > 0 {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "This request takes no body."))
		return
	}
	rec, err := a.store.Cancel(ctx, user.ID, id)
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusOK, rec)
}
