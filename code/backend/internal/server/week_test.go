package server

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
)

// weekQuery is the one request /schedule makes: no treatment, no therapist,
// no from (the spa's own today).
const weekQuery = "minutes=60&days=7"

func weekday(t *testing.T, day string) time.Weekday {
	t.Helper()
	d, err := time.Parse(time.DateOnly, day)
	if err != nil {
		t.Fatal(err)
	}
	return d.Weekday()
}

func hourly(starts []string) []string {
	var out []string
	for _, s := range starts {
		if strings.HasSuffix(s, ":00") {
			out = append(out, s)
		}
	}
	return out
}

func TestTheScheduleReadIsPublicAndTheSameForEveryVisitor(t *testing.T) {
	s := newSpa(t)
	customer := s.signIn("week-customer@example.com", "customer")
	admin := s.signIn("week-admin@example.com", "admin")
	anon := send(s.h, "GET", "/v1/availability?"+weekQuery, "", "")
	if anon.Code != 200 || anon.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("%d %v", anon.Code, anon.Header())
	}
	for _, cookie := range []string{customer, admin} {
		r := send(s.h, "GET", "/v1/availability?"+weekQuery, "", cookie)
		if r.Code != 200 || r.Body.String() != anon.Body.String() {
			t.Errorf("a session changed the answer: %d", r.Code)
		}
	}

	var a freeAnswer
	if err := json.Unmarshal(anon.Body.Bytes(), &a); err != nil {
		t.Fatal(err)
	}
	if a.Minutes != 60 || a.Days != 7 || len(a.Therapists) != 6 {
		t.Fatalf("%d minutes, %d days, %d therapists", a.Minutes, a.Days, len(a.Therapists))
	}
	for _, th := range a.Therapists {
		if len(th.Days) != 7 {
			t.Fatalf("%s has %d days", th.Therapist, len(th.Days))
		}
		for i, d := range th.Days {
			if d.Date != dayIn(i) {
				t.Errorf("%s day %d is %s, want %s", th.Therapist, i, d.Date, dayIn(i))
			}
		}
	}
	if a.From != dayIn(0) {
		t.Errorf("from %s, want the spa's today %s", a.From, dayIn(0))
	}
}

func TestTheScheduleAnswerHoldsNothingButTimesAndWhetherTheyAreFree(t *testing.T) {
	s := newSpa(t)
	s.signIn("thu-ha@example.com", "customer")
	s.hold("thu-ha@example.com", "minh-thu", dayIn(2), "14:00", 60, "confirmed")
	r := send(s.h, "GET", "/v1/availability?"+weekQuery, "", "")
	if r.Code != 200 {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
	for _, leak := range []string{"Held", "thu-ha", "bk-", "ST-", "confirmed", "pending", "590000", "price", "status", "email", "phone", "note", "customer", "reference"} {
		if strings.Contains(r.Body.String(), leak) {
			t.Errorf("the answer contains %q", leak)
		}
	}
	keys := func(m map[string]any) []string {
		var k []string
		for key := range m {
			k = append(k, key)
		}
		slices.Sort(k)
		return k
	}
	var top map[string]any
	if err := json.Unmarshal(r.Body.Bytes(), &top); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(keys(top), ","); got != "days,from,minutes,therapists" {
		t.Fatalf("top-level keys %s", got)
	}
	for _, th := range top["therapists"].([]any) {
		tm := th.(map[string]any)
		if got := strings.Join(keys(tm), ","); got != "days,therapist" {
			t.Fatalf("therapist keys %s", got)
		}
		for _, d := range tm["days"].([]any) {
			dm := d.(map[string]any)
			if got := strings.Join(keys(dm), ","); got != "date,times" {
				t.Fatalf("day keys %s", got)
			}
			for _, x := range dm["times"].([]any) {
				if got := strings.Join(keys(x.(map[string]any)), ","); got != "is_free,start" {
					t.Fatalf("time keys %s", got)
				}
			}
		}
	}
}

func TestAWeekShowsOffAsAnEmptyDayAndNeverOmitsAnyone(t *testing.T) {
	s := newSpa(t)
	off := dayIn(3)
	s.exec(`UPDATE therapists SET days = ARRAY['mon','tue','wed','thu','fri','sat'], days_off = ARRAY[$1::text] WHERE id = 'lan-anh'`, off)
	s.exec(`UPDATE therapists SET status = 'away' WHERE id = 'minh-thu'`)
	r := send(s.h, "GET", "/v1/availability?"+weekQuery, "", "")
	if strings.Contains(r.Body.String(), `"times":null`) {
		t.Fatalf("an empty day must be [], not null: %s", r.Body)
	}
	a, _ := s.free(weekQuery)
	if len(a.Therapists) != 6 {
		t.Fatalf("every therapist is listed, got %d", len(a.Therapists))
	}
	for i := 0; i < 7; i++ {
		day := dayIn(i)
		_, lan := a.starts("lan-anh", day)
		wantOff := weekday(t, day) == time.Sunday || day == off
		if wantOff != (len(lan) == 0) {
			t.Errorf("lan-anh on %s (%s): %d starts, off=%v", day, weekday(t, day), len(lan), wantOff)
		}
		if _, away := a.starts("minh-thu", day); len(away) != 0 {
			t.Errorf("an away therapist offers %v on %s", away, day)
		}
	}
}

func TestAShiftShowsInTheHourlyListAndAChangeShowsAtTheNextRead(t *testing.T) {
	s := newSpa(t)
	day := dayIn(1)
	s.exec(`UPDATE therapists SET shift_start = '13:00' WHERE id = 'minh-thu'`)
	a, _ := s.free(weekQuery)
	_, all := a.starts("minh-thu", day)
	if got := strings.Join(hourly(all), ","); got != "13:00,14:00,15:00,16:00,17:00,18:00,19:00,20:00" {
		t.Fatalf("hourly starts from a 13:00 shift: %s", got)
	}
	s.exec(`UPDATE therapists SET shift_start = '14:00' WHERE id = 'minh-thu'`)
	b, _ := s.free(weekQuery)
	if _, all := b.starts("minh-thu", day); all[0] != "14:00" {
		t.Fatalf("the new shift shows at the next read: %v", all)
	}
}

func TestAHeldHourIsStruckAndTheBufferAndACancelBehaveAsBooked(t *testing.T) {
	s := newSpa(t)
	s.signIn("held-week@example.com", "customer")
	t.Cleanup(func() { s.exec(`UPDATE settings SET buffer_minutes = 15`) })
	day := dayIn(2)
	s.hold("held-week@example.com", "minh-thu", day, "14:00", 60, "confirmed")

	a, _ := s.free(weekQuery)
	free, all := a.starts("minh-thu", day)
	if has(free, "14:00") || has(free, "15:00") || !has(free, "16:00") || !has(all, "14:00") {
		t.Fatalf("buffer 15: 14:00 and 15:00 taken, 16:00 free: %v", free)
	}

	s.exec(`UPDATE settings SET buffer_minutes = 0`)
	b, _ := s.free(weekQuery)
	if free, _ := b.starts("minh-thu", day); has(free, "14:00") || !has(free, "15:00") {
		t.Fatalf("buffer 0: 15:00 is free, 14:00 is not: %v", free)
	}

	s.exec(`UPDATE settings SET buffer_minutes = 15`)
	s.exec(`UPDATE bookings SET status = 'cancelled'`)
	c, _ := s.free(weekQuery)
	if free, _ := c.starts("minh-thu", day); !has(free, "14:00") {
		t.Fatalf("a cancelled booking frees its time at the next read: %v", free)
	}
}

func TestADayWithEveryHourTakenStillListsThemAllAsTaken(t *testing.T) {
	s := newSpa(t)
	s.signIn("full-day@example.com", "customer")
	day := dayIn(2)
	s.exec(`UPDATE therapists SET shift_start = '13:00' WHERE id = 'minh-thu'`)
	for _, from := range []string{"13:00", "15:00", "17:00", "19:00"} {
		s.hold("full-day@example.com", "minh-thu", day, from, 60, "confirmed")
	}
	a, _ := s.free(weekQuery)
	free, all := a.starts("minh-thu", day)
	if len(all) == 0 || len(free) != 0 {
		t.Fatalf("%d starts listed, %d free", len(all), len(free))
	}
}

func TestAnUnknownFieldOnTheScheduleReadIsRefused(t *testing.T) {
	s := newSpa(t)
	r := send(s.h, "GET", "/v1/availability?"+weekQuery+"&customer=Thu%20Ha", "", "")
	code, details := r.errorCode(t)
	if r.Code != 400 || code != "MALFORMED_REQUEST" || len(details) == 0 || details[0] != "UNKNOWN_FIELD" || !strings.Contains(r.Body.String(), `"field":"customer"`) {
		t.Fatalf("%d %s", r.Code, r.Body)
	}
}
