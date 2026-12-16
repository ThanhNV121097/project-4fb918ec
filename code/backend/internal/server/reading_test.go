package server

import (
	"strings"
	"testing"
)

func TestABookingIsReadByItsCustomerAndTheOwnerAndNobodyElse(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	mai := s.signIn("mai@example.com", "customer")
	admin := s.signIn("owner@example.com", "admin")
	if r := s.post(linh, choice(dayIn(3), "14:00", 60)); r.Code != 201 {
		t.Fatalf("%d %s", r.Code, r.Body)
	}

	mine := send(s.h, "GET", "/v1/bookings/bk-1001", "", linh)
	if m := object(t, mine); mine.Code != 200 || m["email"] != "linh@example.com" || m["reference"] != "ST-1001" || m["end"] != "15:00" || m["customer"] != "Linh Trần" {
		t.Fatalf("own: %d %s", mine.Code, mine.Body)
	}
	if _, leaked := object(t, mine)["user_id"]; leaked || mine.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("user_id leaked or the answer may be kept: %v", mine.Header())
	}
	if r := send(s.h, "GET", "/v1/bookings/bk-1001", "", admin); r.Code != 200 {
		t.Fatalf("owner: %d %s", r.Code, r.Body)
	}
	if r := send(s.h, "GET", "/v1/bookings/bk-1001", "", ""); r.Code != 401 {
		t.Fatalf("guest: %d %s", r.Code, r.Body)
	}

	someoneElses := send(s.h, "GET", "/v1/bookings/bk-1001", "", mai)
	unknown := send(s.h, "GET", "/v1/bookings/bk-9999", "", mai)
	if someoneElses.Code != 404 || unknown.Code != 404 || someoneElses.Body.String() != unknown.Body.String() {
		t.Fatalf("another customer's booking and an unknown id must answer alike:\n%d %s\n%d %s", someoneElses.Code, someoneElses.Body, unknown.Code, unknown.Body)
	}
	if r := send(s.h, "GET", "/v1/bookings/bk-1001?x=1", "", linh); r.Code != 400 {
		t.Fatalf("a query on the by-id read: %d", r.Code)
	}
}

func TestTheListIsTheCallersOwn(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	mai := s.signIn("mai@example.com", "customer")
	admin := s.signIn("owner@example.com", "admin")
	for _, c := range []struct{ cookie, day string }{{linh, dayIn(3)}, {mai, dayIn(4)}, {mai, dayIn(5)}} {
		if r := s.post(c.cookie, choice(c.day, "14:00", 60)); r.Code != 201 {
			t.Fatalf("%d %s", r.Code, r.Body)
		}
	}
	list := func(cookie, query string) (int, float64) {
		r := send(s.h, "GET", "/v1/bookings?"+query, "", cookie)
		if r.Code != 200 {
			return r.Code, 0
		}
		if strings.Contains(r.Body.String(), "user_id") {
			t.Errorf("user_id is in the list")
		}
		return r.Code, object(t, r)["total"].(float64)
	}
	if code, _ := list("", ""); code != 401 {
		t.Errorf("guest list: %d", code)
	}
	if _, n := list(admin, ""); n != 3 {
		t.Errorf("the owner sees %v", n)
	}
	if _, n := list(admin, "email=mai@example.com"); n != 2 {
		t.Errorf("the owner filters by email: %v", n)
	}
	if _, n := list(linh, ""); n != 1 {
		t.Errorf("a customer sees %v", n)
	}
	if _, n := list(linh, "email=mai@example.com"); n != 1 {
		t.Errorf("another customer's email as a filter changed what Linh sees: %v", n)
	}
	if _, n := list(mai, "sort=-date&q=Linh"); n != 2 {
		t.Errorf("search acts on own rows: %v", n)
	}
}

func TestTheOwnerChangesAndDeletesBookingsAndNobodyElseMay(t *testing.T) {
	s := newSpa(t)
	s.signIn("held@example.com", "customer")
	linh := s.signIn("linh@example.com", "customer")
	admin := s.signIn("owner@example.com", "admin")
	day := dayIn(3)
	s.hold("held@example.com", "lan-anh", day, "18:00", 60, "confirmed")
	if r := s.post(linh, choice(day, "14:00", 60)); r.Code != 201 {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
	id := "/v1/bookings/bk-1002"
	put := func(cookie, body string) reply { return send(s.h, "PUT", id, body, cookie) }

	changed := put(admin, `{"start":"16:00","minutes":90,"price":1,"reference":"ST-9999","note":"Moved by the owner."}`)
	m := object(t, changed)
	if changed.Code != 200 || m["start"] != "16:00" || m["end"] != "17:30" || m["price"] != float64(590000) || m["reference"] != "ST-1002" || m["note"] != "Moved by the owner." {
		t.Fatalf("owner's change: %d %s", changed.Code, changed.Body)
	}
	var start, end string
	if err := s.pool.QueryRow(t.Context(), `SELECT to_char(starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI'), to_char(ends_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') FROM bookings WHERE id = 'bk-1002'`).Scan(&start, &end); err != nil || start != "16:00" || end != "17:30" {
		t.Fatalf("stored instants %q %q (%v)", start, end, err)
	}

	if r := put(admin, `{"start":"17:30"}`); r.Code != 409 {
		t.Fatalf("into a held hour: %d %s", r.Code, r.Body)
	} else {
		r.conflict(t, "TIME_TAKEN")
	}
	if r := put(admin, `{"colour":"red"}`); r.Code != 422 {
		t.Fatalf("an unknown key: %d %s", r.Code, r.Body)
	}
	if r := put(admin, `{"start":"23:30"}`); r.Code != 422 {
		t.Fatalf("a booking past midnight: %d %s", r.Code, r.Body)
	}
	if r := put(admin, `{"status":"cancelled"}`); r.Code != 200 || object(t, r)["status"] != "cancelled" {
		t.Fatalf("cancelling: %d %s", r.Code, r.Body)
	}

	if r := put(linh, `{"status":"cancelled"}`); r.Code != 403 {
		t.Errorf("a customer's PUT: %d", r.Code)
	}
	if r := put("", `{"status":"cancelled"}`); r.Code != 401 {
		t.Errorf("a guest's PUT: %d", r.Code)
	}
	if r := send(s.h, "DELETE", id, "", linh); r.Code != 403 {
		t.Errorf("a customer's DELETE: %d", r.Code)
	}
	if r := send(s.h, "DELETE", id, "", admin); r.Code != 204 {
		t.Fatalf("the owner's DELETE: %d %s", r.Code, r.Body)
	}
	if r := send(s.h, "GET", id, "", admin); r.Code != 404 {
		t.Errorf("after the delete: %d", r.Code)
	}
}
