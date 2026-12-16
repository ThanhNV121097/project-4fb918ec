package booking

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/records"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Store reads what the rules need and writes bookings.
type Store struct{ pool *pgxpool.Pool }

// NewStore is the store over pool.
func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// share asks a read to hold its rows against a concurrent edit until the
// transaction ends: a booking is never judged against a row that changes under it.
func share(lock bool) string {
	if lock {
		return " FOR SHARE"
	}
	return ""
}

func loadRules(ctx context.Context, q records.Querier, lock bool) (Rules, error) {
	var r Rules
	var open, closes string
	var b strings.Builder
	b.WriteString(`SELECT to_char(open, 'HH24:MI'), to_char(close, 'HH24:MI'), slot_step, buffer_minutes, lead_minutes, days_ahead, auto_confirm
		FROM settings WHERE id = 'spa'` + share(lock))
	err := q.QueryRow(ctx, b.String()).Scan(&open, &closes, &r.SlotStep, &r.Buffer, &r.Lead, &r.DaysAhead, &r.AutoConfirm)
	if errors.Is(err, pgx.ErrNoRows) {
		return Rules{}, errors.New("booking: the settings record is missing")
	}
	if err != nil {
		return Rules{}, err
	}
	r.Open, _ = Clock(open)
	r.Close, _ = Clock(closes)
	return r, nil
}

// loadTherapists is every therapist in the team's order, or only the one named.
func loadTherapists(ctx context.Context, q records.Querier, only string, lock bool) ([]Therapist, error) {
	var b strings.Builder
	b.WriteString(`SELECT id, categories, status, days, days_off, to_char(shift_start, 'HH24:MI'), to_char(shift_end, 'HH24:MI') FROM therapists`)
	args := []any{}
	if only != "" {
		b.WriteString(` WHERE id = $1`)
		args = append(args, only)
	}
	b.WriteString(` ORDER BY position, id` + share(lock))
	rows, err := q.Query(ctx, b.String(), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Therapist{}
	for rows.Next() {
		var t Therapist
		var status, from, to string
		if err := rows.Scan(&t.ID, &t.Categories, &status, &t.Days, &t.DaysOff, &from, &to); err != nil {
			return nil, err
		}
		t.Away = status == "away"
		t.ShiftStart, _ = Clock(from)
		t.ShiftEnd, _ = Clock(to)
		out = append(out, t)
	}
	return out, rows.Err()
}

// loadTreatment is the treatment, or nil when there is no such id.
func loadTreatment(ctx context.Context, q records.Querier, id string, lock bool) (*Treatment, error) {
	var t Treatment
	var status string
	var b strings.Builder
	b.WriteString(`SELECT id, category, status, minutes, price, minutes_long, price_long FROM treatments WHERE id = $1` + share(lock))
	err := q.QueryRow(ctx, b.String(), id).Scan(&t.ID, &t.Category, &status, &t.Minutes, &t.Price, &t.MinutesLong, &t.PriceLong)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil //nolint:nilnil // no such treatment is an answer, not a failure
	}
	if err != nil {
		return nil, err
	}
	t.Live = status == "live"
	return &t, nil
}

// loadHeld is the live bookings of the therapists from the day before `from`
// to the day after `to`, by therapist: a gap can reach across midnight. Only
// when, whose and how long — nothing about the guest is selected. A booking
// named in except is left out, for the owner's change of that booking.
func loadHeld(ctx context.Context, q records.Querier, ids []string, from, to, except string) (map[string][]Held, error) {
	held := map[string][]Held{}
	if len(ids) == 0 {
		return held, nil
	}
	rows, err := q.Query(ctx, `SELECT therapist, starts_at, ends_at FROM bookings
		WHERE therapist = ANY($1::text[]) AND date BETWEEN ($2::text)::date - 1 AND ($3::text)::date + 1
		  AND status IN ('pending', 'confirmed', 'completed') AND id <> $4::text`, ids, from, to, except)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var h Held
		if err := rows.Scan(&id, &h.Start, &h.End); err != nil {
			return nil, err
		}
		held[id] = append(held[id], h)
	}
	return held, rows.Err()
}

// AvailQuery is a free-times request whose shape the handler has already read.
// Problems are the failures of that reading; the references are judged here.
type AvailQuery struct {
	Minutes, Days              int
	From, Treatment, Therapist string
	Problems                   []apikit.Detail
}

func problem(field, code, message string) apikit.Detail {
	return apikit.Detail{Field: field, Code: code, Message: message}
}

// Availability answers the free and taken starts of the therapists over the
// days asked, from the same rules a booking is judged by.
func (s *Store) Availability(ctx context.Context, q AvailQuery) (Answer, error) {
	problems := slices.Clone(q.Problems)
	var tm *Treatment
	if q.Treatment != "" {
		t, err := loadTreatment(ctx, s.pool, q.Treatment, false)
		if err != nil {
			return Answer{}, err
		}
		switch {
		case t == nil:
			problems = append(problems, problem("treatment", "UNKNOWN_REFERENCE", "There is no treatment "+q.Treatment+"."))
		case !t.Live:
			problems = append(problems, problem("treatment", "TREATMENT_NOT_BOOKABLE", "That treatment is not taking bookings."))
		default:
			tm = t
			if _, ok := t.PriceFor(q.Minutes); !ok && (q.Minutes == 60 || q.Minutes == 90) {
				problems = append(problems, problem("minutes", "NOT_ONE_OF", "That treatment is not offered at that length."))
			}
		}
	}
	var team []Therapist
	if q.Therapist != "" {
		one, err := loadTherapists(ctx, s.pool, q.Therapist, false)
		if err != nil {
			return Answer{}, err
		}
		switch {
		case len(one) == 0:
			problems = append(problems, problem("therapist", "UNKNOWN_REFERENCE", "There is no therapist "+q.Therapist+"."))
		case tm != nil && !slices.Contains(one[0].Categories, tm.Category):
			problems = append(problems, problem("therapist", "NOT_ONE_OF", "That therapist does not give this kind of care."))
		}
		team = one
	}
	if len(problems) > 0 {
		return Answer{}, apikit.Invalid(problems...)
	}
	if q.Therapist == "" {
		all, err := loadTherapists(ctx, s.pool, "", false)
		if err != nil {
			return Answer{}, err
		}
		team = all
	}
	if tm != nil {
		team = slices.DeleteFunc(team, func(t Therapist) bool { return t.Away || !slices.Contains(t.Categories, tm.Category) })
	}
	ids := make([]string, len(team))
	for i, t := range team {
		ids[i] = t.ID
	}
	rules, err := loadRules(ctx, s.pool, false)
	if err != nil {
		return Answer{}, err
	}
	last, err := bizclockDay(q.From, q.Days-1)
	if err != nil {
		return Answer{}, err
	}
	held, err := loadHeld(ctx, s.pool, ids, q.From, last, "")
	if err != nil {
		return Answer{}, err
	}
	return Assemble(rules, team, tm, q.Minutes, q.From, q.Days, held, bizclock.Now(), bizclock.Zone())
}

func conflict(c Code) *apikit.Error {
	return apikit.E(http.StatusConflict, apikit.CodeConflict, c.Message(), problem(c.Field(), string(c), c.Message()))
}
