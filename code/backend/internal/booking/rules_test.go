package booking

import (
	"slices"
	"testing"
	"time"
)

var spaZone = time.FixedZone("ICT", 7*3600)

// 2026-12-16 is a Wednesday; the clock reads 10:00 there.
var testNow = time.Date(2026, 12, 16, 10, 0, 0, 0, spaZone)

var testRules = Rules{Open: 9 * 60, Close: 21 * 60, SlotStep: 30, Buffer: 15, Lead: 120, DaysAhead: 30, AutoConfirm: true}

func therapist() Therapist {
	return Therapist{
		ID: "lan-anh", Categories: []string{"facial"}, Days: []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"},
		ShiftStart: 9 * 60, ShiftEnd: 21 * 60,
	}
}

var facial = Treatment{ID: "facial", Category: "facial", Live: true, Minutes: 60, Price: 590000, MinutesLong: 90, PriceLong: 790000}

func heldAt(day string, from, to string) Held {
	d, _ := time.ParseInLocation(time.DateOnly, day, spaZone)
	a, _ := Clock(from)
	b, _ := Clock(to)
	return Held{Start: at(d, a, spaZone), End: at(d, b, spaZone)}
}

func judge(tr Therapist, tm *Treatment, minutes int, day, start string, held ...Held) Code {
	return Evaluate(testRules, tr, tm, minutes, day, start, held, testNow, spaZone)
}

func TestAHeldHourAndTheGapAroundIt(t *testing.T) {
	held := heldAt("2026-12-17", "14:00", "15:00")
	for start, want := range map[string]Code{
		"15:00": TimeTaken, "13:00": TimeTaken, "14:00": TimeTaken, "14:30": TimeTaken,
		"15:30": "", "12:30": "", "15:10": NotAStartTime,
	} {
		if got := judge(therapist(), &facial, 60, "2026-12-17", start, held); got != want {
			t.Errorf("60 minutes at %s: got %q, want %q", start, got, want)
		}
	}
}

func TestOpeningHoursAndTheShiftEndAreInclusiveOfTheirLastMinute(t *testing.T) {
	tr := therapist()
	if got := judge(tr, &facial, 60, "2026-12-17", "21:30"); got != OutsideHours {
		t.Errorf("21:30 for 60 minutes: %q", got)
	}
	if got := judge(tr, &facial, 60, "2026-12-17", "08:30"); got != OutsideHours {
		t.Errorf("08:30: %q", got)
	}
	if got := judge(tr, &facial, 60, "2026-12-17", "20:00"); got != "" {
		t.Errorf("ending exactly at closing: %q", got)
	}
	short := tr
	short.ShiftEnd = 17 * 60
	if got := judge(short, &facial, 90, "2026-12-17", "16:00"); got != OutsideShift {
		t.Errorf("90 minutes at 16:00, shift ends 17:00: %q", got)
	}
	if got := judge(short, &facial, 90, "2026-12-17", "15:30"); got != "" {
		t.Errorf("ending exactly at shift end: %q", got)
	}
}

func TestADayOffAnAwayTherapistAndAWeekdayNotWorked(t *testing.T) {
	off := therapist()
	off.DaysOff = []string{"2026-12-17"}
	if got := judge(off, &facial, 60, "2026-12-17", "14:00"); got != DayOff {
		t.Errorf("day off: %q", got)
	}
	away := therapist()
	away.Away = true
	if got := judge(away, &facial, 60, "2026-12-17", "14:00"); got != TherapistAway {
		t.Errorf("away: %q", got)
	}
	monday := therapist()
	monday.Days = []string{"mon"}
	if got := judge(monday, &facial, 60, "2026-12-17", "14:00"); got != NotWorkingDay {
		t.Errorf("not a working weekday: %q", got)
	}
}

func TestTheLeadTimeAndTheDaysAheadAreExactAtTheirEdges(t *testing.T) {
	tr := therapist()
	if got := judge(tr, &facial, 60, "2026-12-16", "11:00"); got != TooSoon {
		t.Errorf("11:00 with 120 minutes of lead at 10:00: %q", got)
	}
	if got := judge(tr, &facial, 60, "2026-12-16", "12:00"); got != "" {
		t.Errorf("exactly the lead time away: %q", got)
	}
	if got := judge(tr, &facial, 60, "2026-12-15", "12:00"); got != TooSoon {
		t.Errorf("yesterday: %q", got)
	}
	if got := judge(tr, &facial, 60, "2027-01-15", "12:00"); got != "" {
		t.Errorf("30 days away: %q", got)
	}
	if got := judge(tr, &facial, 60, "2027-01-16", "12:00"); got != TooFar {
		t.Errorf("31 days away: %q", got)
	}
}

func TestALengthTheTreatmentDoesNotOfferAndCareTheTherapistDoesNotGive(t *testing.T) {
	only60 := facial
	only60.MinutesLong, only60.PriceLong = 0, 0
	if got := judge(therapist(), &only60, 90, "2026-12-17", "14:00"); got != LengthNotOffered {
		t.Errorf("90 on a 60-only treatment: %q", got)
	}
	body := facial
	body.Category = "body"
	if got := judge(therapist(), &body, 60, "2026-12-17", "14:00"); got != TherapistUnqualified {
		t.Errorf("another kind of care: %q", got)
	}
	if got := judge(therapist(), nil, 60, "2026-12-17", "14:00"); got != "" {
		t.Errorf("no treatment named: %q", got)
	}
}

func TestTheFirstBrokenRuleWins(t *testing.T) {
	away := therapist()
	away.Away = true
	away.DaysOff = []string{"2026-12-17"}
	if got := judge(away, &facial, 90, "2026-12-17", "21:30"); got != TherapistAway {
		t.Errorf("%q", got)
	}
	only60 := facial
	only60.MinutesLong, only60.PriceLong = 0, 0
	if got := judge(away, &only60, 90, "2026-12-17", "21:30"); got != LengthNotOffered {
		t.Errorf("%q", got)
	}
}

func TestPriceFollowsTheLength(t *testing.T) {
	if p, ok := facial.PriceFor(60); !ok || p != 590000 {
		t.Errorf("60: %d %v", p, ok)
	}
	if p, ok := facial.PriceFor(90); !ok || p != 790000 {
		t.Errorf("90: %d %v", p, ok)
	}
	if _, ok := facial.PriceFor(75); ok {
		t.Error("75 is not offered")
	}
}

func TestOfferedStartsFollowTheShiftAndTheLength(t *testing.T) {
	tr := therapist()
	tr.ShiftStart = 13 * 60
	sixty := Offered(testRules, tr, 60, "2026-12-17", spaZone)
	ninety := Offered(testRules, tr, 90, "2026-12-17", spaZone)
	if len(sixty) != 15 || sixty[0] != "13:00" || sixty[len(sixty)-1] != "20:00" {
		t.Errorf("60 minutes: %v", sixty)
	}
	if len(ninety) != 14 || ninety[len(ninety)-1] != "19:30" {
		t.Errorf("90 minutes: %v", ninety)
	}
	tr.DaysOff = []string{"2026-12-17"}
	if got := Offered(testRules, tr, 60, "2026-12-17", spaZone); len(got) != 0 || got == nil {
		t.Errorf("a day off offers nothing, and an empty list rather than none: %#v", got)
	}
}

func TestEveryOfferedStartThatIsFreeIsAcceptedAndNoOtherOneIs(t *testing.T) {
	tr := therapist()
	held := []Held{heldAt("2026-12-17", "14:00", "15:00")}
	answer, err := Assemble(testRules, []Therapist{tr}, &facial, 60, "2026-12-16", 3, map[string][]Held{tr.ID: held}, testNow, spaZone)
	if err != nil {
		t.Fatal(err)
	}
	freeOn17 := []string{}
	for _, d := range answer.Therapists[0].Days {
		for _, s := range d.Times {
			got := Evaluate(testRules, tr, &facial, 60, d.Date, s.Start, held, testNow, spaZone)
			if s.IsFree != (got == "") {
				t.Errorf("%s %s: shown free=%v, judged %q", d.Date, s.Start, s.IsFree, got)
			}
			if d.Date == "2026-12-17" && s.IsFree {
				freeOn17 = append(freeOn17, s.Start)
			}
		}
	}
	if !slices.Contains(freeOn17, "12:30") || !slices.Contains(freeOn17, "15:30") || slices.Contains(freeOn17, "13:00") || slices.Contains(freeOn17, "15:00") {
		t.Errorf("free on the 17th: %v", freeOn17)
	}
	if len(answer.Therapists[0].Days) != 3 || answer.Therapists[0].Days[0].Date != "2026-12-16" {
		t.Errorf("days: %+v", answer.Therapists[0].Days)
	}
}
