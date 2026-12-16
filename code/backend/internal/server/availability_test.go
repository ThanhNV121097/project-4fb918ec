package server

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

type freeAnswer struct {
	Minutes    int    `json:"minutes"`
	From       string `json:"from"`
	Days       int    `json:"days"`
	Therapists []struct {
		Therapist string `json:"therapist"`
		Days      []struct {
			Date  string `json:"date"`
			Times []struct {
				Start  string `json:"start"`
				IsFree bool   `json:"is_free"`
			} `json:"times"`
		} `json:"days"`
	} `json:"therapists"`
}

func (s *spa) free(query string) (freeAnswer, reply) {
	s.t.Helper()
	r := send(s.h, "GET", "/v1/availability?"+query, "", "")
	var a freeAnswer
	if r.Code == 200 {
		if err := json.Unmarshal(r.Body.Bytes(), &a); err != nil {
			s.t.Fatalf("body %q: %v", r.Body.String(), err)
		}
	}
	return a, r
}

// starts is what one therapist offers on one day: the free starts, and all of them.
func (a freeAnswer) starts(therapist, day string) (free, all []string) {
	for _, t := range a.Therapists {
		if t.Therapist != therapist {
			continue
		}
		for _, d := range t.Days {
			if d.Date != day {
				continue
			}
			for _, x := range d.Times {
				all = append(all, x.Start)
				if x.IsFree {
					free = append(free, x.Start)
				}
			}
		}
	}
	return free, all
}

func has(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func TestAVisitorSeesTheFreeTimesOfASignedOutPage(t *testing.T) {
	s := newSpa(t)
	s.exec(`UPDATE therapists SET shift_start = '13:00' WHERE id = 'minh-thu'`)
	day := dayIn(3)
	a, r := s.free("minutes=60&days=2&from=" + day)
	if r.Code != 200 || r.Header().Get("Cache-Control") != "no-store" || r.Header().Get("Content-Type") != "application/json; charset=utf-8" {
		t.Fatalf("%d %v", r.Code, r.Header())
	}
	if a.Minutes != 60 || a.From != day || a.Days != 2 || len(a.Therapists) != 6 || a.Therapists[0].Therapist != "lan-anh" || len(a.Therapists[0].Days) != 2 {
		t.Fatalf("%+v", a)
	}
	sixty, all := a.starts("minh-thu", day)
	if len(all) != 15 || all[0] != "13:00" || all[14] != "20:00" || len(sixty) != 15 {
		t.Fatalf("60 minutes from 13:00: %v", all)
	}
	b, _ := s.free("minutes=90&days=1&from=" + day)
	if _, all := b.starts("minh-thu", day); len(all) != 14 || all[13] != "19:30" {
		t.Fatalf("90 minutes from 13:00: %v", all)
	}
}

func TestADayOffAndAnAwayTherapistOfferNothingAndTheTreatmentNarrowsTheTeam(t *testing.T) {
	s := newSpa(t)
	day := dayIn(3)
	s.exec(`UPDATE therapists SET days_off = ARRAY[$1::text] WHERE id = 'lan-anh'`, day)
	s.exec(`UPDATE therapists SET status = 'away' WHERE id = 'minh-thu'`)
	a, _ := s.free("minutes=60&days=1&from=" + day)
	for _, who := range []string{"lan-anh", "minh-thu"} {
		if free, all := a.starts(who, day); len(all) != 0 || len(free) != 0 {
			t.Errorf("%s offers %v", who, all)
		}
	}
	if len(a.Therapists) != 6 {
		t.Fatalf("with no treatment every therapist is listed: %d", len(a.Therapists))
	}

	b, r := s.free("minutes=60&days=1&from=" + day + "&treatment=" + lotus)
	var got []string
	for _, t := range b.Therapists {
		got = append(got, t.Therapist)
	}
	if r.Code != 200 || strings.Join(got, ",") != "lan-anh,ha-vo" {
		t.Fatalf("qualified and taking bookings: %v", got)
	}
	if c, _ := s.free("minutes=60&days=1&from=" + day + "&therapist=minh-thu&treatment=" + lotus); len(c.Therapists) != 0 {
		t.Fatalf("an away therapist is not listed with a treatment: %+v", c)
	}
}

func TestAHeldHourTakesItsNeighboursAndACancelFreesIt(t *testing.T) {
	s := newSpa(t)
	s.signIn("held@example.com", "customer")
	day := dayIn(3)
	s.hold("held@example.com", "lan-anh", day, "14:00", 60, "confirmed")
	a, _ := s.free("minutes=60&days=1&from=" + day)
	free, all := a.starts("lan-anh", day)
	if !has(free, "12:30") || !has(free, "15:30") {
		t.Fatalf("12:30 and 15:30 should be free: %v", free)
	}
	for _, start := range []string{"13:00", "13:30", "14:00", "14:30", "15:00"} {
		if has(free, start) || !has(all, start) {
			t.Errorf("%s should be listed and taken", start)
		}
	}
	s.exec(`UPDATE bookings SET status = 'cancelled'`)
	b, _ := s.free("minutes=60&days=1&from=" + day)
	if free, _ := b.starts("lan-anh", day); !has(free, "14:00") || !has(free, "13:00") {
		t.Fatalf("a cancelled booking frees its time: %v", free)
	}
	s.exec(`UPDATE therapists SET shift_end = '17:00'`)
	c, _ := s.free("minutes=60&days=1&from=" + day)
	if _, all := c.starts("lan-anh", day); all[len(all)-1] != "16:00" {
		t.Fatalf("the owner's new shift shows at the next read: %v", all)
	}
}

func TestDaysOutsideTheWindowAreListedAndAllTaken(t *testing.T) {
	s := newSpa(t)
	for _, day := range []string{dayIn(-1), dayIn(31)} {
		a, _ := s.free("minutes=60&days=1&from=" + day)
		free, all := a.starts("lan-anh", day)
		if len(all) == 0 || len(free) != 0 {
			t.Errorf("%s: %d starts, %d free", day, len(all), len(free))
		}
	}
}

func TestTheAnswerNamesNobody(t *testing.T) {
	s := newSpa(t)
	linh := s.signIn("linh@example.com", "customer")
	if r := s.post(linh, choice(dayIn(3), "14:00", 60)); r.Code != 201 {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
	_, r := s.free("minutes=60&days=5&treatment=" + lotus)
	for _, leak := range []string{"Linh", "linh@", "Allergic", "0905", "bk-", "ST-", "pending", "confirmed", "price", "status", "note", "email", "phone", "reference", "590000"} {
		if strings.Contains(r.Body.String(), leak) {
			t.Errorf("the answer contains %q", leak)
		}
	}
}

func TestEveryTimeShownFreeIsAcceptedAndEveryTimeShownTakenIsRefused(t *testing.T) {
	s := newSpa(t)
	s.signIn("held@example.com", "customer")
	linh := s.signIn("linh@example.com", "customer")
	day := dayIn(3)
	s.hold("held@example.com", "lan-anh", day, "14:00", 60, "confirmed")
	a, _ := s.free("minutes=60&days=1&from=" + day)
	free, all := a.starts("lan-anh", day)
	for _, start := range all {
		r := s.post(linh, choice(day, start, 60))
		switch {
		case has(free, start) && r.Code != 201:
			t.Errorf("%s was shown free and refused: %d %s", start, r.Code, r.Body)
		case !has(free, start) && r.Code != 409:
			t.Errorf("%s was shown taken and answered %d", start, r.Code)
		}
		s.exec(`DELETE FROM bookings WHERE customer = 'Linh Trần'`)
	}
	for _, length := range []int{60, 90} {
		b, _ := s.free(fmt.Sprintf("minutes=%d&days=1&from=%s&treatment=%s", length, day, lotus))
		free, _ := b.starts("lan-anh", day)
		for _, start := range free {
			r := s.post(linh, choice(day, start, length))
			if r.Code != 201 {
				t.Errorf("%d minutes at %s was shown free and refused: %d %s", length, start, r.Code, r.Body)
			}
			s.exec(`DELETE FROM bookings WHERE customer = 'Linh Trần'`)
		}
	}
}

func TestABadAvailabilityRequestNamesTheParameter(t *testing.T) {
	s := newSpa(t)
	cases := []struct{ query, status, field, code string }{
		{"days=2", "422", "minutes", "REQUIRED"},
		{"minutes=45&days=2", "422", "minutes", "NOT_ONE_OF"},
		{"minutes=abc&days=2", "422", "minutes", "INVALID_TYPE"},
		{"minutes=60", "422", "days", "REQUIRED"},
		{"minutes=60&days=0", "422", "days", "OUT_OF_RANGE"},
		{"minutes=60&days=63", "422", "days", "OUT_OF_RANGE"},
		{"minutes=60&days=x", "422", "days", "INVALID_TYPE"},
		{"minutes=60&days=2&from=2026-02-30", "422", "from", "INVALID_FORMAT"},
		{"minutes=60&days=2&treatment=nope", "422", "treatment", "UNKNOWN_REFERENCE"},
		{"minutes=60&days=2&therapist=nope", "422", "therapist", "UNKNOWN_REFERENCE"},
		{"minutes=60&days=2&treatment=" + lotus + "&therapist=quoc-bao", "422", "therapist", "NOT_ONE_OF"},
		{"minutes=60&days=2&colour=red", "400", "colour", "UNKNOWN_FIELD"},
		{"minutes=60&minutes=90&days=2", "400", "minutes", "INVALID_TYPE"},
	}
	for _, c := range cases {
		r := send(s.h, "GET", "/v1/availability?"+c.query, "", "")
		_, details := r.errorCode(t)
		if fmt.Sprint(r.Code) != c.status || len(details) == 0 || details[0] != c.code || !strings.Contains(r.Body.String(), `"field":"`+c.field+`"`) {
			t.Errorf("%s: %d %s", c.query, r.Code, r.Body)
		}
	}
	s.exec(`UPDATE treatments SET minutes_long = 0, price_long = 0 WHERE id = $1`, lotus)
	if r := send(s.h, "GET", "/v1/availability?minutes=90&days=2&treatment="+lotus, "", ""); r.Code != 422 || !strings.Contains(r.Body.String(), `"field":"minutes"`) {
		t.Errorf("a length the treatment does not offer: %d %s", r.Code, r.Body)
	}
	s.exec(`UPDATE treatments SET status = 'draft' WHERE id = $1`, lotus)
	if r := send(s.h, "GET", "/v1/availability?minutes=60&days=2&treatment="+lotus, "", ""); r.Code != 422 || !strings.Contains(r.Body.String(), "TREATMENT_NOT_BOOKABLE") {
		t.Errorf("a draft treatment: %d %s", r.Code, r.Body)
	}
}
