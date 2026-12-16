package server

import (
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/password"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/ratelimit"
)

const (
	doorOwner    = "OWNER"
	doorCustomer = "CUSTOMER"

	badCredentials = "Check your email address and password."
	notAnAdmin     = "This door is for the owner and the admins."
)

// authAPI holds the sign-in routes. Its limiter is the one sign-in counter the
// owner's door and the customer's door share.
type authAPI struct {
	store         *auth.Store
	limiter       *ratelimit.Limiter
	registrations *ratelimit.Limiter
}

func registerAuth(mux *http.ServeMux, store *auth.Store) {
	a := &authAPI{store: store, limiter: ratelimit.New(20, time.Hour), registrations: ratelimit.New(20, time.Hour)}
	mux.HandleFunc("POST /v1/auth/register", a.register)
	mux.HandleFunc("POST /v1/auth/sign-in", a.signIn)
	mux.HandleFunc("POST /v1/auth/sign-out", a.signOut)
	mux.HandleFunc("GET /v1/auth/me", a.me)
}

// dummyHash is checked against when an email matches nobody, so an unknown
// address costs as long as a wrong password.
var dummyHash = sync.OnceValue(func() string {
	h, err := password.Hash("an-unused-password-for-timing")
	if err != nil {
		log.Fatalf("building the sign-in timing hash: %v", err)
	}
	return h
})

type userBody struct {
	Email string `json:"email"`
	Name  string `json:"name"`
	Phone string `json:"phone"`
	Role  string `json:"role"`
}

func bodyOf(u auth.User) userBody {
	return userBody{Email: u.Email, Name: u.Name, Phone: u.Phone, Role: u.Role}
}

type signInRequest struct {
	Email    *string `json:"email"`
	Password *string `json:"password"`
	Door     *string `json:"door"`
}

func (a *authAPI) signIn(w http.ResponseWriter, r *http.Request) {
	// The counter comes first: every attempt counts, and a refused one is
	// never checked against a password.
	if ok, wait := a.limiter.Allow(ratelimit.ClientIP(r)); !ok {
		tooManyAttempts(w, r, wait)
		return
	}
	if e := requireJSON(r); e != nil {
		apikit.Write(w, r, e)
		return
	}
	var req signInRequest
	if e := apikit.Decode(w, r, &req); e != nil {
		apikit.Write(w, r, e)
		return
	}
	if req.Email == nil || req.Password == nil || req.Door == nil {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "Email, password and door are all needed."))
		return
	}
	if *req.Door != doorOwner && *req.Door != doorCustomer {
		apikit.Write(w, r, apikit.Invalid(apikit.Detail{Field: "door", Code: "NOT_ONE_OF", Message: "Door must be OWNER or CUSTOMER."}))
		return
	}

	email := strings.ToLower(strings.TrimSpace(*req.Email))
	// One bcrypt check always runs, against the account's hash or a dummy, so
	// an unknown address answers as slowly as a wrong password.
	hash := dummyHash()
	var acct auth.Account
	found := false
	if email != "" {
		var err error
		acct, err = a.store.UserByEmail(r.Context(), email)
		switch {
		case err == nil:
			found = true
			hash = acct.PasswordHash
		case !errors.Is(err, auth.ErrNotFound):
			apikit.Fail(w, r, err)
			return
		}
	}
	matched := password.Check(hash, *req.Password)
	if !found || *req.Password == "" || !matched {
		apikit.Write(w, r, apikit.E(http.StatusUnauthorized, apikit.CodeUnauth, badCredentials,
			apikit.Detail{Code: "INVALID_CREDENTIALS"}))
		return
	}
	if *req.Door == doorOwner && acct.Role != auth.RoleAdmin {
		apikit.Write(w, r, apikit.E(http.StatusForbidden, apikit.CodeDenied, notAnAdmin,
			apikit.Detail{Code: "NOT_AN_ADMIN"}))
		return
	}

	token, err := a.store.CreateSession(r.Context(), acct.ID)
	if err != nil {
		apikit.Fail(w, r, err)
		return
	}
	http.SetCookie(w, sessionCookie(r, token, auth.SessionDays*24*3600))
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusOK, bodyOf(acct.User))
}

func (a *authAPI) signOut(w http.ResponseWriter, r *http.Request) {
	var probe [1]byte
	if n, _ := io.ReadFull(r.Body, probe[:]); n > 0 {
		apikit.Write(w, r, apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "Sign-out takes no body."))
		return
	}
	// The cookie goes whatever the database answers: signing out must always
	// leave this browser a guest.
	http.SetCookie(w, sessionCookie(r, "", -1))
	if c, err := r.Cookie(auth.CookieName); err == nil {
		if err := a.store.DeleteSession(r.Context(), c.Value); err != nil {
			apikit.Fail(w, r, err)
			return
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *authAPI) me(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.RequireUser(w, r)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	apikit.JSON(w, http.StatusOK, bodyOf(u))
}

func sessionCookie(r *http.Request, value string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     auth.CookieName,
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https"),
	}
}

func tooManyAttempts(w http.ResponseWriter, r *http.Request, wait time.Duration) {
	secs := int((wait + time.Second - 1) / time.Second)
	if secs < 1 {
		secs = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	apikit.Write(w, r, apikit.E(http.StatusTooManyRequests, apikit.CodeRateLimited, "Too many attempts. Please try again later."))
}

// requireJSON refuses a body that is not declared as JSON.
func requireJSON(r *http.Request) *apikit.Error {
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "application/json" {
		return apikit.E(http.StatusBadRequest, apikit.CodeMalformed, "Send the body as application/json.")
	}
	return nil
}
