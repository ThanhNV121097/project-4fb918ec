package server

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
)

// held makes a booking of a customer as a fixture and answers its id.
func (s *spa) held(email, day, from string, minutes int, status string) string {
	s.t.Helper()
	s.hold(email, "lan-anh", day, from, minutes, status)
	var id string
	if err := s.pool.QueryRow(context.Background(), `SELECT id FROM bookings ORDER BY length(id) DESC, id DESC LIMIT 1`).Scan(&id); err != nil {
		s.t.Fatal(err)
	}
	return id
}

func (s *spa) cancel(cookie, id string) reply {
	return send(s.h, "POST", "/v1/bookings/"+id+"/cancel", "", cookie)
}

func (s *spa) statusOf(id string) string {
	s.t.Helper()
	var status string
	if err := s.pool.QueryRow(context.Background(), `SELECT status FROM bookings WHERE id = $1`, id).Scan(&status); err != nil {
		s.t.Fatal(err)
	}
	return status
}

// rest is every column of a booking but the two a cancel may change.
func (s *spa) rest(id string) string {
	s.t.Helper()
	var out string
	if err := s.pool.QueryRow(context.Background(), `SELECT (to_jsonb(b) - 'status' - 'updated_at')::text FROM bookings b WHERE id = $1`, id).Scan(&out); err != nil {
		s.t.Fatal(err)
	}
	return out
}

type page struct {
	Items []map[string]any `json:"items"`
	Total int              `json:"total"`
	Page  int              `json:"page"`
	Limit int              `json:"limit"`
}

func (r reply) page(t *testing.T) page {
	t.Helper()
	var p page
	if err := json.Unmarshal(r.Body.Bytes(), &p); err != nil {
		t.Fatalf("body %q: %v", r.Body.String(), err)
	}
	return p
}

func ids(p page) []string {
	out := make([]string, len(p.Items))
	for i, it := range p.Items {
		out[i], _ = it["id"].(string)
	}
	return out
}

func sameSet(got, want []string) bool {
	if len(got) != len(want) {
		return false
	}
	seen := map[string]bool{}
	for _, g := range got {
		seen[g] = true
	}
	for _, w := range want {
		if !seen[w] {
			return false
		}
	}
	return true
}

func TestCancelNeedsACustomerSession(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	admin := s.signIn("owner@example.com", "admin")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")

	for _, target := range []string{id, "bk-9999"} {
		r := s.cancel("", target)
		if code, _ := r.errorCode(t); r.Code != 401 || code != "UNAUTHENTICATED" {
			t.Errorf("guest on %s: %d %s", target, r.Code, r.Body)
		}
		r = s.cancel(admin, target)
		if code, _ := r.errorCode(t); r.Code != 403 || code != "PERMISSION_DENIED" {
			t.Errorf("admin on %s: %d %s", target, r.Code, r.Body)
		}
	}
	if got := s.statusOf(id); got != "confirmed" {
		t.Fatalf("status %s", got)
	}
	if r := s.cancel(linh, id); r.Code != 200 {
		t.Fatalf("the owner of the booking: %d %s", r.Code, r.Body)
	}
}

func TestSomebodyElsesBookingAndAnUnknownOneAnswerAlike(t *testing.T) {
	s := newSpa(t)
	s.signIn("linh@example.com", "customer")
	minh := s.signIn("minh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")

	other := s.cancel(minh, id)
	unknown := s.cancel(minh, "bk-9999")
	if code, _ := other.errorCode(t); other.Code != 404 || code != "NOT_FOUND" {
		t.Fatalf("another's: %d %s", other.Code, other.Body)
	}
	if unknown.Code != 404 || unknown.Body.String() != other.Body.String() {
		t.Fatalf("unknown %d %s differs from %s", unknown.Code, unknown.Body, other.Body)
	}
	// A body or a query on someone else's booking changes nothing about the answer.
	withBody := send(s.h, "POST", "/v1/bookings/"+id+"/cancel", `{}`, minh)
	if withBody.Code != 404 || withBody.Body.String() != other.Body.String() {
		t.Fatalf("with a body: %d %s", withBody.Code, withBody.Body)
	}
	if got := s.statusOf(id); got != "confirmed" {
		t.Fatalf("status %s", got)
	}
}

func TestCancelTakesNoBodyAndNoQueryAndChangesNothingWhenRefused(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")
	before := s.rest(id)
	for name, body := range map[string]string{"an object": `{"status":"confirmed"}`, "an empty object": `{}`, "null": `null`} {
		r := send(s.h, "POST", "/v1/bookings/"+id+"/cancel", body, linh)
		if code, _ := r.errorCode(t); r.Code != 400 || code != "MALFORMED_REQUEST" {
			t.Errorf("%s: %d %s", name, r.Code, r.Body)
		}
	}
	r := send(s.h, "POST", "/v1/bookings/"+id+"/cancel?force=1", "", linh)
	if code, details := r.errorCode(t); r.Code != 400 || code != "MALFORMED_REQUEST" || len(details) != 1 || details[0] != "UNKNOWN_FIELD" {
		t.Errorf("query: %d %s", r.Code, r.Body)
	}
	if got := s.statusOf(id); got != "confirmed" || s.rest(id) != before {
		t.Fatalf("a refused request changed the booking: %s", got)
	}
}

func TestCancelChangesOnlyTheStatusAndTheUpdateTime(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")
	s.exec(`UPDATE bookings SET updated_at = '2020-01-01T00:00:00Z' WHERE id = $1`, id)
	before := s.rest(id)
	kept := object(t, send(s.h, "GET", "/v1/bookings/"+id, "", linh))

	r := s.cancel(linh, id)
	if r.Code != 200 {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
	if ct := r.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" {
		t.Errorf("content type %q", ct)
	}
	if r.Header().Get("Cache-Control") != "no-store" || r.Header().Get("X-Request-Id") != "test-request" {
		t.Errorf("headers %v", r.Header())
	}
	got := object(t, r)
	if got["status"] != "cancelled" {
		t.Fatalf("status %v", got["status"])
	}
	stamp, err := time.Parse(time.RFC3339, got["updated_at"].(string))
	if err != nil || time.Since(stamp) > time.Minute || !strings.HasSuffix(got["updated_at"].(string), "+07:00") {
		t.Fatalf("updated_at %v", got["updated_at"])
	}
	for k, v := range kept {
		if k == "status" || k == "updated_at" {
			continue
		}
		if got[k] != v {
			t.Errorf("%s changed from %v to %v", k, v, got[k])
		}
	}
	if _, ok := got["user_id"]; ok {
		t.Error("user_id is in the answer")
	}
	if s.rest(id) != before {
		t.Fatal("a column other than status and updated_at changed")
	}
	again := object(t, send(s.h, "GET", "/v1/bookings/"+id, "", linh))
	if again["status"] != "cancelled" || again["updated_at"] != got["updated_at"] {
		t.Fatalf("read back %v", again)
	}
}

func TestAnythingButWaitingOrConfirmedIsNotLive(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	for i, status := range []string{"cancelled", "completed", "no_show"} {
		id := s.held("linh@example.com", dayIn(3+i), "14:00", 60, status)
		s.exec(`UPDATE bookings SET updated_at = '2020-01-01T00:00:00Z' WHERE id = $1`, id)
		r := s.cancel(linh, id)
		code, details := r.errorCode(t)
		if r.Code != 409 || code != "CONFLICT" || len(details) != 1 || details[0] != "NOT_LIVE" {
			t.Errorf("%s: %d %s", status, r.Code, r.Body)
		}
		var stamp string
		if err := s.pool.QueryRow(context.Background(), `SELECT to_char(updated_at AT TIME ZONE 'UTC', 'YYYY')  FROM bookings WHERE id = $1`, id).Scan(&stamp); err != nil {
			t.Fatal(err)
		}
		if s.statusOf(id) != status || stamp != "2020" {
			t.Errorf("%s was changed", status)
		}
	}
	// A booking that is over and was never closed is refused for its time, not its status.
	past := s.held("linh@example.com", dayIn(-2), "14:00", 60, "pending")
	if _, details := s.cancel(linh, past).errorCode(t); len(details) != 1 || details[0] != "CUTOFF_PASSED" {
		t.Errorf("a waiting booking in the past: %v", details)
	}
}

func TestTheCutOffIsReadAtEachRequest(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")
	waiting := s.held("linh@example.com", dayIn(4), "14:00", 60, "pending")

	s.exec(`UPDATE settings SET cancel_hours = 400`)
	r := s.cancel(linh, id)
	code, details := r.errorCode(t)
	if r.Code != 409 || code != "CONFLICT" || len(details) != 1 || details[0] != "CUTOFF_PASSED" {
		t.Fatalf("beyond the cut-off: %d %s", r.Code, r.Body)
	}
	if s.statusOf(id) != "confirmed" {
		t.Fatal("a refused cancel changed the booking")
	}
	// The owner lowers it: the very next request, on the same handler, is let through.
	s.exec(`UPDATE settings SET cancel_hours = 24`)
	if r := s.cancel(linh, id); r.Code != 200 {
		t.Fatalf("inside the allowed time: %d %s", r.Code, r.Body)
	}
	if r := s.cancel(linh, waiting); r.Code != 200 || object(t, r)["status"] != "cancelled" {
		t.Fatalf("a waiting booking: %d %s", r.Code, r.Body)
	}
}

func TestASecondCancelIsRefusedAndKeepsTheFirstUpdateTime(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")
	first := s.cancel(linh, id)
	if first.Code != 200 {
		t.Fatalf("%d %s", first.Code, first.Body)
	}
	second := s.cancel(linh, id)
	_, details := second.errorCode(t)
	if second.Code != 409 || len(details) != 1 || details[0] != "NOT_LIVE" {
		t.Fatalf("%d %s", second.Code, second.Body)
	}
	if got := object(t, send(s.h, "GET", "/v1/bookings/"+id, "", linh)); got["updated_at"] != object(t, first)["updated_at"] {
		t.Fatalf("updated_at moved: %v", got["updated_at"])
	}
}

func TestTwoCancelsAtOnceLeaveOneAnswerOfEach(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	for round := 0; round < 3; round++ {
		id := s.held("linh@example.com", dayIn(3+round), "14:00", 60, "confirmed")
		var out [2]reply
		var ready, done sync.WaitGroup
		gate := make(chan struct{})
		for i := range out {
			ready.Add(1)
			done.Add(1)
			go func() {
				defer done.Done()
				ready.Done()
				<-gate
				out[i] = s.cancel(linh, id)
			}()
		}
		ready.Wait()
		close(gate)
		done.Wait()
		if out[0].Code+out[1].Code != 200+409 {
			t.Fatalf("round %d: %d %s and %d %s", round, out[0].Code, out[0].Body, out[1].Code, out[1].Body)
		}
		for _, r := range out {
			if r.Code == 409 {
				if _, details := r.errorCode(t); len(details) != 1 || details[0] != "NOT_LIVE" {
					t.Fatalf("the loser: %s", r.Body)
				}
			}
		}
	}
}

func TestACancelledTimeIsFreeAtOnceAndCanBeBookedAgain(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	dan := s.signIn("dan@example.com", "customer")
	day := dayIn(3)
	id := s.held("linh@example.com", day, "14:00", 60, "confirmed")

	free := func() bool {
		r := send(s.h, "GET", "/v1/availability?minutes=60&days=1&from="+day+"&treatment="+lotus+"&therapist=lan-anh", "", "")
		if r.Code != 200 {
			t.Fatalf("availability: %d %s", r.Code, r.Body)
		}
		var a struct {
			Therapists []struct {
				Days []struct {
					Times []struct {
						Start  string `json:"start"`
						IsFree bool   `json:"is_free"`
					} `json:"times"`
				} `json:"days"`
			} `json:"therapists"`
		}
		if err := json.Unmarshal(r.Body.Bytes(), &a); err != nil {
			t.Fatal(err)
		}
		for _, th := range a.Therapists {
			for _, d := range th.Days {
				for _, tm := range d.Times {
					if tm.Start == "14:00" {
						return tm.IsFree
					}
				}
			}
		}
		t.Fatal("14:00 is not listed")
		return false
	}
	if free() {
		t.Fatal("a confirmed booking's time is free")
	}
	if r := s.post(dan, choice(day, "14:00", 60)); r.Code != 409 {
		t.Fatalf("before the cancel: %d %s", r.Code, r.Body)
	}
	if r := s.cancel(linh, id); r.Code != 200 {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
	if !free() {
		t.Fatal("the time is not free after the cancel")
	}
	if r := s.post(dan, choice(day, "14:00", 60)); r.Code != 201 {
		t.Fatalf("after the cancel: %d %s", r.Code, r.Body)
	}
}

func TestACustomerReadsOnlyTheirOwnBookings(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	minh := s.signIn("minh@example.com", "customer")
	a := s.held("linh@example.com", dayIn(3), "10:00", 60, "confirmed")
	b := s.held("linh@example.com", dayIn(-3), "10:00", 60, "completed")
	m := s.held("minh@example.com", dayIn(3), "12:00", 60, "confirmed")
	minhID := s.userID("minh@example.com")

	list := send(s.h, "GET", "/v1/bookings", "", linh)
	if list.Code != 200 {
		t.Fatalf("%d %s", list.Code, list.Body)
	}
	if ct := list.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" || list.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("headers %v", list.Header())
	}
	if p := list.page(t); !sameSet(ids(p), []string{a, b}) || p.Total != 2 || p.Page != 1 || p.Limit != 12 {
		t.Fatalf("list %s", list.Body)
	}
	for _, q := range []string{"?email=minh@example.com", "?q=minh", "?sort=-date&page=1&limit=100"} {
		r := send(s.h, "GET", "/v1/bookings"+q, "", linh)
		if r.Code != 200 || sameSet(ids(r.page(t)), []string{m}) || strings.Contains(r.Body.String(), m) || strings.Contains(r.Body.String(), "minh@example.com") {
			t.Errorf("%s: %d %s", q, r.Code, r.Body)
		}
	}
	// A filter only narrows the caller's own rows.
	r := send(s.h, "GET", "/v1/bookings?customer=Nobody", "", linh)
	if p := r.page(t); r.Code != 200 || len(p.Items) != 0 || p.Total != 0 {
		t.Errorf("customer filter: %d %s", r.Code, r.Body)
	}
	r = send(s.h, "GET", "/v1/bookings?user_id="+minhID, "", linh)
	if _, details := r.errorCode(t); r.Code != 422 || len(details) != 1 || details[0] != "UNKNOWN_FIELD" || strings.Contains(r.Body.String(), "minh@example.com") {
		t.Errorf("user_id: %d %s", r.Code, r.Body)
	}
	r = send(s.h, "GET", "/v1/bookings?nonsense=1", "", linh)
	if _, details := r.errorCode(t); r.Code != 422 || len(details) != 1 || details[0] != "UNKNOWN_FIELD" {
		t.Errorf("nonsense: %d %s", r.Code, r.Body)
	}
	if r := send(s.h, "GET", "/v1/bookings", "", ""); r.Code != 401 {
		t.Errorf("guest: %d %s", r.Code, r.Body)
	}

	// By id: one's own, and the same 404 for another's and for none.
	own := send(s.h, "GET", "/v1/bookings/"+a, "", linh)
	if got := object(t, own); own.Code != 200 || got["id"] != a || got["status"] != "confirmed" || strings.Contains(own.Body.String(), "user_id") {
		t.Fatalf("own: %d %s", own.Code, own.Body)
	}
	other := send(s.h, "GET", "/v1/bookings/"+m, "", linh)
	unknown := send(s.h, "GET", "/v1/bookings/bk-9999", "", linh)
	if code, _ := other.errorCode(t); other.Code != 404 || code != "NOT_FOUND" || unknown.Code != 404 || unknown.Body.String() != other.Body.String() {
		t.Fatalf("another's %d %s, unknown %d %s", other.Code, other.Body, unknown.Code, unknown.Body)
	}
	if r := send(s.h, "GET", "/v1/bookings/"+a, "", minh); r.Code != 404 {
		t.Fatalf("the other way round: %d", r.Code)
	}
}

func TestAllOfOneCustomersBookingsAreReachableByPaging(t *testing.T) {
	s := newSpa(t)
	erin := s.signIn("erin@example.com", "customer")
	s.signIn("other@example.com", "customer")
	s.exec(`WITH s AS (SELECT g, nextval('booking_number_seq') AS n FROM generate_series(1, 130) g)
		INSERT INTO bookings (id, reference, customer, treatment, minutes, therapist, date, start_time, end_time,
			starts_at, ends_at, price, status, user_id, email)
		SELECT 'bk-' || n::text, 'ST-' || n::text, 'Held', $1::text, 60, 'lan-anh', (DATE '2026-01-01' + g), TIME '10:00', TIME '11:00',
			((DATE '2026-01-01' + g)::timestamp + TIME '10:00') AT TIME ZONE $2::text,
			((DATE '2026-01-01' + g)::timestamp + TIME '11:00') AT TIME ZONE $2::text, 590000, 'completed', $3::uuid, 'erin@example.com'
		FROM s`, lotus, bizclock.Name(), s.userID("erin@example.com"))
	s.hold("other@example.com", "lan-anh", dayIn(3), "10:00", 60, "confirmed")

	seen := map[string]bool{}
	for n, want := range map[int]int{1: 100, 2: 30} {
		r := send(s.h, "GET", "/v1/bookings?sort=-date&limit=100&page="+string(rune('0'+n)), "", erin)
		p := r.page(t)
		if r.Code != 200 || len(p.Items) != want || p.Total != 130 || p.Limit != 100 || p.Page != n {
			t.Fatalf("page %d: %d items of %d, limit %d", n, len(p.Items), p.Total, p.Limit)
		}
		for _, id := range ids(p) {
			if seen[id] {
				t.Fatalf("%s twice", id)
			}
			seen[id] = true
		}
	}
	if len(seen) != 130 {
		t.Fatalf("%d distinct bookings", len(seen))
	}
	if p := send(s.h, "GET", "/v1/bookings?limit=500", "", erin).page(t); p.Limit != 100 || len(p.Items) != 100 {
		t.Fatalf("limit %d", p.Limit)
	}
}

func TestACustomerCannotChangeOrDeleteABooking(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")
	before := s.rest(id)
	for name, r := range map[string]reply{
		"put":    send(s.h, "PUT", "/v1/bookings/"+id, `{"status":"cancelled"}`, linh),
		"delete": send(s.h, "DELETE", "/v1/bookings/"+id, "", linh),
	} {
		if code, _ := r.errorCode(t); r.Code != 403 || code != "PERMISSION_DENIED" {
			t.Errorf("%s: %d %s", name, r.Code, r.Body)
		}
	}
	if r := send(s.h, "PUT", "/v1/bookings/"+id, `{"status":"cancelled"}`, ""); r.Code != 401 {
		t.Errorf("guest put: %d", r.Code)
	}
	if s.statusOf(id) != "confirmed" || s.rest(id) != before {
		t.Fatal("the booking changed")
	}
}

func TestCancelWithTheDatabaseGoneIsUnavailable(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")
	s.pool.Close()
	r := s.cancel(linh, id)
	if code, _ := r.errorCode(t); r.Code != http.StatusServiceUnavailable || code != "UNAVAILABLE" {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
}
