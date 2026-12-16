package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/testdb"
	"github.com/jackc/pgx/v5/pgxpool"
)

const lotus = "signature-lotus-facial"

// spa is a migrated database, the whole handler, and the rules the cases below
// are written against: every therapist works every day, 09:00 to 21:00.
type spa struct {
	t    *testing.T
	pool *pgxpool.Pool
	h    http.Handler
}

func newSpa(t *testing.T) *spa {
	t.Helper()
	pool := testdb.Pool(t)
	s := &spa{t: t, pool: pool, h: Handler(pool)}
	s.reset()
	return s
}

func (s *spa) exec(sql string, args ...any) {
	s.t.Helper()
	if _, err := s.pool.Exec(context.Background(), sql, args...); err != nil {
		s.t.Fatalf("%s: %v", sql, err)
	}
}

func (s *spa) reset() {
	s.t.Helper()
	s.exec(`UPDATE therapists SET status = 'live', days = ARRAY['mon','tue','wed','thu','fri','sat','sun'],
		days_off = '{}', shift_start = '09:00', shift_end = '21:00'`)
	s.exec(`UPDATE treatments SET status = 'live', minutes_long = 90, price_long = 790000 WHERE id = $1`, lotus)
	s.exec(`UPDATE settings SET auto_confirm = true`)
}

func (s *spa) signIn(email, role string) string {
	s.t.Helper()
	seedUser(s.t, s.pool, email, role)
	door := doorCustomer
	if role == "admin" {
		door = doorOwner
	}
	r := send(s.h, "POST", "/v1/auth/sign-in", signInBody(email, testPassword, door), "")
	c := r.sessionCookie()
	if c == nil {
		s.t.Fatalf("sign-in of %s: %d %s", email, r.Code, r.Body)
	}
	return c.Value
}

func (s *spa) userID(email string) string {
	s.t.Helper()
	var id string
	if err := s.pool.QueryRow(context.Background(), `SELECT id::text FROM users WHERE email = $1`, email).Scan(&id); err != nil {
		s.t.Fatal(err)
	}
	return id
}

func (s *spa) count() int {
	s.t.Helper()
	var n int
	if err := s.pool.QueryRow(context.Background(), `SELECT count(*) FROM bookings`).Scan(&n); err != nil {
		s.t.Fatal(err)
	}
	return n
}

func (s *spa) post(cookie string, body any) reply {
	s.t.Helper()
	b, err := json.Marshal(body)
	if err != nil {
		s.t.Fatal(err)
	}
	return send(s.h, "POST", "/v1/bookings", string(b), cookie)
}

// hold writes a booking straight into the table, as a fixture: a visitor's
// bookings are made by the endpoint, and only a test writes one any other way.
func (s *spa) hold(userEmail, therapist, day, from string, minutes int, status string) {
	s.t.Helper()
	start, err := bizclock.At(day, from)
	if err != nil {
		s.t.Fatal(err)
	}
	end := start.Add(time.Duration(minutes) * time.Minute)
	s.exec(`INSERT INTO bookings (reference, customer, treatment, minutes, therapist, date, start_time, end_time,
			starts_at, ends_at, price, status, user_id, email)
		VALUES ('ST-' || nextval('booking_number_seq')::text, 'Held', $1, $2, $3, ($4::text)::date, ($5::text)::time,
			($6::text)::time, $7, $8, 590000, $9, $10::uuid, $11)`,
		lotus, minutes, therapist, day, from, end.In(bizclock.Zone()).Format("15:04"), start, end, status, s.userID(userEmail), userEmail)
}

func dayIn(n int) string {
	d, _ := time.ParseInLocation(time.DateOnly, bizclock.Today(), bizclock.Zone())
	return d.AddDate(0, 0, n).Format(time.DateOnly)
}

func choice(day, start string, minutes int) map[string]any {
	return map[string]any{
		"treatment": lotus, "minutes": minutes, "therapist": "lan-anh", "date": day, "start": start,
		"customer": "Linh Trần", "phone": "0905 000 000", "note": "Allergic to nuts.",
	}
}

func object(t *testing.T, r reply) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(r.Body.Bytes(), &m); err != nil {
		t.Fatalf("body %q: %v", r.Body.String(), err)
	}
	return m
}

func (r reply) conflict(t *testing.T, want string) {
	t.Helper()
	code, details := r.errorCode(t)
	if r.Code != 409 || code != "CONFLICT" || len(details) != 1 || details[0] != want {
		t.Fatalf("want 409 %s, got %d %s", want, r.Code, r.Body)
	}
}

func TestAGuestIsRefusedAnAdminIsForbiddenAndNothingIsSaved(t *testing.T) {
	s := newSpa(t)
	body := choice(dayIn(3), "14:00", 60)
	if r := s.post("", body); r.Code != 401 {
		t.Fatalf("guest: %d %s", r.Code, r.Body)
	}
	admin := s.signIn("owner@example.com", "admin")
	r := s.post(admin, body)
	if code, _ := r.errorCode(t); r.Code != 403 || code != "PERMISSION_DENIED" {
		t.Fatalf("admin: %d %s", r.Code, r.Body)
	}
	if n := s.count(); n != 0 {
		t.Fatalf("%d bookings saved", n)
	}
}

func TestACustomersBookingIsTheServersOwnWork(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	day := dayIn(3)
	body := choice(day, "14:00", 60)
	for k, v := range map[string]any{
		"id": "bk-1", "reference": "ST-1", "status": "completed", "price": 1, "email": "other@example.com",
		"end": "23:00", "placed_at": "2001-01-01T00:00:00+07:00", "updated_at": "2001-01-01T00:00:00+07:00", "_source": "assumed",
	} {
		body[k] = v
	}
	r := s.post(linh, body)
	if r.Code != 201 {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
	if ct := r.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" {
		t.Fatalf("content type %q", ct)
	}
	if loc := r.Header().Get("Location"); loc != "/v1/bookings/bk-1001" {
		t.Fatalf("location %q", loc)
	}
	if r.Header().Get("Cache-Control") != "no-store" || r.Header().Get("X-Request-Id") != "test-request" {
		t.Fatalf("headers %v", r.Header())
	}
	got := object(t, r)
	want := map[string]any{
		"id": "bk-1001", "reference": "ST-1001", "customer": "Linh Trần", "email": "linh@example.com", "phone": "0905 000 000",
		"note": "Allergic to nuts.", "treatment": lotus, "minutes": float64(60), "therapist": "lan-anh", "date": day,
		"start": "14:00", "end": "15:00", "price": float64(590000), "status": "confirmed", "_source": "owner",
	}
	for k, v := range want {
		if got[k] != v {
			t.Errorf("%s = %v, want %v", k, got[k], v)
		}
	}
	for _, k := range []string{"user_id", "starts_at", "ends_at", "position"} {
		if _, ok := got[k]; ok {
			t.Errorf("%s is in the answer", k)
		}
	}
	placed, err := time.Parse(time.RFC3339, got["placed_at"].(string))
	if err != nil || time.Since(placed) > time.Minute || got["placed_at"] != got["updated_at"] {
		t.Fatalf("placed_at %v updated_at %v", got["placed_at"], got["updated_at"])
	}

	// A 90-minute booking is priced for its length, and numbered after the first.
	second := s.post(linh, choice(day, "16:00", 90))
	if second.Code != 201 {
		t.Fatalf("%d %s", second.Code, second.Body)
	}
	if m := object(t, second); m["price"] != float64(790000) || m["end"] != "17:30" || m["reference"] != "ST-1002" {
		t.Fatalf("second: %v", m)
	}
}

func TestABookingWaitsForTheOwnerWhenTheSpaDoesNotConfirmAtOnce(t *testing.T) {
	s := newSpa(t)
	s.exec(`UPDATE settings SET auto_confirm = false`)
	r := s.post(s.signIn("linh@example.com", "customer"), choice(dayIn(3), "14:00", 60))
	if r.Code != 201 || object(t, r)["status"] != "pending" {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
}

func TestEveryFieldThatBreaksARuleIsNamedAndNothingIsSaved(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	day := dayIn(3)
	with := func(k string, v any) map[string]any {
		b := choice(day, "14:00", 60)
		b[k] = v
		return b
	}
	cases := []struct {
		name  string
		body  map[string]any
		field string
		code  string
	}{
		{"no treatment", with("treatment", ""), "treatment", "REQUIRED"},
		{"unknown treatment", with("treatment", "nope"), "treatment", "UNKNOWN_REFERENCE"},
		{"no length", with("minutes", 0), "minutes", "REQUIRED"},
		{"length 75", with("minutes", 75), "minutes", "NOT_ONE_OF"},
		{"unknown therapist", with("therapist", "nope"), "therapist", "UNKNOWN_REFERENCE"},
		{"not a day", with("date", "2026-02-30"), "date", "INVALID_FORMAT"},
		{"not a time", with("start", "25:00"), "start", "INVALID_FORMAT"},
		{"no name", with("customer", "  "), "customer", "REQUIRED"},
		{"name of 81", with("customer", strings.Repeat("a", 81)), "customer", "TOO_LONG"},
		{"no phone", with("phone", ""), "phone", "REQUIRED"},
		{"phone of 31", with("phone", strings.Repeat("1", 31)), "phone", "TOO_LONG"},
		{"note of 301", with("note", strings.Repeat("n", 301)), "note", "TOO_LONG"},
	}
	for _, c := range cases {
		r := s.post(linh, c.body)
		code, details := r.errorCode(t)
		if r.Code != 422 || code != "VALIDATION_FAILED" || len(details) != 1 || details[0] != c.code || !strings.Contains(r.Body.String(), `"field":"`+c.field+`"`) {
			t.Errorf("%s: %d %s", c.name, r.Code, r.Body)
		}
	}
	s.exec(`UPDATE treatments SET status = 'draft' WHERE id = $1`, lotus)
	r := s.post(linh, choice(day, "14:00", 60))
	if _, details := r.errorCode(t); r.Code != 422 || len(details) != 1 || details[0] != "TREATMENT_NOT_BOOKABLE" {
		t.Errorf("draft treatment: %d %s", r.Code, r.Body)
	}
	if n := s.count(); n != 0 {
		t.Fatalf("%d bookings saved by refusals", n)
	}
	s.reset()
	if r := s.post(linh, with("note", strings.Repeat("n", 300))); r.Code != 201 {
		t.Fatalf("a note of 300: %d %s", r.Code, r.Body)
	}
}

func TestEveryFailingFieldIsListedTogether(t *testing.T) {
	s := newSpa(t)
	r := s.post(s.signIn("linh@example.com", "customer"), map[string]any{"minutes": 75, "date": "x"})
	_, details := r.errorCode(t)
	if r.Code != 422 || strings.Join(details, ",") != "REQUIRED,NOT_ONE_OF,REQUIRED,INVALID_FORMAT,REQUIRED,REQUIRED,REQUIRED" {
		t.Fatalf("%d %v", r.Code, details)
	}
}

func TestTheBodyIsHeldToTheContract(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	for name, body := range map[string]string{
		"unknown field": `{"treatment":"x","extra":1}`,
		"wrong type":    `{"treatment":"x","minutes":"60"}`,
		"not an object": `[1]`,
		"not json":      `nope`,
		"two values":    `{} {}`,
	} {
		r := send(s.h, "POST", "/v1/bookings", body, linh)
		if code, _ := r.errorCode(t); r.Code != 400 || code != "MALFORMED_REQUEST" {
			t.Errorf("%s: %d %s", name, r.Code, r.Body)
		}
	}
	if r := send(s.h, "POST", "/v1/bookings", `{"treatment":"x","extra":1}`, linh); !strings.Contains(r.Body.String(), `"code":"UNKNOWN_FIELD"`) {
		t.Errorf("the unknown field is not named: %s", r.Body)
	}
	if r := send(s.h, "POST", "/v1/bookings", `{}`, linh, "Content-Type", "text/plain"); r.Code != 400 {
		t.Errorf("wrong content type: %d", r.Code)
	}
	if s.count() != 0 {
		t.Fatal("a malformed request saved a booking")
	}
}

func TestEachChoiceRuleIsAnAnswerAndSavesNothing(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	s.signIn("held@example.com", "customer")
	day := dayIn(3)
	cases := []struct {
		code  string
		setup string
		body  map[string]any
	}{
		{"LENGTH_NOT_OFFERED", `UPDATE treatments SET minutes_long = 0, price_long = 0`, choice(day, "14:00", 90)},
		{"THERAPIST_UNQUALIFIED", ``, func() map[string]any { b := choice(day, "14:00", 60); b["therapist"] = "quoc-bao"; return b }()},
		{"THERAPIST_AWAY", `UPDATE therapists SET status = 'away'`, choice(day, "14:00", 60)},
		{"NOT_WORKING_DAY", `UPDATE therapists SET days = '{}'`, choice(day, "14:00", 60)},
		{"DAY_OFF", `UPDATE therapists SET days_off = ARRAY['` + day + `']`, choice(day, "14:00", 60)},
		{"TOO_SOON", ``, choice(dayIn(-1), "14:00", 60)},
		{"TOO_FAR", ``, choice(dayIn(31), "14:00", 60)},
		{"OUTSIDE_HOURS", ``, choice(day, "21:30", 60)},
		{"OUTSIDE_HOURS", ``, choice(day, "08:30", 60)},
		{"OUTSIDE_SHIFT", `UPDATE therapists SET shift_end = '17:00'`, choice(day, "16:00", 90)},
		{"NOT_A_START_TIME", ``, choice(day, "15:10", 60)},
		{"TIME_TAKEN", ``, choice(day, "15:00", 60)},
		{"TIME_TAKEN", ``, choice(day, "13:00", 60)},
		{"TIME_TAKEN", ``, choice(day, "14:00", 60)},
	}
	for _, c := range cases {
		s.reset()
		s.exec(`DELETE FROM bookings`)
		s.hold("held@example.com", "lan-anh", day, "14:00", 60, "confirmed")
		if c.setup != "" {
			s.exec(c.setup)
		}
		r := s.post(linh, c.body)
		r.conflict(t, c.code)
		if n := s.count(); n != 1 {
			t.Fatalf("%s: %d bookings, want only the held one", c.code, n)
		}
	}

	// The same held hour: the edges of the gap are on the right side of it.
	s.reset()
	s.exec(`DELETE FROM bookings`)
	s.hold("held@example.com", "lan-anh", day, "14:00", 60, "confirmed")
	for _, start := range []string{"15:30", "12:30"} {
		if r := s.post(linh, choice(day, start, 60)); r.Code != 201 {
			t.Errorf("%s beside a held hour: %d %s", start, r.Code, r.Body)
		}
	}
	// A cancelled booking frees its time at once.
	s.exec(`UPDATE bookings SET status = 'cancelled' WHERE customer = 'Held'`)
	if r := s.post(linh, choice(day, "14:00", 60)); r.Code != 201 {
		t.Errorf("a time held by a cancelled booking: %d %s", r.Code, r.Body)
	}
	// Ending exactly at closing, and a day exactly days-ahead away, are accepted.
	if r := s.post(linh, choice(dayIn(4), "20:00", 60)); r.Code != 201 {
		t.Errorf("ending at closing: %d %s", r.Code, r.Body)
	}
	if r := s.post(linh, choice(dayIn(30), "12:00", 60)); r.Code != 201 {
		t.Errorf("exactly days-ahead away: %d %s", r.Code, r.Body)
	}
	s.exec(`UPDATE therapists SET shift_end = '17:00'`)
	if r := s.post(linh, choice(dayIn(5), "15:30", 90)); r.Code != 201 {
		t.Errorf("ending at the shift end: %d %s", r.Code, r.Body)
	}
}

func TestTheTwentyFirstBookingOfAnHourIsRefusedBeforeItsBodyIsRead(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	for i := 0; i < 20; i++ {
		s.hold("linh@example.com", "lan-anh", dayIn(10), "09:00", 60, "cancelled")
	}
	for _, body := range []string{"", `nope`} {
		var r reply
		if body == "" {
			b, _ := json.Marshal(choice(dayIn(3), "14:00", 60))
			r = send(s.h, "POST", "/v1/bookings", string(b), linh)
		} else {
			r = send(s.h, "POST", "/v1/bookings", body, linh)
		}
		code, _ := r.errorCode(t)
		wait, err := strconv.Atoi(r.Header().Get("Retry-After"))
		if r.Code != 429 || code != "RATE_LIMITED" || err != nil || wait < 1 || wait > 3600 {
			t.Fatalf("%q: %d %s retry-after %q", body, r.Code, r.Body, r.Header().Get("Retry-After"))
		}
	}
	if n := s.count(); n != 20 {
		t.Fatalf("%d bookings", n)
	}
	// Somebody else's allowance is their own.
	other := s.signIn("other@example.com", "customer")
	if r := s.post(other, choice(dayIn(3), "14:00", 60)); r.Code != 201 {
		t.Fatalf("another customer: %d %s", r.Code, r.Body)
	}
}

// race sends two bookings at one moment, from two customers, and answers the codes.
func (s *spa) race(a, b string, dayA, dayB, startA, startB string) [2]reply {
	s.t.Helper()
	var out [2]reply
	var ready, done sync.WaitGroup
	gate := make(chan struct{})
	for i, who := range []struct{ cookie, day, start string }{{a, dayA, startA}, {b, dayB, startB}} {
		ready.Add(1)
		done.Add(1)
		go func() {
			defer done.Done()
			bytes, _ := json.Marshal(choice(who.day, who.start, 60))
			ready.Done()
			<-gate
			out[i] = send(s.h, "POST", "/v1/bookings", string(bytes), who.cookie)
		}()
	}
	ready.Wait()
	close(gate)
	done.Wait()
	return out
}

func TestTwoRequestsForOneTimeLeaveExactlyOneBooking(t *testing.T) {
	s := newSpa(t)
	a := s.signIn("a@example.com", "customer")
	b := s.signIn("b@example.com", "customer")
	rounds := []struct{ name, startA, startB string }{
		{"the same start", "14:00", "14:00"},
		{"overlapping starts", "14:00", "14:30"},
		{"starts inside each other's gap", "14:00", "15:00"},
	}
	for i, round := range rounds {
		day := dayIn(3 + i)
		got := s.race(a, b, day, day, round.startA, round.startB)
		created, taken := 0, 0
		for _, r := range got {
			switch r.Code {
			case 201:
				created++
			case 409:
				r.conflict(t, "TIME_TAKEN")
				taken++
			default:
				t.Fatalf("%s: %d %s", round.name, r.Code, r.Body)
			}
		}
		if created != 1 || taken != 1 {
			t.Fatalf("%s: %d created, %d refused", round.name, created, taken)
		}
	}
	if n := s.count(); n != len(rounds) {
		t.Fatalf("%d bookings, want %d", n, len(rounds))
	}
}

func TestTheLockAloneHoldsWhenTheConstraintIsGone(t *testing.T) {
	s := newSpa(t)
	s.exec(`ALTER TABLE bookings DROP CONSTRAINT IF EXISTS ex_bookings_therapist_no_overlap`)
	a := s.signIn("a@example.com", "customer")
	b := s.signIn("b@example.com", "customer")
	for i := 0; i < 3; i++ {
		day := dayIn(3 + i)
		got := s.race(a, b, day, day, "14:00", "14:00")
		if got[0].Code+got[1].Code != 201+409 {
			t.Fatalf("round %d: %d and %d", i, got[0].Code, got[1].Code)
		}
	}
	if n := s.count(); n != 3 {
		t.Fatalf("%d bookings, want 3", n)
	}
}

func TestOneCustomersTwoTabsAreSerialised(t *testing.T) {
	s := newSpa(t)
	a := s.signIn("a@example.com", "customer")
	day := dayIn(3)
	got := s.race(a, a, day, day, "14:00", "14:00")
	if got[0].Code+got[1].Code != 201+409 || s.count() != 1 {
		t.Fatalf("%d and %d, %d bookings", got[0].Code, got[1].Code, s.count())
	}
}

func TestTheDatabaseGoneIsUnavailableNotAnInternalError(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	s.pool.Close()
	if r := send(s.h, "GET", "/v1/availability?minutes=60&days=1", "", ""); r.Code != 503 {
		t.Errorf("availability: %d %s", r.Code, r.Body)
	}
	if r := s.post(linh, choice(dayIn(3), "14:00", 60)); r.Code != 503 {
		t.Errorf("booking: %d %s", r.Code, r.Body)
	}
}

func atOnce(fns ...func()) {
	var wg sync.WaitGroup
	for _, f := range fns {
		wg.Add(1)
		go func() {
			defer wg.Done()
			f()
		}()
	}
	wg.Wait()
}

var _ = fmt.Sprintf
