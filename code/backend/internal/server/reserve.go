package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/booking"
)

// reserveAPI is the two booking routes the generic records layer does not serve.
type reserveAPI struct{ store *booking.Store }

// mountBookings registers POST /v1/bookings and GET /v1/availability. Both are
// literal paths, so they beat the {collection} routes whatever the order.
func mountBookings(mux *http.ServeMux, store *booking.Store) {
	a := &reserveAPI{store: store}
	mux.HandleFunc("POST /v1/bookings", a.place)
	mux.HandleFunc("GET /v1/availability", a.availability)
}

// placeBody is the eight fields a customer chooses. The names after them are
// the server's own: a client may send them (the management form sends a whole
// record back), they are read and dropped, never stored.
type placeBody struct {
	Treatment string `json:"treatment"`
	Minutes   int    `json:"minutes"`
	Therapist string `json:"therapist"`
	Date      string `json:"date"`
	Start     string `json:"start"`
	Customer  string `json:"customer"`
	Phone     string `json:"phone"`
	Note      string `json:"note"`

	ID        json.RawMessage `json:"id"`
	Reference json.RawMessage `json:"reference"`
	Status    json.RawMessage `json:"status"`
	Price     json.RawMessage `json:"price"`
	Email     json.RawMessage `json:"email"`
	End       json.RawMessage `json:"end"`
	PlacedAt  json.RawMessage `json:"placed_at"`
	UpdatedAt json.RawMessage `json:"updated_at"`
	Source    json.RawMessage `json:"_source"`
}

// tooManyBookings answers 429 with the seconds until the oldest booking of the
// hour leaves it.
func tooManyBookings(w http.ResponseWriter, r *http.Request, wait time.Duration) {
	secs := int((wait + time.Second - 1) / time.Second)
	if secs < 1 {
		secs = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	apikit.Write(w, r, apikit.E(http.StatusTooManyRequests, apikit.CodeRateLimited, "Too many bookings in the last hour. Please try again later."))
}

// place is POST /v1/bookings. The order is the contract's: the session (401,
// 403), the hourly count (429) BEFORE the body is read, the body (400), the
// field values (422), then the rules inside the transaction (409).
func (a *reserveAPI) place(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.RequireCustomer(w, r)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	if wait, limited, err := a.store.TooMany(ctx, user.ID); err != nil {
		fail(w, r, err)
		return
	} else if limited {
		tooManyBookings(w, r, wait)
		return
	}
	if e := requireJSON(r); e != nil {
		apikit.Write(w, r, e)
		return
	}
	var in placeBody
	if e := apikit.Decode(w, r, &in); e != nil {
		apikit.Write(w, r, e)
		return
	}
	rec, err := a.store.Place(ctx, booking.Booker{UserID: user.ID, Email: user.Email}, booking.Request{
		Treatment: in.Treatment, Minutes: in.Minutes, Therapist: in.Therapist, Date: in.Date, Start: in.Start,
		Customer: in.Customer, Phone: in.Phone, Note: in.Note,
	})
	var many *booking.TooMany
	switch {
	case errors.As(err, &many):
		tooManyBookings(w, r, many.Wait)
		return
	case err != nil:
		fail(w, r, err)
		return
	}
	w.Header().Set("Location", "/v1/bookings/"+rec["id"].(string))
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusCreated, rec)
}

// The only query parameters GET /v1/availability reads.
var availabilityParams = map[string]bool{"minutes": true, "days": true, "from": true, "treatment": true, "therapist": true}

// maxDays is as many days as one answer holds.
const maxDays = 62

// availability is GET /v1/availability: public, and nothing about anyone in it.
func (a *reserveAPI) availability(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var unknown []apikit.Detail
	names := make([]string, 0, len(q))
	for k := range q {
		names = append(names, k)
	}
	sort.Strings(names)
	for _, k := range names {
		if !availabilityParams[k] {
			unknown = append(unknown, apikit.Detail{Field: k, Code: "UNKNOWN_FIELD", Message: k + " is not a parameter of this request."})
		} else if len(q[k]) > 1 {
			unknown = append(unknown, apikit.Detail{Field: k, Code: "INVALID_TYPE", Message: k + " may be given once."})
		}
	}
	if len(unknown) > 0 {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "The request carries a parameter this API does not take.", unknown...))
		return
	}

	in := booking.AvailQuery{
		From:      strings.TrimSpace(q.Get("from")),
		Treatment: strings.TrimSpace(q.Get("treatment")),
		Therapist: strings.TrimSpace(q.Get("therapist")),
	}
	bad := func(field, code, msg string) {
		in.Problems = append(in.Problems, apikit.Detail{Field: field, Code: code, Message: msg})
	}
	switch n, err := strconv.Atoi(strings.TrimSpace(q.Get("minutes"))); {
	case strings.TrimSpace(q.Get("minutes")) == "":
		bad("minutes", "REQUIRED", "minutes is needed: 60 or 90.")
	case err != nil:
		bad("minutes", "INVALID_TYPE", "minutes must be a whole number.")
	case n != 60 && n != 90:
		bad("minutes", "NOT_ONE_OF", "minutes must be 60 or 90.")
	default:
		in.Minutes = n
	}
	switch n, err := strconv.Atoi(strings.TrimSpace(q.Get("days"))); {
	case strings.TrimSpace(q.Get("days")) == "":
		bad("days", "REQUIRED", "days is needed: 1 to 62.")
	case err != nil:
		bad("days", "INVALID_TYPE", "days must be a whole number.")
	case n < 1 || n > maxDays:
		bad("days", "OUT_OF_RANGE", "days must be between 1 and 62.")
	default:
		in.Days = n
	}
	switch {
	case in.From == "":
		in.From = bizclock.Today()
	default:
		if _, err := time.Parse(time.DateOnly, in.From); err != nil {
			bad("from", "INVALID_FORMAT", "from must be a real day written YYYY-MM-DD.")
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	answer, err := a.store.Availability(ctx, in)
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusOK, answer)
}
