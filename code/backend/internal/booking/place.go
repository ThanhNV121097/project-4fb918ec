package booking

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/records"
	"github.com/jackc/pgx/v5/pgconn"
)

// PerHour is how many bookings one customer may create in a trailing hour.
const PerHour = 20

// Booker is the signed-in customer, from the session and never from a request.
type Booker struct{ UserID, Email string }

// Request is what a customer chooses; everything else is the server's.
type Request struct {
	Treatment, Therapist, Date, Start string
	Minutes                           int
	Customer, Phone, Note             string
}

// TooMany is the refusal of a customer who has made PerHour bookings in the
// last hour; Wait is how long until the oldest of them leaves it.
type TooMany struct{ Wait time.Duration }

func (e *TooMany) Error() string { return "booking: too many bookings in the last hour" }

// problems judges every field's shape and the two references, in the order the
// fields are listed in the contract.
func (in Request) problems(tm Treatment, treatmentFound, therapistFound bool) []apikit.Detail {
	var d []apikit.Detail
	add := func(field, code, msg string) { d = append(d, problem(field, code, msg)) }
	switch {
	case in.Treatment == "":
		add("treatment", "REQUIRED", "Choose a treatment.")
	case !treatmentFound:
		add("treatment", "UNKNOWN_REFERENCE", "There is no treatment "+in.Treatment+".")
	case !tm.Live:
		add("treatment", "TREATMENT_NOT_BOOKABLE", "That treatment is not taking bookings.")
	}
	switch {
	case in.Minutes == 0:
		add("minutes", "REQUIRED", "Choose a length.")
	case in.Minutes != 60 && in.Minutes != 90:
		add("minutes", "NOT_ONE_OF", "A booking is 60 or 90 minutes.")
	}
	switch {
	case in.Therapist == "":
		add("therapist", "REQUIRED", "Choose a therapist.")
	case !therapistFound:
		add("therapist", "UNKNOWN_REFERENCE", "There is no therapist "+in.Therapist+".")
	}
	switch _, err := time.Parse(time.DateOnly, in.Date); {
	case in.Date == "":
		add("date", "REQUIRED", "Choose a day.")
	case err != nil:
		add("date", "INVALID_FORMAT", "The day must be a real day written YYYY-MM-DD.")
	}
	switch _, ok := Clock(in.Start); {
	case in.Start == "":
		add("start", "REQUIRED", "Choose a time.")
	case !ok:
		add("start", "INVALID_FORMAT", "The time must be written HH:MM, 24-hour.")
	}
	switch {
	case in.Customer == "":
		add("customer", "REQUIRED", "Add your name.")
	case utf8.RuneCountInString(in.Customer) > 80:
		add("customer", "TOO_LONG", "The name is longer than 80 characters.")
	}
	switch {
	case in.Phone == "":
		add("phone", "REQUIRED", "Add your phone number.")
	case utf8.RuneCountInString(in.Phone) > 30:
		add("phone", "TOO_LONG", "The phone number is longer than 30 characters.")
	}
	if utf8.RuneCountInString(in.Note) > 300 {
		add("note", "TOO_LONG", "The note is longer than 300 characters.")
	}
	return d
}

func (in Request) trimmed() Request {
	in.Treatment, in.Therapist = strings.TrimSpace(in.Treatment), strings.TrimSpace(in.Therapist)
	in.Date, in.Start = strings.TrimSpace(in.Date), strings.TrimSpace(in.Start)
	in.Customer, in.Phone, in.Note = strings.TrimSpace(in.Customer), strings.TrimSpace(in.Phone), strings.TrimSpace(in.Note)
	return in
}

// recent says whether a customer has already created PerHour bookings in the
// hour before now, and if so how long until the oldest leaves it. Any status
// counts; an attempt that was refused saved nothing and is not counted.
func recent(ctx context.Context, q records.Querier, userID string, now time.Time) (wait time.Duration, limited bool, err error) {
	rows, err := q.Query(ctx, `SELECT placed_at FROM bookings
		WHERE user_id = $1::uuid AND placed_at > $2::timestamptz - interval '1 hour'
		ORDER BY placed_at DESC LIMIT 20`, userID, now)
	if err != nil {
		return 0, false, err
	}
	defer rows.Close()
	var placed []time.Time
	for rows.Next() {
		var t time.Time
		if err := rows.Scan(&t); err != nil {
			return 0, false, err
		}
		placed = append(placed, t)
	}
	if err := rows.Err(); err != nil {
		return 0, false, err
	}
	if len(placed) < PerHour {
		return 0, false, nil
	}
	return placed[PerHour-1].Add(time.Hour).Sub(now), true, nil
}

// TooMany says whether the customer is over the hourly limit, before anything
// else about the request is read.
func (s *Store) TooMany(ctx context.Context, userID string) (wait time.Duration, limited bool, err error) {
	return recent(ctx, s.pool, userID, bizclock.Now())
}

type tx interface {
	records.Querier
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// lock takes a transaction-scoped advisory lock on a customer or a therapist.
// Always the customer first, then the therapist, so two requests never wait
// on each other in a circle. A hash collision only serialises two strangers.
func lock(ctx context.Context, t tx, kind, id string) error {
	_, err := t.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, kind+":"+id)
	return err
}

func bookings() (*records.Collection, error) {
	c, ok := records.Lookup("bookings")
	if !ok {
		return nil, errors.New("booking: the bookings collection is not registered")
	}
	return c, nil
}

func dayPlus(day string, plus int) (string, error) {
	d, err := time.ParseInLocation(time.DateOnly, day, bizclock.Zone())
	if err != nil {
		return "", err
	}
	return d.AddDate(0, 0, plus).Format(time.DateOnly), nil
}

func pgState(err error) (code, constraint string) {
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		return pg.Code, pg.ConstraintName
	}
	return "", ""
}

// refused maps what the database refused to the contract's answer, or hands
// the error back to be classified.
func refused(err error) error {
	code, constraint := pgState(err)
	switch {
	case code == "23P01":
		return conflict(TimeTaken)
	case code == "23503" && constraint == "fk_bookings_treatment":
		return apikit.Invalid(problem("treatment", "UNKNOWN_REFERENCE", "That treatment no longer exists."))
	case code == "23503" && constraint == "fk_bookings_therapist":
		return apikit.Invalid(problem("therapist", "UNKNOWN_REFERENCE", "That therapist no longer exists."))
	}
	return err
}

// Place saves a booking for a signed-in customer, or says why not. One
// transaction: the customer's lock, the hourly recount, the therapist's lock,
// then the rules are judged against what is held RIGHT NOW and the row is
// written, so two requests for one time leave one booking.
func (s *Store) Place(ctx context.Context, who Booker, in Request) (records.Record, error) {
	in = in.trimmed()
	c, err := bookings()
	if err != nil {
		return nil, err
	}
	var tm Treatment
	found := false
	if in.Treatment != "" {
		if tm, found, err = loadTreatment(ctx, s.pool, in.Treatment, false); err != nil {
			return nil, err
		}
	}
	known := false
	if in.Therapist != "" {
		one, err := loadTherapists(ctx, s.pool, in.Therapist, false)
		if err != nil {
			return nil, err
		}
		known = len(one) == 1
	}
	if det := in.problems(tm, found, known); len(det) > 0 {
		return nil, apikit.Invalid(det...)
	}

	t, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = t.Rollback(ctx) }()

	if err := lock(ctx, t, "customer", who.UserID); err != nil {
		return nil, err
	}
	now := bizclock.Now()
	wait, limited, err := recent(ctx, t, who.UserID, now)
	if err != nil {
		return nil, err
	}
	if limited {
		return nil, &TooMany{Wait: wait}
	}
	if err := lock(ctx, t, "therapist", in.Therapist); err != nil {
		return nil, err
	}
	rules, err := loadRules(ctx, t, true)
	if err != nil {
		return nil, err
	}
	team, err := loadTherapists(ctx, t, in.Therapist, true)
	if err != nil {
		return nil, err
	}
	locked, found, err := loadTreatment(ctx, t, in.Treatment, true)
	if err != nil {
		return nil, err
	}
	if len(team) == 0 || !found || !locked.Live {
		// Deleted or switched off between the first look and the locks.
		return nil, apikit.Invalid(in.problems(locked, found, len(team) == 1)...)
	}
	held, err := loadHeld(ctx, t, []string{in.Therapist}, in.Date, in.Date, "")
	if err != nil {
		return nil, err
	}
	loc := bizclock.Zone()
	if code := Evaluate(rules, team[0], &locked, in.Minutes, in.Date, in.Start, held[in.Therapist], now, loc); code != "" {
		return nil, conflict(code)
	}

	day, err := time.ParseInLocation(time.DateOnly, in.Date, loc)
	if err != nil {
		return nil, err
	}
	from, _ := Clock(in.Start)
	startAt := at(day, from, loc)
	endAt := startAt.Add(time.Duration(in.Minutes) * time.Minute)
	price, _ := locked.PriceFor(in.Minutes)
	status := "pending"
	if rules.AutoConfirm {
		status = "confirmed"
	}

	var b strings.Builder
	b.WriteString(`WITH seq AS (SELECT nextval('booking_number_seq') AS n)
		INSERT INTO bookings (id, reference, user_id, customer, email, phone, note, treatment, minutes, therapist,
		                      date, start_time, end_time, starts_at, ends_at, price, status, placed_at, updated_at)
		SELECT 'bk-' || n::text, 'ST-' || n::text, $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text, $7::int, $8::text,
		       ($9::text)::date, ($10::text)::time, ($11::text)::time, $12::timestamptz, $13::timestamptz, $14::bigint, $15::text, $16::timestamptz, $16::timestamptz
		FROM seq RETURNING ` + c.ReturningList())
	rec, err := c.Read(t.QueryRow(ctx, b.String(),
		who.UserID, in.Customer, who.Email, in.Phone, in.Note, in.Treatment, in.Minutes, in.Therapist,
		in.Date, in.Start, ClockText(from+in.Minutes), startAt, endAt, price, status, now))
	if err != nil {
		return nil, refused(err)
	}
	if err := t.Commit(ctx); err != nil {
		return nil, err
	}
	return rec, nil
}

func text(v any) string {
	s, _ := v.(string)
	return s
}

func whole(v any) int {
	n, _ := v.(int64)
	return int(n)
}

var live = map[string]bool{"pending": true, "confirmed": true, "completed": true}

// Change is the owner's edit of a booking. Only the keys sent change; the
// price, the reference, the account and the placing time stay as stored. The
// day, the start and the end are re-derived together. Of the booking rules
// only one applies to the owner: two live bookings of one therapist never
// overlap.
func (s *Store) Change(ctx context.Context, id string, in map[string]any) (records.Record, error) {
	c, err := bookings()
	if err != nil {
		return nil, err
	}
	t, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = t.Rollback(ctx) }()

	peek, err := records.Fetch(ctx, t, c, id, false)
	if err != nil {
		return nil, err
	}
	therapist := text(peek["therapist"])
	if v, ok := in["therapist"].(string); ok && strings.TrimSpace(v) != "" {
		therapist = strings.TrimSpace(v)
	}
	if err := lock(ctx, t, "therapist", therapist); err != nil {
		return nil, err
	}
	stored, err := records.Fetch(ctx, t, c, id, true)
	if err != nil {
		return nil, err
	}
	values, det := c.Validate(in, stored, false)
	if len(det) > 0 {
		return nil, apikit.Invalid(det...)
	}
	refs, err := c.CheckRefs(ctx, t, values)
	if err != nil {
		return nil, err
	}
	if len(refs) > 0 {
		return nil, apikit.Invalid(refs...)
	}
	next := func(key string) any {
		if v, ok := values[key]; ok {
			return v
		}
		return stored[key]
	}
	moved := false
	for _, key := range []string{"therapist", "date", "start", "minutes", "status"} {
		moved = moved || next(key) != stored[key]
	}

	loc := bizclock.Zone()
	day, err := time.ParseInLocation(time.DateOnly, text(next("date")), loc)
	if err != nil {
		return nil, err
	}
	from, _ := Clock(text(next("start")))
	minutes := whole(next("minutes"))
	if from+minutes >= 24*60 {
		return nil, apikit.Invalid(problem("start", "OUT_OF_RANGE", "The booking must end before midnight."))
	}
	startAt := at(day, from, loc)
	endAt := startAt.Add(time.Duration(minutes) * time.Minute)
	status := text(next("status"))

	if moved && live[status] {
		held, err := loadHeld(ctx, t, []string{text(next("therapist"))}, text(next("date")), text(next("date")), id)
		if err != nil {
			return nil, err
		}
		for _, h := range held[text(next("therapist"))] {
			if startAt.Before(h.End) && h.Start.Before(endAt) {
				return nil, conflict(TimeTaken)
			}
		}
	}
	if _, err := t.Exec(ctx, `UPDATE bookings SET customer = $2::text, email = $3::text, phone = $4::text, note = $5::text,
			treatment = $6::text, minutes = $7::int, therapist = $8::text, date = ($9::text)::date,
			start_time = ($10::text)::time, end_time = ($11::text)::time, starts_at = $12::timestamptz, ends_at = $13::timestamptz,
			status = $14::text, updated_at = $15::timestamptz
		WHERE id = $1`,
		id, text(next("customer")), text(next("email")), text(next("phone")), text(next("note")),
		text(next("treatment")), minutes, text(next("therapist")), text(next("date")),
		text(next("start")), ClockText(from+minutes), startAt, endAt, status, bizclock.Now()); err != nil {
		return nil, refused(err)
	}
	rec, err := records.Fetch(ctx, t, c, id, false)
	if err != nil {
		return nil, err
	}
	if err := t.Commit(ctx); err != nil {
		return nil, err
	}
	return rec, nil
}
