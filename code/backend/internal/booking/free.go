package booking

import "time"

// Slot is one offered start and whether it can be booked right now.
type Slot struct {
	Start  string `json:"start"`
	IsFree bool   `json:"is_free"`
}

// DayTimes is the starts of one therapist on one day.
type DayTimes struct {
	Date  string `json:"date"`
	Times []Slot `json:"times"`
}

// Column is one therapist's days.
type Column struct {
	Therapist string     `json:"therapist"`
	Days      []DayTimes `json:"days"`
}

// Answer is the free-times answer: ids, days, starts and whether each is free,
// and nothing about who holds the rest.
type Answer struct {
	Minutes    int      `json:"minutes"`
	From       string   `json:"from"`
	Days       int      `json:"days"`
	Therapists []Column `json:"therapists"`
}

// Assemble lays out days consecutive days from `from` for each therapist, each
// offered start marked by the same Evaluate a booking is judged by. held maps a
// therapist's id to their live bookings.
func Assemble(r Rules, therapists []Therapist, tm *Treatment, minutes int, from string, days int, held map[string][]Held, now time.Time, loc *time.Location) (Answer, error) {
	first, err := time.ParseInLocation(time.DateOnly, from, loc)
	if err != nil {
		return Answer{}, err
	}
	out := Answer{Minutes: minutes, From: from, Days: days, Therapists: []Column{}}
	for _, tr := range therapists {
		col := Column{Therapist: tr.ID, Days: make([]DayTimes, 0, days)}
		for i := 0; i < days; i++ {
			day := first.AddDate(0, 0, i).Format(time.DateOnly)
			times := []Slot{}
			for _, start := range Offered(r, tr, minutes, day, loc) {
				free := Evaluate(r, tr, tm, minutes, day, start, held[tr.ID], now, loc) == ""
				times = append(times, Slot{Start: start, IsFree: free})
			}
			col.Days = append(col.Days, DayTimes{Date: day, Times: times})
		}
		out.Therapists = append(out.Therapists, col)
	}
	return out, nil
}
