package records

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Record is one row as the API serves it: the field names the design's files used.
type Record map[string]any

// Store reads and writes the collections.
type Store struct{ pool *pgxpool.Pool }

// NewStore is the store over pool.
func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Querier is what a pool and a transaction share.
type Querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// selectList is the SELECT list in a fixed order: id, source, then every field.
// Dates and times come out as the text the files used.
func (c *Collection) selectList() string {
	parts := []string{`"id"`, `"source"`}
	for _, f := range c.Fields {
		switch f.Kind {
		case Date:
			parts = append(parts, `to_char("`+f.Column+`", 'YYYY-MM-DD')`)
		case Time:
			parts = append(parts, `to_char("`+f.Column+`", 'HH24:MI')`)
		default:
			parts = append(parts, col(f))
		}
	}
	return strings.Join(parts, ", ")
}

type scanned struct {
	id, source string
	values     []any
}

func (c *Collection) dests() *scanned {
	s := &scanned{values: make([]any, len(c.Fields))}
	for i, f := range c.Fields {
		switch f.Kind {
		case Bool:
			s.values[i] = new(bool)
		case Int, Price:
			s.values[i] = new(*int64)
		case List:
			s.values[i] = new([]string)
		case Instant:
			s.values[i] = new(time.Time)
		default:
			s.values[i] = new(*string)
		}
	}
	return s
}

func (c *Collection) targets(s *scanned) []any {
	return append([]any{&s.id, &s.source}, s.values...)
}

func (c *Collection) record(s *scanned) Record {
	out := Record{"id": s.id, "_source": s.source}
	for i, f := range c.Fields {
		switch d := s.values[i].(type) {
		case *bool:
			out[f.Key] = *d
		case **int64:
			if *d == nil {
				out[f.Key] = nil
			} else {
				out[f.Key] = **d
			}
		case *[]string:
			if *d == nil {
				out[f.Key] = []string{}
			} else {
				out[f.Key] = *d
			}
		case *time.Time:
			out[f.Key] = d.In(bizclock.Zone()).Format(time.RFC3339)
		case **string:
			if *d == nil {
				out[f.Key] = nil
			} else {
				out[f.Key] = **d
			}
		}
	}
	return out
}

func notFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apikit.NotFound()
	}
	return err
}

// List answers one page and the count of every match.
func (s *Store) List(ctx context.Context, c *Collection, p Plan) ([]Record, int, error) {
	var count strings.Builder
	count.WriteString("SELECT count(*) FROM " + c.Table + p.Where)
	var total int
	if err := s.pool.QueryRow(ctx, count.String(), p.Args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	var q strings.Builder
	q.WriteString("SELECT " + c.selectList() + " FROM " + c.Table + p.Where + " ORDER BY " + p.Order)
	args := append([]any{}, p.Args...)
	args = append(args, int64(p.Limit), int64(p.Page-1)*int64(p.Limit))
	q.WriteString(" LIMIT $" + strconv.Itoa(len(args)-1) + " OFFSET $" + strconv.Itoa(len(args)))
	rows, err := s.pool.Query(ctx, q.String(), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := []Record{}
	for rows.Next() {
		d := c.dests()
		if err := rows.Scan(c.targets(d)...); err != nil {
			return nil, 0, err
		}
		items = append(items, c.record(d))
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// Get is one record, or a 404.
func (s *Store) Get(ctx context.Context, c *Collection, id string) (Record, error) {
	return get(ctx, s.pool, c, id, false)
}

func get(ctx context.Context, q Querier, c *Collection, id string, lock bool) (Record, error) {
	var b strings.Builder
	b.WriteString("SELECT " + c.selectList() + " FROM " + c.Table + ` WHERE "id" = $1`)
	if lock {
		b.WriteString(" FOR UPDATE")
	}
	d := c.dests()
	if err := q.QueryRow(ctx, b.String(), id).Scan(c.targets(d)...); err != nil {
		return nil, notFound(err)
	}
	return c.record(d), nil
}

// GetOwned is one record of the account userID, or a 404: a record of another
// account answers exactly as an id that does not exist.
func (s *Store) GetOwned(ctx context.Context, c *Collection, id, userID string) (Record, error) {
	var b strings.Builder
	b.WriteString("SELECT " + c.selectList() + " FROM " + c.Table + ` WHERE "id" = $1 AND "user_id" = $2::uuid`)
	d := c.dests()
	if err := s.pool.QueryRow(ctx, b.String(), id, userID).Scan(c.targets(d)...); err != nil {
		return nil, notFound(err)
	}
	return c.record(d), nil
}

// Fetch is one record read through q, locked FOR UPDATE when lock is set; a
// record that is not there is a 404.
func Fetch(ctx context.Context, q Querier, c *Collection, id string, lock bool) (Record, error) {
	return get(ctx, q, c, id, lock)
}

// ReturningList is the column list of a RETURNING clause that Read understands.
func (c *Collection) ReturningList() string { return c.selectList() }

// Read turns one row selected with ReturningList into a record.
func (c *Collection) Read(row pgx.Row) (Record, error) {
	d := c.dests()
	if err := row.Scan(c.targets(d)...); err != nil {
		return nil, err
	}
	return c.record(d), nil
}

// CheckRefs names every reference of a write that points at a record that is not there.
func (c *Collection) CheckRefs(ctx context.Context, q Querier, values map[string]any) ([]apikit.Detail, error) {
	return c.checkRefs(ctx, q, values)
}

// Exists says whether the id is a record of the collection.
func (s *Store) Exists(ctx context.Context, c *Collection, id string) (bool, error) {
	var ok bool
	var b strings.Builder
	b.WriteString(`SELECT EXISTS (SELECT 1 FROM ` + c.Table + ` WHERE "id" = $1)`)
	err := s.pool.QueryRow(ctx, b.String(), id).Scan(&ok)
	return ok, err
}

// Delete removes one record. A record other records refer to is refused with
// 409 naming the kind that still uses it; nothing is deleted.
func (s *Store) Delete(ctx context.Context, c *Collection, id string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var b strings.Builder
	b.WriteString("DELETE FROM " + c.Table + ` WHERE "id" = $1`)
	tag, err := tx.Exec(ctx, b.String(), id)
	if err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23503" {
			return inUse(referencing(pg.ConstraintName))
		}
		return err
	}
	if tag.RowsAffected() == 0 {
		return apikit.NotFound()
	}
	// A therapist's list of kinds is text, not a foreign key: no constraint
	// refuses a kind some therapist still gives, so it is looked for by hand.
	if c.Name == "categories" {
		var n int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM therapists WHERE $1 = ANY (categories)`, id).Scan(&n); err != nil {
			return err
		}
		if n > 0 {
			return inUse("therapists")
		}
	}
	return tx.Commit(ctx)
}

// referencing is the table of a foreign key named fk_<table>_<column>.
func referencing(constraint string) string {
	rest := strings.TrimPrefix(constraint, "fk_")
	for _, c := range collections {
		if strings.HasPrefix(rest, c.Table+"_") {
			return c.Table
		}
	}
	if strings.HasPrefix(rest, "bookings_") {
		return "bookings"
	}
	return "records"
}

func inUse(kind string) *apikit.Error {
	return apikit.E(http.StatusConflict, apikit.CodeConflict, "Other records still use this one.",
		apikit.Detail{Field: kind, Code: "IN_USE", Message: "The " + kind + " that use it must be changed or removed first."})
}
