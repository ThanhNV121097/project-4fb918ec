package server

import (
	"context"
	"testing"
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
	r := s.cancel(linh, id)
	if r.Code != 200 || object(t, r)["status"] != "cancelled" {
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
	if unknown.Code != 404 {
		t.Fatalf("unknown: %d %s", unknown.Code, unknown.Body)
	}
	if got := s.statusOf(id); got != "confirmed" {
		t.Fatalf("status %s", got)
	}
}

func TestCancelTakesNoBodyAndNoQuery(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	id := s.held("linh@example.com", dayIn(3), "14:00", 60, "confirmed")
	for name, body := range map[string]string{"an object": `{"status":"confirmed"}`, "an empty object": `{}`} {
		r := send(s.h, "POST", "/v1/bookings/"+id+"/cancel", body, linh)
		if code, _ := r.errorCode(t); r.Code != 400 || code != "MALFORMED_REQUEST" {
			t.Errorf("%s: %d %s", name, r.Code, r.Body)
		}
	}
	r := send(s.h, "POST", "/v1/bookings/"+id+"/cancel?force=1", "", linh)
	if code, details := r.errorCode(t); r.Code != 400 || code != "MALFORMED_REQUEST" || len(details) != 1 || details[0] != "UNKNOWN_FIELD" {
		t.Errorf("query: %d %s", r.Code, r.Body)
	}
	if got := s.statusOf(id); got != "confirmed" {
		t.Fatalf("a refused request changed the booking: %s", got)
	}
}

func TestAnythingButWaitingOrConfirmedIsNotLiveAndTheCutOffIsReadEachTime(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	for i, status := range []string{"cancelled", "completed", "no_show"} {
		id := s.held("linh@example.com", dayIn(3+i), "14:00", 60, status)
		r := s.cancel(linh, id)
		if r.Code != 409 {
			t.Fatalf("%s: %d %s", status, r.Code, r.Body)
		}
		r.conflict(t, "NOT_LIVE")
		if s.statusOf(id) != status {
			t.Errorf("%s was changed", status)
		}
	}
	id := s.held("linh@example.com", dayIn(1), "14:00", 60, "confirmed")
	s.exec(`UPDATE settings SET cancel_hours = 100000`)
	s.cancel(linh, id).conflict(t, "CUTOFF_PASSED")
	s.exec(`UPDATE settings SET cancel_hours = 4`)
	if r := s.cancel(linh, id); r.Code != 200 {
		t.Fatalf("after the cut-off was lowered: %d %s", r.Code, r.Body)
	}
	s.cancel(linh, id).conflict(t, "NOT_LIVE")
}
