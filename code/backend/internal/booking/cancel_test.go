package booking

import (
	"testing"
	"time"
)

func TestCancelCheckJudgesStatusFirstThenTheCutOff(t *testing.T) {
	now := time.Date(2026, 12, 19, 6, 0, 0, 0, time.UTC)
	in := func(d time.Duration) time.Time { return now.Add(d) }
	cases := []struct {
		name   string
		status string
		start  time.Time
		hours  int
		want   Code
	}{
		{"three days away", "confirmed", in(72 * time.Hour), 4, ""},
		{"waiting, three days away", "pending", in(72 * time.Hour), 4, ""},
		{"exactly at the cut-off", "confirmed", in(4 * time.Hour), 4, ""},
		{"a minute before the cut-off", "confirmed", in(4*time.Hour - time.Minute), 4, CutoffPassed},
		{"3 h 59 min away", "confirmed", in(3*time.Hour + 59*time.Minute), 4, CutoffPassed},
		{"a minute after the cut-off", "confirmed", in(4*time.Hour + time.Minute), 4, ""},
		{"ten hours away, cut-off raised to 24", "confirmed", in(10 * time.Hour), 24, CutoffPassed},
		{"already started", "pending", in(-time.Hour), 4, CutoffPassed},
		{"starting now with no cut-off", "confirmed", now, 0, ""},
		{"cancelled", "cancelled", in(72 * time.Hour), 4, NotLive},
		{"completed", "completed", in(-72 * time.Hour), 4, NotLive},
		{"no show", "no_show", in(-72 * time.Hour), 4, NotLive},
	}
	for _, c := range cases {
		if got := CancelCheck(c.status, c.start, now, c.hours); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}
