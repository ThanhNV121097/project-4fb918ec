package booking

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/records"
	"github.com/jackc/pgx/v5"
)

// The two reasons a customer's cancel is refused with 409.
const (
	NotLive      Code = "NOT_LIVE"
	CutoffPassed Code = "CUTOFF_PASSED"
)

// CancelCheck returns "" when a booking may be cancelled by its customer, else
// the one code that refuses it. A booking that is not waiting or confirmed is
// NOT_LIVE whatever its time; one that starts less than cancelHours from now
// (a start already past included) is CUTOFF_PASSED. Exactly at the cut-off is
// allowed.
func CancelCheck(status string, startsAt, now time.Time, cancelHours int) Code {
	if status != "pending" && status != "confirmed" {
		return NotLive
	}
	if startsAt.Sub(now) < time.Duration(cancelHours)*time.Hour {
		return CutoffPassed
	}
	return ""
}

func cancelRefusal(c Code) *apikit.Error {
	field, msg := "start", "It is too late to cancel this booking online."
	if c == NotLive {
		field, msg = "status", "Only a waiting or confirmed booking can be cancelled."
	}
	return apikit.E(http.StatusConflict, apikit.CodeConflict, msg, problem(field, string(c), msg))
}

// Owns says whether the booking exists and belongs to the account. A booking
// of somebody else and one that is not there are the same answer.
func (s *Store) Owns(ctx context.Context, userID, id string) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM bookings WHERE id = $1 AND user_id = $2::uuid)`, id, userID).Scan(&ok)
	return ok, err
}

// Cancel sets the account's booking to cancelled, or says why not. The row is
// locked first, so two cancels of one booking queue and the second reads the
// first's result. Nothing but status and updated_at is written.
func (s *Store) Cancel(ctx context.Context, userID, id string) (records.Record, error) {
	c, err := bookings()
	if err != nil {
		return nil, err
	}
	t, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = t.Rollback(ctx) }()

	var status string
	var startsAt time.Time
	err = t.QueryRow(ctx, `SELECT status, starts_at FROM bookings WHERE id = $1 AND user_id = $2::uuid FOR UPDATE`, id, userID).Scan(&status, &startsAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apikit.NotFound()
	}
	if err != nil {
		return nil, err
	}
	var hours int
	if err := t.QueryRow(ctx, `SELECT cancel_hours FROM settings WHERE id = 'spa' FOR SHARE`).Scan(&hours); err != nil {
		return nil, err
	}
	now := bizclock.Now()
	if code := CancelCheck(status, startsAt, now, hours); code != "" {
		return nil, cancelRefusal(code)
	}
	rec, err := c.Read(t.QueryRow(ctx, `UPDATE bookings SET status = 'cancelled', updated_at = $2::timestamptz WHERE id = $1 RETURNING `+c.ReturningList(), id, now))
	if err != nil {
		return nil, err
	}
	if err := t.Commit(ctx); err != nil {
		return nil, err
	}
	return rec, nil
}
