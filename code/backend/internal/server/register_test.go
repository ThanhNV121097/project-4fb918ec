package server

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/testdb"
	"github.com/jackc/pgx/v5/pgxpool"
)

func registerBody(name, email, phone, pw string, extra ...string) string {
	m := map[string]string{"name": name, "email": email, "phone": phone, "password": pw}
	for i := 0; i+1 < len(extra); i += 2 {
		m[extra[i]] = extra[i+1]
	}
	b, _ := json.Marshal(m)
	return string(b)
}

func count(t *testing.T, pool *pgxpool.Pool, table string) int {
	t.Helper()
	query := `SELECT count(*) FROM users`
	if table == "sessions" {
		query = `SELECT count(*) FROM sessions`
	}
	var n int
	if err := pool.QueryRow(context.Background(), query).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestRegisterCreatesACustomerAndSignsThemIn(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)

	r := send(h, "POST", "/v1/auth/register", registerBody("  Linh Trần ", " Linh@Example.com ", "", "correct horse", "role", "admin"), "")
	if r.Code != 201 {
		t.Fatalf("register: %d %s", r.Code, r.Body)
	}
	if ct := r.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" {
		t.Fatalf("content type %q", ct)
	}
	if loc := r.Header().Get("Location"); loc != "/v1/auth/me" {
		t.Fatalf("location %q", loc)
	}
	var got map[string]string
	if err := json.Unmarshal(r.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if len(got) != 4 || got["email"] != "linh@example.com" || got["name"] != "Linh Trần" || got["phone"] != "" || got["role"] != "customer" {
		t.Fatalf("body %v", got)
	}
	c := r.sessionCookie()
	if c == nil || !c.HttpOnly || c.MaxAge != 14*24*3600 || c.Path != "/" || len(c.Value) != 43 {
		t.Fatalf("cookie %+v", c)
	}

	var role, phone, hash string
	if err := pool.QueryRow(context.Background(),
		`SELECT role, phone, password_hash FROM users WHERE email = 'linh@example.com'`).Scan(&role, &phone, &hash); err != nil {
		t.Fatal(err)
	}
	if role != "customer" || phone != "" || hash == "correct horse" || !strings.HasPrefix(hash, "$2") {
		t.Fatalf("stored role=%q phone=%q hash=%q", role, phone, hash)
	}
	if count(t, pool, "users") != 1 || count(t, pool, "sessions") != 1 {
		t.Fatalf("rows: %d users, %d sessions", count(t, pool, "users"), count(t, pool, "sessions"))
	}

	if me := send(h, "GET", "/v1/auth/me", "", c.Value); me.Code != 200 || !strings.Contains(me.Body.String(), "linh@example.com") {
		t.Fatalf("me: %d %s", me.Code, me.Body)
	}
	if in := send(h, "POST", "/v1/auth/sign-in", signInBody("LINH@example.com", "correct horse", "CUSTOMER"), ""); in.Code != 200 {
		t.Fatalf("sign-in with capitals: %d", in.Code)
	}
}

func TestRegisterKeepsAPhone(t *testing.T) {
	pool := testdb.Pool(t)
	r := send(Handler(pool), "POST", "/v1/auth/register", registerBody("Linh", "linh@example.com", " 0905 123 456 ", "12345678"), "")
	if r.Code != 201 || !strings.Contains(r.Body.String(), `"phone":"0905 123 456"`) {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
}

func TestADuplicateEmailInAnyCapitalsIsRefusedWithNoSession(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	if r := send(h, "POST", "/v1/auth/register", registerBody("Linh", "linh@example.com", "", "12345678"), ""); r.Code != 201 {
		t.Fatalf("first: %d", r.Code)
	}
	r := send(h, "POST", "/v1/auth/register", registerBody("Other", "LINH@example.com", "", "87654321"), "")
	code, details := r.errorCode(t)
	if r.Code != 409 || code != "CONFLICT" || len(details) != 1 || details[0] != "EMAIL_TAKEN" || r.sessionCookie() != nil {
		t.Fatalf("duplicate: %d %s", r.Code, r.Body)
	}
	if !strings.Contains(r.Body.String(), `"field":"email"`) {
		t.Fatalf("the detail does not name the field: %s", r.Body)
	}
	if count(t, pool, "users") != 1 || count(t, pool, "sessions") != 1 {
		t.Fatalf("rows: %d users, %d sessions", count(t, pool, "users"), count(t, pool, "sessions"))
	}
}

func TestRegisterRefusesWhatBreaksARuleAndCreatesNothing(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	cases := []struct {
		name, body, field, code string
	}{
		{"empty name", registerBody("  ", "a@example.com", "", "12345678"), "name", "REQUIRED"},
		{"name of 101", registerBody(strings.Repeat("ạ", 101), "a@example.com", "", "12345678"), "name", "TOO_LONG"},
		{"empty email", registerBody("A", " ", "", "12345678"), "email", "REQUIRED"},
		{"no at", registerBody("A", "not-an-email", "", "12345678"), "email", "INVALID_FORMAT"},
		{"two ats", registerBody("A", "a@b@c", "", "12345678"), "email", "INVALID_FORMAT"},
		{"inner space", registerBody("A", "a b@c.d", "", "12345678"), "email", "INVALID_FORMAT"},
		{"nothing before the at", registerBody("A", "@example.com", "", "12345678"), "email", "INVALID_FORMAT"},
		{"email too long", registerBody("A", strings.Repeat("a", 251)+"@b.c", "", "12345678"), "email", "TOO_LONG"},
		{"phone too long", registerBody("A", "a@example.com", strings.Repeat("1", 31), "12345678"), "phone", "TOO_LONG"},
		{"no password", `{"name":"A","email":"a@example.com"}`, "password", "REQUIRED"},
		{"password of 7", registerBody("A", "a@example.com", "", "1234567"), "password", "TOO_SHORT"},
		{"7 accented characters", registerBody("A", "a@example.com", "", "ạạạạạạạ"), "password", "TOO_SHORT"},
		{"password of 73 bytes", registerBody("A", "a@example.com", "", strings.Repeat("a", 73)), "password", "TOO_LONG"},
	}
	for _, c := range cases {
		r := send(h, "POST", "/v1/auth/register", c.body, "")
		code, details := r.errorCode(t)
		if r.Code != 422 || code != "VALIDATION_FAILED" || len(details) == 0 || details[0] != c.code ||
			!strings.Contains(r.Body.String(), `"field":"`+c.field+`"`) || r.sessionCookie() != nil {
			t.Errorf("%s: %d %s", c.name, r.Code, r.Body)
		}
	}
	if count(t, pool, "users") != 0 || count(t, pool, "sessions") != 0 {
		t.Fatalf("a refusal created rows: %d users, %d sessions", count(t, pool, "users"), count(t, pool, "sessions"))
	}
}

func TestRegisterListsTheFirstFailingFieldFirst(t *testing.T) {
	pool := testdb.Pool(t)
	r := send(Handler(pool), "POST", "/v1/auth/register", registerBody("", "nope", "", "1"), "")
	_, details := r.errorCode(t)
	if r.Code != 422 || strings.Join(details, ",") != "REQUIRED,INVALID_FORMAT,TOO_SHORT" {
		t.Fatalf("%d %v", r.Code, details)
	}
}

func TestRegisterAcceptsTheLimitsThemselves(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	name := strings.Repeat("ạ", 100)
	if r := send(h, "POST", "/v1/auth/register", registerBody(name, "a@example.com", strings.Repeat("1", 30), "12345678"), ""); r.Code != 201 {
		t.Fatalf("limits: %d %s", r.Code, r.Body)
	}
	if r := send(h, "POST", "/v1/auth/register", registerBody("B", "b@example.com", "", strings.Repeat("a", 72)), ""); r.Code != 201 {
		t.Fatalf("72 bytes: %d %s", r.Code, r.Body)
	}
}

func TestRegisterBoundary(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	cases := []struct {
		name, body string
		detail     string
	}{
		{"unknown field", `{"name":"A","email":"a@example.com","password":"12345678","admin":true}`, "UNKNOWN_FIELD"},
		{"wrong type", `{"name":1,"email":"a@example.com","password":"12345678"}`, "INVALID_TYPE"},
		{"not json", `nope`, ""},
		{"two values", `{} {}`, ""},
	}
	for _, c := range cases {
		r := send(h, "POST", "/v1/auth/register", c.body, "")
		code, details := r.errorCode(t)
		if r.Code != 400 || code != "MALFORMED_REQUEST" || (c.detail != "" && (len(details) == 0 || details[0] != c.detail)) {
			t.Errorf("%s: %d %s", c.name, r.Code, r.Body)
		}
	}
	r := send(h, "POST", "/v1/auth/register", registerBody("A", "a@example.com", "", "12345678"), "", "Content-Type", "text/plain")
	if r.Code != 400 {
		t.Errorf("wrong content type: %d", r.Code)
	}
	if count(t, pool, "users") != 0 {
		t.Fatal("a malformed request created an account")
	}
}

func TestTwentyFirstRegistrationIsRefusedAndCreatesNoAccount(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	for i := 0; i < 20; i++ {
		r := send(h, "POST", "/v1/auth/register", registerBody("A", fmt.Sprintf("a%d@example.com", i), "", "12345678"), "")
		if r.Code != 201 {
			t.Fatalf("registration %d: %d %s", i+1, r.Code, r.Body)
		}
	}
	for _, body := range []string{registerBody("A", "late@example.com", "", "12345678"), `not json`} {
		r := send(h, "POST", "/v1/auth/register", body, "")
		if code, _ := r.errorCode(t); r.Code != 429 || code != "RATE_LIMITED" || r.Header().Get("Retry-After") == "" || r.sessionCookie() != nil {
			t.Fatalf("after the limit: %d %s", r.Code, r.Body)
		}
	}
	if count(t, pool, "users") != 20 {
		t.Fatalf("%d users", count(t, pool, "users"))
	}
	// The sign-in counter is a different one, and so is another address.
	if r := send(h, "POST", "/v1/auth/sign-in", `{}`, ""); r.Code != 400 {
		t.Fatalf("sign-in counter: %d", r.Code)
	}
	if r := send(h, "POST", "/v1/auth/register", registerBody("A", "other@example.com", "", "12345678"), "", "X-Forwarded-For", "203.0.113.9"); r.Code != 201 {
		t.Fatalf("other address: %d", r.Code)
	}
}

func TestTwoRegistrationsOfOneAddressAtOnceMakeOneAccount(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	var wg sync.WaitGroup
	codes := make([]int, 6)
	for i := range codes {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = send(h, "POST", "/v1/auth/register", registerBody("A", "race@example.com", "", "12345678"), "").Code
		}()
	}
	wg.Wait()
	created, taken := 0, 0
	for _, c := range codes {
		switch c {
		case 201:
			created++
		case 409:
			taken++
		}
	}
	if created != 1 || taken != len(codes)-1 || count(t, pool, "users") != 1 || count(t, pool, "sessions") != 1 {
		t.Fatalf("codes %v, %d users, %d sessions", codes, count(t, pool, "users"), count(t, pool, "sessions"))
	}
}

func TestNoRouteListsUsers(t *testing.T) {
	pool := testdb.Pool(t)
	seedUser(t, pool, "owner@example.com", "admin")
	h := Handler(pool)
	admin := send(h, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword, "OWNER"), "").sessionCookie().Value
	for _, path := range []string{"/v1/users", "/v1/users/00000000-0000-0000-0000-000000000000", "/v1/sessions"} {
		for _, cookie := range []string{"", admin} {
			if r := send(h, "GET", path, "", cookie); r.Code != 404 {
				t.Errorf("%s: %d", path, r.Code)
			}
		}
	}
}

func TestRegisterWithTheDatabaseGoneIsUnavailable(t *testing.T) {
	pool := testdb.Pool(t)
	h := Handler(pool)
	pool.Close()
	r := send(h, "POST", "/v1/auth/register", registerBody("A", "a@example.com", "", "12345678"), "")
	if code, _ := r.errorCode(t); r.Code != 503 || code != "UNAVAILABLE" || r.sessionCookie() != nil {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
}
