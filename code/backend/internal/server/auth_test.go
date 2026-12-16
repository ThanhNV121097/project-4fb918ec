package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/auth"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/password"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/testdb"
	"github.com/jackc/pgx/v5/pgxpool"
)

const testPassword = "correct-horse"

func seedUser(t *testing.T, pool *pgxpool.Pool, email, role string) {
	t.Helper()
	hash, err := password.Hash(testPassword)
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(context.Background(),
		`INSERT INTO users (email, name, role, password_hash) VALUES ($1, 'Test', $2, $3)`, email, role, hash)
	if err != nil {
		t.Fatal(err)
	}
}

type reply struct {
	*httptest.ResponseRecorder
}

func send(h http.Handler, method, path, body, cookie string, extra ...string) reply {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	r.Header.Set("X-Request-Id", "test-request")
	if cookie != "" {
		r.AddCookie(&http.Cookie{Name: auth.CookieName, Value: cookie})
	}
	for i := 0; i+1 < len(extra); i += 2 {
		r.Header.Set(extra[i], extra[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return reply{w}
}

func signInBody(email, pw, door string) string {
	b, _ := json.Marshal(map[string]string{"email": email, "password": pw, "door": door})
	return string(b)
}

func (r reply) sessionCookie() *http.Cookie {
	for _, c := range r.Result().Cookies() {
		if c.Name == auth.CookieName {
			return c
		}
	}
	return nil
}

func (r reply) errorCode(t *testing.T) (code string, details []string) {
	t.Helper()
	var env struct {
		Error struct {
			Code    string `json:"code"`
			Details []struct {
				Code string `json:"code"`
			} `json:"details"`
		} `json:"error"`
	}
	if err := json.Unmarshal(r.Body.Bytes(), &env); err != nil {
		t.Fatalf("body %q: %v", r.Body.String(), err)
	}
	for _, d := range env.Error.Details {
		details = append(details, d.Code)
	}
	return env.Error.Code, details
}

func TestOwnerSignInMeAndSignOut(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "owner@example.com", "admin")
	h := Handler(pool)

	in := send(h, "POST", "/v1/auth/sign-in", signInBody("Owner@Example.com ", testPassword, "OWNER"), "")
	if in.Code != 200 {
		t.Fatalf("sign-in: %d %s", in.Code, in.Body)
	}
	var got map[string]string
	if err := json.Unmarshal(in.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if len(got) != 4 || got["email"] != "owner@example.com" || got["role"] != "admin" || got["name"] != "Test" {
		t.Fatalf("body %v", got)
	}
	if ct := in.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" {
		t.Fatalf("content type %q", ct)
	}
	c := in.sessionCookie()
	if c == nil || !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.MaxAge != 14*24*3600 || c.Path != "/" || c.Secure {
		t.Fatalf("cookie %+v", c)
	}
	var stored int
	if err := pool.QueryRow(context.Background(),
		`SELECT count(*) FROM sessions WHERE octet_length(token_hash) = 32`).Scan(&stored); err != nil || stored != 1 || len(c.Value) != 43 {
		t.Fatalf("session rows %d (cookie length %d), %v", stored, len(c.Value), err)
	}

	me := send(h, "GET", "/v1/auth/me", "", c.Value)
	if me.Code != 200 || strings.Contains(me.Body.String(), "password") || strings.Contains(me.Body.String(), "hash") {
		t.Fatalf("me: %d %s", me.Code, me.Body)
	}

	out := send(h, "POST", "/v1/auth/sign-out", "", c.Value)
	cleared := out.sessionCookie()
	if out.Code != 204 || cleared == nil || cleared.MaxAge >= 0 || cleared.Value != "" {
		t.Fatalf("sign-out: %d %+v", out.Code, cleared)
	}
	if again := send(h, "GET", "/v1/auth/me", "", c.Value); again.Code != 401 {
		t.Fatalf("replayed cookie: %d", again.Code)
	}
}

func TestSecureCookieBehindHTTPS(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "owner@example.com", "admin")
	in := send(Handler(pool), "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword, "OWNER"), "", "X-Forwarded-Proto", "https")
	if c := in.sessionCookie(); c == nil || !c.Secure {
		t.Fatalf("cookie %+v", c)
	}
}

func TestWrongPasswordAndUnknownEmailAreIndistinguishable(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "owner@example.com", "admin")
	h := Handler(pool)

	wrong := send(h, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", "not-the-password", "OWNER"), "")
	unknown := send(h, "POST", "/v1/auth/sign-in", signInBody("nobody@example.com", "whatever-it-is", "OWNER"), "")
	blank := send(h, "POST", "/v1/auth/sign-in", signInBody("   ", "", "OWNER"), "")
	for name, r := range map[string]reply{"wrong": wrong, "unknown": unknown, "blank": blank} {
		if r.Code != 401 || r.sessionCookie() != nil {
			t.Fatalf("%s: %d cookie %v", name, r.Code, r.sessionCookie())
		}
		if code, details := r.errorCode(t); code != "UNAUTHENTICATED" || len(details) != 1 || details[0] != "INVALID_CREDENTIALS" {
			t.Fatalf("%s: %s %v", name, code, details)
		}
		if r.Body.String() != wrong.Body.String() {
			t.Fatalf("%s body differs: %s vs %s", name, r.Body, wrong.Body)
		}
	}
	if !strings.Contains(wrong.Body.String(), "Check your email address and password.") {
		t.Fatalf("message: %s", wrong.Body)
	}
}

func TestCustomerIsRefusedAtTheOwnersDoorOnly(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "linh@example.com", "customer")
	h := Handler(pool)

	owner := send(h, "POST", "/v1/auth/sign-in", signInBody("linh@example.com", testPassword, "OWNER"), "")
	if code, details := owner.errorCode(t); owner.Code != 403 || code != "PERMISSION_DENIED" || len(details) != 1 || details[0] != "NOT_AN_ADMIN" {
		t.Fatalf("owner door: %d %s %v", owner.Code, code, details)
	}
	if owner.sessionCookie() != nil {
		t.Fatal("a cookie was set at the refused door")
	}
	var sessions int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM sessions`).Scan(&sessions); err != nil || sessions != 0 {
		t.Fatalf("sessions %d, %v", sessions, err)
	}
	// A wrong password at the owner's door must not reveal the account is a customer's.
	wrong := send(h, "POST", "/v1/auth/sign-in", signInBody("linh@example.com", "not-the-password", "OWNER"), "")
	if wrong.Code != 401 {
		t.Fatalf("wrong password at the owner door: %d", wrong.Code)
	}
	if cust := send(h, "POST", "/v1/auth/sign-in", signInBody("linh@example.com", testPassword, "CUSTOMER"), ""); cust.Code != 200 || cust.sessionCookie() == nil {
		t.Fatalf("customer door: %d", cust.Code)
	}
}

func TestSignInBoundary(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	cases := []struct {
		name, body string
		status     int
		code       string
		detail     string
	}{
		{"unknown field", `{"email":"a@b.c","password":"x","door":"OWNER","role":"admin"}`, 400, "MALFORMED_REQUEST", "UNKNOWN_FIELD"},
		{"missing door", `{"email":"a@b.c","password":"x"}`, 400, "MALFORMED_REQUEST", ""},
		{"wrong type", `{"email":1,"password":"x","door":"OWNER"}`, 400, "MALFORMED_REQUEST", "INVALID_TYPE"},
		{"not json", `nope`, 400, "MALFORMED_REQUEST", ""},
		{"bad door", `{"email":"a@b.c","password":"x","door":"STAFF"}`, 422, "VALIDATION_FAILED", "NOT_ONE_OF"},
	}
	for _, c := range cases {
		r := send(h, "POST", "/v1/auth/sign-in", c.body, "")
		code, details := r.errorCode(t)
		if r.Code != c.status || code != c.code || (c.detail != "" && (len(details) == 0 || details[0] != c.detail)) {
			t.Errorf("%s: %d %s %v", c.name, r.Code, code, details)
		}
	}
	req := httptest.NewRequest("POST", "/v1/auth/sign-in", strings.NewReader(signInBody("a@b.c", "x", "OWNER")))
	req.Header.Set("Content-Type", "text/plain")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != 400 {
		t.Errorf("wrong content type: %d", w.Code)
	}
}

func TestTwentyFirstAttemptIsRefusedBeforeTheBodyIsRead(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "owner@example.com", "admin")
	h := Handler(pool)
	for i := 0; i < 20; i++ {
		if r := send(h, "POST", "/v1/auth/sign-in", `{}`, ""); r.Code != 400 {
			t.Fatalf("attempt %d: %d", i+1, r.Code)
		}
	}
	for _, body := range []string{signInBody("owner@example.com", testPassword, "OWNER"), `not json`} {
		r := send(h, "POST", "/v1/auth/sign-in", body, "")
		if code, _ := r.errorCode(t); r.Code != 429 || code != "RATE_LIMITED" || r.Header().Get("Retry-After") == "" || r.sessionCookie() != nil {
			t.Fatalf("after the limit: %d %s", r.Code, r.Body)
		}
	}
	// Another address has its own allowance.
	if r := send(h, "POST", "/v1/auth/sign-in", `{}`, "", "X-Forwarded-For", "203.0.113.9"); r.Code != 400 {
		t.Fatalf("other address: %d", r.Code)
	}
}

func TestUnknownMalformedAndExpiredCookiesAreGuests(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "owner@example.com", "admin")
	h := Handler(pool)
	in := send(h, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword, "OWNER"), "")
	token := in.sessionCookie().Value

	if _, err := pool.Exec(context.Background(),
		`UPDATE sessions SET created_at = now() - interval '15 days', expires_at = now() - interval '1 day'`); err != nil {
		t.Fatal(err)
	}
	for name, cookie := range map[string]string{
		"expired":   token,
		"unknown":   strings.Repeat("A", 43),
		"malformed": "not a token!",
		"none":      "",
	} {
		r := send(h, "GET", "/v1/auth/me", "", cookie)
		if code, _ := r.errorCode(t); r.Code != 401 || code != "UNAUTHENTICATED" {
			t.Errorf("%s: %d %s", name, r.Code, r.Body)
		}
	}
}

func TestSignOutTakesNoBodyAndAlwaysClearsTheCookie(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)

	if r := send(h, "POST", "/v1/auth/sign-out", `{"x":1}`, ""); r.Code != 400 || r.sessionCookie() != nil {
		t.Fatalf("with a body: %d", r.Code)
	}
	r := send(h, "POST", "/v1/auth/sign-out", "", "garbage")
	if c := r.sessionCookie(); r.Code != 204 || c == nil || c.MaxAge >= 0 {
		t.Fatalf("without a session: %d %+v", r.Code, c)
	}
}

func TestGuardsAnswer401403And200(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "owner@example.com", "admin")
	seedUser(t, pool, "linh@example.com", "customer")
	h := Handler(pool)

	store := auth.NewStore(pool)
	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/_guarded", func(w http.ResponseWriter, r *http.Request) {
		if _, ok := auth.RequireAdmin(w, r); !ok {
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	guarded := store.Middleware(mux)

	admin := send(h, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword, "OWNER"), "").sessionCookie().Value
	customer := send(h, "POST", "/v1/auth/sign-in", signInBody("linh@example.com", testPassword, "CUSTOMER"), "").sessionCookie().Value

	for _, c := range []struct {
		name, cookie string
		status       int
		code         string
	}{
		{"guest", "", 401, "UNAUTHENTICATED"},
		{"customer", customer, 403, "PERMISSION_DENIED"},
		{"admin", admin, 204, ""},
	} {
		r := send(guarded, "POST", "/v1/_guarded", "", c.cookie)
		if r.Code != c.status {
			t.Errorf("%s: %d, want %d", c.name, r.Code, c.status)
		}
		if c.code != "" {
			if code, _ := r.errorCode(t); code != c.code {
				t.Errorf("%s: code %s", c.name, code)
			}
		}
	}
}

func TestADatabaseThatIsGoneIsUnavailableNotSignedOut(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	pool.Close()
	r := send(h, "GET", "/v1/auth/me", "", strings.Repeat("A", 43))
	if code, _ := r.errorCode(t); r.Code != 503 || code != "UNAVAILABLE" {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
}
