// Package booking decides what a customer may book and writes it down. The
// rules are pure functions of values, so the one function that answers "is
// this start bookable?" is the one both GET /v1/availability and
// POST /v1/bookings call: a time shown free is a time that is accepted.
package booking

import (
	"slices"
	"strconv"
	"time"
)

// Code names the first rule a request breaks.
type Code string

// The rules, in the order they are checked.
const (
	LengthNotOffered     Code = "LENGTH_NOT_OFFERED"
	TherapistUnqualified Code = "THERAPIST_UNQUALIFIED"
	TherapistAway        Code = "THERAPIST_AWAY"
	NotWorkingDay        Code = "NOT_WORKING_DAY"
	DayOff               Code = "DAY_OFF"
	TooSoon              Code = "TOO_SOON"
	TooFar               Code = "TOO_FAR"
	OutsideHours         Code = "OUTSIDE_HOURS"
	OutsideShift         Code = "OUTSIDE_SHIFT"
	NotAStartTime        Code = "NOT_A_START_TIME"
	TimeTaken            Code = "TIME_TAKEN"
)

// Field is what the guest would change to get past the rule.
func (c Code) Field() string {
	switch c {
	case LengthNotOffered:
		return "minutes"
	case TherapistUnqualified, TherapistAway:
		return "therapist"
	case NotWorkingDay, DayOff, TooFar:
		return "date"
	}
	return "start"
}

// Message is the rule in words, for the API's own consumers.
func (c Code) Message() string {
	switch c {
	case LengthNotOffered:
		return "This treatment is not offered at that length."
	case TherapistUnqualified:
		return "That therapist does not give this kind of care."
	case TherapistAway:
		return "That therapist is not taking bookings at the moment."
	case NotWorkingDay:
		return "That therapist does not work on that day of the week."
	case DayOff:
		return "That therapist has the day off."
	case TooSoon:
		return "That time is too soon to book."
	case TooFar:
		return "That day is too far ahead to book."
	case OutsideHours:
		return "That time is outside our opening hours."
	case OutsideShift:
		return "That time is outside the therapist's shift."
	case NotAStartTime:
		return "Treatments start on the half hour grid only."
	case TimeTaken:
		return "Somebody has just taken that time. Please choose another."
	}
	return "That time cannot be booked."
}

// Rules is the booking rules of the settings, in minutes.
type Rules struct {
	Open, Close      int // minutes from midnight on the business's clock
	SlotStep, Buffer int
	Lead             int
	DaysAhead        int
	AutoConfirm      bool
}

// Therapist is what the rules need of a therapist.
type Therapist struct {
	ID         string
	Categories []string
	Away       bool
	Days       []string // mon … sun
	DaysOff    []string // YYYY-MM-DD
	ShiftStart int
	ShiftEnd   int
}

// Treatment is what the rules need of a treatment.
type Treatment struct {
	ID, Category string
	Live         bool
	Minutes      int
	Price        int64
	MinutesLong  int
	PriceLong    int64
}

// PriceFor is the treatment's price at a length, and whether it is offered at it.
func (t Treatment) PriceFor(minutes int) (int64, bool) {
	switch {
	case minutes == t.Minutes:
		return t.Price, true
	case t.MinutesLong != 0 && minutes == t.MinutesLong:
		return t.PriceLong, true
	}
	return 0, false
}

// Held is a live booking of one therapist.
type Held struct{ Start, End time.Time }

var weekdays = [...]string{"sun", "mon", "tue", "wed", "thu", "fri", "sat"}

// Clock is "14:30" as minutes from midnight; ok is false for anything else.
func Clock(s string) (int, bool) {
	if len(s) != 5 || s[2] != ':' {
		return 0, false
	}
	h, errH := strconv.Atoi(s[:2])
	m, errM := strconv.Atoi(s[3:])
	if errH != nil || errM != nil || h < 0 || h > 23 || m < 0 || m > 59 || s[0] == '+' || s[0] == '-' || s[3] == '+' || s[3] == '-' {
		return 0, false
	}
	return h*60 + m, true
}

// ClockText is minutes from midnight written "14:30".
func ClockText(minutes int) string {
	return pad(minutes/60) + ":" + pad(minutes%60)
}

func pad(n int) string {
	if n < 10 {
		return "0" + strconv.Itoa(n)
	}
	return strconv.Itoa(n)
}

// at is the moment day ("2026-12-15") at minutes after midnight, on loc's clock.
func at(day time.Time, minutes int, loc *time.Location) time.Time {
	return time.Date(day.Year(), day.Month(), day.Day(), 0, minutes, 0, 0, loc)
}

func works(tr Therapist, day time.Time, text string) Code {
	switch {
	case tr.Away:
		return TherapistAway
	case !slices.Contains(tr.Days, weekdays[day.Weekday()]):
		return NotWorkingDay
	case slices.Contains(tr.DaysOff, text):
		return DayOff
	}
	return ""
}

// Evaluate is the first rule a booking of minutes starting at start ("14:30")
// on day ("2026-12-15") with this therapist breaks, or "" when it is bookable.
// held are the therapist's live bookings around the day. now and loc are the
// business's own clock: the function never reads the server's.
//
// A nil tm asks about the time alone — the length and the kind of care are not
// judged — which is what availability does when no treatment is named.
func Evaluate(r Rules, tr Therapist, tm *Treatment, minutes int, day, start string, held []Held, now time.Time, loc *time.Location) Code {
	if tm != nil {
		if _, ok := tm.PriceFor(minutes); !ok {
			return LengthNotOffered
		}
		if !slices.Contains(tr.Categories, tm.Category) {
			return TherapistUnqualified
		}
	}
	d, err := time.ParseInLocation(time.DateOnly, day, loc)
	if err != nil {
		return OutsideHours
	}
	if c := works(tr, d, day); c != "" {
		return c
	}
	from, ok := Clock(start)
	if !ok {
		return OutsideHours
	}
	startAt := at(d, from, loc)
	if startAt.Before(now.Add(time.Duration(r.Lead) * time.Minute)) {
		return TooSoon
	}
	today := now.In(loc)
	last := time.Date(today.Year(), today.Month(), today.Day()+r.DaysAhead, 0, 0, 0, 0, loc).Format(time.DateOnly)
	if day > last {
		return TooFar
	}
	to := from + minutes
	if from < r.Open || to > r.Close {
		return OutsideHours
	}
	if from < tr.ShiftStart || to > tr.ShiftEnd {
		return OutsideShift
	}
	if r.SlotStep > 0 && (from-max(r.Open, tr.ShiftStart))%r.SlotStep != 0 {
		return NotAStartTime
	}
	buffer := time.Duration(r.Buffer) * time.Minute
	endAt := startAt.Add(time.Duration(minutes) * time.Minute)
	for _, h := range held {
		if startAt.Add(-buffer).Before(h.End) && h.Start.Before(endAt.Add(buffer)) {
			return TimeTaken
		}
	}
	return ""
}

// Offered is every start ("09:00") a therapist could begin a treatment of
// minutes on day: every slot step from the later of opening and the shift's
// start, while the treatment ends inside both. Empty when the therapist does
// not work that day.
func Offered(r Rules, tr Therapist, minutes int, day string, loc *time.Location) []string {
	d, err := time.ParseInLocation(time.DateOnly, day, loc)
	if err != nil || works(tr, d, day) != "" || r.SlotStep <= 0 {
		return []string{}
	}
	from, to := max(r.Open, tr.ShiftStart), min(r.Close, tr.ShiftEnd)
	out := []string{}
	for m := from; m+minutes <= to; m += r.SlotStep {
		out = append(out, ClockText(m))
	}
	return out
}
