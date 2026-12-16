package server

import (
	"context"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/booking"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/principal"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/ratelimit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/records"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/upload"
	"github.com/jackc/pgx/v5/pgxpool"
)

// statementTimeout bounds every query of a request.
const statementTimeout = 5 * time.Second

// strangersPerHour is how many writes one address may try with no session.
const strangersPerHour = 20

type recordsAPI struct {
	store     *records.Store
	placed    *booking.Store
	uploads   upload.Store
	strangers *ratelimit.Limiter
}

// mountRecords serves the schema-driven collections and the picture upload.
// A literal segment beats {collection}, so /v1/uploads and /v1/files/{name}
// need no special order; the booking stories add their own fixed paths beside.
func mountRecords(mux *http.ServeMux, pool *pgxpool.Pool, placed *booking.Store) {
	a := &recordsAPI{
		store:     records.NewStore(pool),
		placed:    placed,
		uploads:   upload.FromEnv(),
		strangers: ratelimit.New(strangersPerHour, time.Hour),
	}
	mux.HandleFunc("GET /v1/{collection}", a.list)
	mux.HandleFunc("GET /v1/{collection}/{id}", a.one)
	mux.HandleFunc("POST /v1/{collection}", a.add)
	mux.HandleFunc("PUT /v1/{collection}/{id}", a.change)
	mux.HandleFunc("DELETE /v1/{collection}/{id}", a.remove)
	mux.HandleFunc("POST /v1/uploads", a.upload)
	mux.Handle("GET /v1/files/{name}", a.uploads.Files())
}

// fail answers err and logs what the answer leaves out.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	if e := apikit.Classify(err); e.Status >= http.StatusInternalServerError {
		log.Printf("request_id=%s: %v", w.Header().Get(apikit.RequestIDHeader), err)
	}
	apikit.Fail(w, r, err)
}

// collection is the served collection of the path, or a 404 already written.
func collection(w http.ResponseWriter, r *http.Request) (*records.Collection, bool) {
	c, ok := records.Lookup(r.PathValue("collection"))
	if !ok {
		apikit.Write(w, r, apikit.NotFound())
	}
	return c, ok
}

// admin is true for the owner or an admin; otherwise the 401 or 403 is written.
// A caller with no session is counted per address first: a script probing the
// write routes is slowed, and the owner, whose session is read before the
// limiter, is never counted.
func (a *recordsAPI) admin(w http.ResponseWriter, r *http.Request) bool {
	id := principal.From(r.Context())
	if id.Role == "" {
		if ok, wait := a.strangers.Allow(ratelimit.ClientIP(r)); !ok {
			ratelimit.Refuse(w, wait)
			return false
		}
	}
	if e := principal.RequireAdmin(id); e != nil {
		apikit.Write(w, r, e)
		return false
	}
	return true
}

// reader decides who may read c. A collection of people's own records is for
// the owner (every row) and for a customer (their own, matched on the account
// the session names); a guest is refused before any SQL. own is the account a
// read is held to, "" for no restriction.
func reader(w http.ResponseWriter, r *http.Request, c *records.Collection) (own string, ok bool) {
	if !c.Owned {
		return "", true
	}
	id := principal.From(r.Context())
	switch id.Role {
	case principal.RoleAdmin:
		return "", true
	case principal.RoleCustomer:
		return id.UserID, true
	case "":
		apikit.Write(w, r, apikit.Unauthenticated())
	default:
		apikit.Write(w, r, apikit.E(http.StatusForbidden, apikit.CodeDenied, "You do not have access to this."))
	}
	return "", false
}

func (a *recordsAPI) list(w http.ResponseWriter, r *http.Request) {
	c, ok := collection(w, r)
	if !ok {
		return
	}
	own, ok := reader(w, r, c)
	if !ok {
		return
	}
	query := r.URL.Query()
	if own != "" {
		// Who a customer is comes from the session, never from a filter.
		query.Del("email")
	}
	plan, e := records.ParsePlan(c, query, bizclock.Zone())
	if e != nil {
		apikit.Write(w, r, e)
		return
	}
	if own != "" {
		plan.Own("user_id", own)
	}
	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	items, total, err := a.store.List(ctx, c, plan)
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusOK, map[string]any{"items": items, "total": total, "page": plan.Page, "limit": plan.Limit})
}

func (a *recordsAPI) one(w http.ResponseWriter, r *http.Request) {
	c, ok := collection(w, r)
	if !ok {
		return
	}
	own, ok := reader(w, r, c)
	if !ok {
		return
	}
	if r.URL.RawQuery != "" {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "This request takes no query parameters."))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	var rec records.Record
	var err error
	if own != "" {
		rec, err = a.store.GetOwned(ctx, c, r.PathValue("id"), own)
	} else {
		rec, err = a.store.Get(ctx, c, r.PathValue("id"))
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusOK, rec)
}

// body reads a write's JSON object: one object, at most 1 MiB, sent as JSON.
func body(w http.ResponseWriter, r *http.Request) (map[string]any, bool) {
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "application/json" {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "Send the body as application/json."))
		return nil, false
	}
	var in map[string]any
	if e := apikit.Decode(w, r, &in); e != nil {
		apikit.Write(w, r, e)
		return nil, false
	}
	if in == nil {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "The request body must be one JSON object."))
		return nil, false
	}
	return in, true
}

func (a *recordsAPI) add(w http.ResponseWriter, r *http.Request) {
	c, ok := collection(w, r)
	if !ok || !a.admin(w, r) {
		return
	}
	if c.Singleton {
		apikit.Write(w, r, records.Singleton())
		return
	}
	in, ok := body(w, r)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	rec, err := a.store.Create(ctx, c, in)
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Location", "/v1/"+c.Name+"/"+rec["id"].(string))
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusCreated, rec)
}

func (a *recordsAPI) change(w http.ResponseWriter, r *http.Request) {
	c, ok := collection(w, r)
	if !ok || !a.admin(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	id := r.PathValue("id")
	if !a.present(ctx, w, r, c, id) {
		return
	}
	in, ok := body(w, r)
	if !ok {
		return
	}
	var rec records.Record
	var err error
	if c.Name == "bookings" {
		rec, err = a.placed.Change(ctx, id, in)
	} else {
		rec, err = a.store.Update(ctx, c, id, in)
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusOK, rec)
}

func (a *recordsAPI) remove(w http.ResponseWriter, r *http.Request) {
	c, ok := collection(w, r)
	if !ok || !a.admin(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), statementTimeout)
	defer cancel()
	id := r.PathValue("id")
	if !a.present(ctx, w, r, c, id) {
		return
	}
	if c.Singleton {
		apikit.Write(w, r, records.Singleton())
		return
	}
	extra, err := io.ReadAll(io.LimitReader(r.Body, 1))
	if err != nil || len(extra) > 0 {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "A delete takes no body."))
		return
	}
	if err := a.store.Delete(ctx, c, id); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// present writes a 404 and answers false when the record is not there.
func (a *recordsAPI) present(ctx context.Context, w http.ResponseWriter, r *http.Request, c *records.Collection, id string) bool {
	found, err := a.store.Exists(ctx, c, id)
	if err != nil {
		fail(w, r, err)
		return false
	}
	if !found {
		apikit.Write(w, r, apikit.NotFound())
	}
	return found
}

// upload keeps a picture and answers the address a record stores for it.
func (a *recordsAPI) upload(w http.ResponseWriter, r *http.Request) {
	if !a.admin(w, r) {
		return
	}
	saved, err := a.uploads.FromRequest(w, r, "file")
	switch {
	case err == nil:
		w.Header().Set("Cache-Control", "no-store")
		apikit.JSON(w, http.StatusCreated, map[string]string{"url": saved.URL})
	case errors.Is(err, upload.ErrType):
		apikit.Write(w, r, apikit.Invalid(apikit.Detail{Field: "file", Code: "NOT_A_PICTURE", Message: "Only JPEG, PNG and WebP pictures can be uploaded."}))
	case errors.Is(err, upload.ErrTooLarge):
		apikit.Write(w, r, apikit.Invalid(apikit.Detail{Field: "file", Code: "FILE_TOO_LARGE", Message: "The picture is over 5 MB."}))
	case errors.Is(err, http.ErrNotMultipart), errors.Is(err, http.ErrMissingFile), strings.HasPrefix(err.Error(), "multipart:"):
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "Send the picture as multipart/form-data in a field called file."))
	default:
		fail(w, r, err)
	}
}
