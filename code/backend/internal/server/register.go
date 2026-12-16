package server

import (
	"errors"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/password"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/ratelimit"
)

const (
	nameMax     = 100
	phoneMax    = 30
	emailMin    = 3
	emailMax    = 254
	passwordMin = 8
	passwordMax = 72 // bytes: bcrypt's own limit
)

// registerRequest is the body of POST /v1/auth/register. Role is part of the
// contract so a form may send a whole record, but it is discarded: the account
// is always a customer.
type registerRequest struct {
	Name     *string `json:"name"`
	Email    *string `json:"email"`
	Phone    *string `json:"phone"`
	Password *string `json:"password"`
	Role     *string `json:"role"`
}

func (a *authAPI) register(w http.ResponseWriter, r *http.Request) {
	// The counter comes first and counts every attempt, valid or not.
	if ok, wait := a.registrations.Allow(ratelimit.ClientIP(r)); !ok {
		tooManyAttempts(w, r, wait)
		return
	}
	if e := requireJSON(r); e != nil {
		apikit.Write(w, r, e)
		return
	}
	var req registerRequest
	if e := apikit.Decode(w, r, &req); e != nil {
		apikit.Write(w, r, e)
		return
	}
	in, problems := checkRegistration(req)
	if len(problems) > 0 {
		apikit.Write(w, r, apikit.Invalid(problems...))
		return
	}
	hash, err := password.Hash(*req.Password)
	if err != nil {
		apikit.Fail(w, r, err)
		return
	}
	in.PasswordHash = hash

	token, err := a.store.Register(r.Context(), in)
	if errors.Is(err, auth.ErrEmailTaken) {
		apikit.Write(w, r, apikit.E(http.StatusConflict, apikit.CodeConflict, "That email address already has an account.",
			apikit.Detail{Field: "email", Code: "EMAIL_TAKEN"}))
		return
	}
	if err != nil {
		apikit.Fail(w, r, err)
		return
	}
	http.SetCookie(w, sessionCookie(r, token, auth.SessionDays*24*3600))
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Location", "/v1/auth/me")
	apikit.JSON(w, http.StatusCreated, userBody{Email: in.Email, Name: in.Name, Phone: in.Phone, Role: auth.RoleCustomer})
}

// checkRegistration validates every field and lists what is wrong in the order
// name, email, phone, password — one entry per field, so the first is the field
// the form focuses. Length limits count characters, except the password's
// maximum, which is the hash function's byte limit.
func checkRegistration(req registerRequest) (auth.Registration, []apikit.Detail) {
	var in auth.Registration
	var problems []apikit.Detail
	add := func(field, code, msg string) {
		problems = append(problems, apikit.Detail{Field: field, Code: code, Message: msg})
	}

	in.Name = strings.TrimSpace(deref(req.Name))
	switch n := utf8.RuneCountInString(in.Name); {
	case n == 0:
		add("name", "REQUIRED", "Name is needed.")
	case n > nameMax:
		add("name", "TOO_LONG", "Name can be up to 100 characters.")
	}

	in.Email = strings.ToLower(strings.TrimSpace(deref(req.Email)))
	switch n := utf8.RuneCountInString(in.Email); {
	case n == 0:
		add("email", "REQUIRED", "Email is needed.")
	case n > emailMax:
		add("email", "TOO_LONG", "Email can be up to 254 characters.")
	case n < emailMin || !emailShape(in.Email):
		add("email", "INVALID_FORMAT", "Email is not a valid address.")
	}

	in.Phone = strings.TrimSpace(deref(req.Phone))
	if utf8.RuneCountInString(in.Phone) > phoneMax {
		add("phone", "TOO_LONG", "Phone can be up to 30 characters.")
	}

	switch pw := deref(req.Password); {
	case pw == "":
		add("password", "REQUIRED", "Password is needed.")
	case utf8.RuneCountInString(pw) < passwordMin:
		add("password", "TOO_SHORT", "Password needs at least 8 characters.")
	case len(pw) > passwordMax:
		add("password", "TOO_LONG", "Password is too long.")
	}
	return in, problems
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// emailShape is: no whitespace, exactly one @, text on both sides.
func emailShape(email string) bool {
	if strings.IndexFunc(email, unicode.IsSpace) >= 0 || strings.Count(email, "@") != 1 {
		return false
	}
	at := strings.IndexByte(email, '@')
	return at > 0 && at < len(email)-1
}
