package records

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"math"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/bizclock"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	maxListEntries = 50
	maxListEntry   = 300
	maxPrice       = 1_000_000_000_000
	maxURL         = 500
	slugMax        = 72
	slugTries      = 5
)

var weekdaySet = map[string]bool{"mon": true, "tue": true, "wed": true, "thu": true, "fri": true, "sat": true, "sun": true}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

// foldFrom and foldTo are the letters fold_text (migration 1) maps; the slug
// of a new record's id folds with the same two.
const (
	foldFrom = "àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ"
	foldTo   = "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd"
)

func label(key string) string {
	s := strings.TrimPrefix(strings.ReplaceAll(key, "_", " "), " ")
	if s == "" {
		return key
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

func detail(f Field, code, msg string) apikit.Detail {
	return apikit.Detail{Field: f.Key, Code: code, Message: msg}
}

// ignored are keys a form sends back with the whole record and the server
// never takes from a caller.
func ignored(key string) bool { return key == "id" || key == "updated_at" || key == "_source" }

// Validate judges a write's body. base is what the record holds (or its
// defaults on an add); the returned values are the typed, trimmed ones to
// store, keyed by field. Every failing field is reported, not the first.
func (c *Collection) Validate(in map[string]any, base Record, create bool) (map[string]any, []apikit.Detail) {
	out := map[string]any{}
	var det []apikit.Detail

	keys := make([]string, 0, len(in))
	for k := range in {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		if _, ok := c.Field(k); !ok && !ignored(k) {
			det = append(det, apikit.Detail{Field: k, Code: "UNKNOWN_FIELD", Message: k + " is not a field of " + c.Name + "."})
		}
	}

	for _, f := range c.Fields {
		if f.ReadOnly {
			continue
		}
		raw, sent := in[f.Key]
		if !sent {
			if create && f.Required {
				det = append(det, detail(f, "REQUIRED", label(f.Key)+" is needed."))
			}
			continue
		}
		v, keep, d := f.judge(raw, create)
		if d != nil {
			det = append(det, *d)
			continue
		}
		if keep {
			out[f.Key] = v
		}
	}
	if len(det) > 0 {
		return nil, det
	}
	merged := Record{}
	for k, v := range base {
		merged[k] = v
	}
	for k, v := range out {
		merged[k] = v
	}
	return out, c.cross(merged)
}

// judge checks one sent value. keep is false when the value says "not given"
// and the column's default applies.
func (f Field) judge(raw any, create bool) (value any, keep bool, d *apikit.Detail) {
	fail := func(code, msg string) (any, bool, *apikit.Detail) {
		x := detail(f, code, msg)
		return nil, false, &x
	}
	if raw == nil {
		if f.Nullable {
			return nil, true, nil
		}
		return fail("REQUIRED", label(f.Key)+" is needed.")
	}
	// A management form sends "" for a box left empty.
	if s, ok := raw.(string); ok && strings.TrimSpace(s) == "" {
		switch {
		case f.Nullable:
			return nil, true, nil
		case f.Required:
			return fail("REQUIRED", label(f.Key)+" is needed.")
		case f.Kind == Int || f.Kind == Price || f.Kind == Bool || f.Kind == Date || f.Kind == Time || len(f.Options) > 0:
			if f.Default != nil && !create {
				return f.Default, true, nil
			}
			return nil, false, nil
		}
	}
	switch f.Kind {
	case Text, Long, Image, Ref:
		s, ok := raw.(string)
		if !ok {
			return fail("INVALID_TYPE", label(f.Key)+" must be text.")
		}
		s = strings.TrimSpace(s)
		if f.Max > 0 && utf8.RuneCountInString(s) > f.Max {
			return fail("TOO_LONG", label(f.Key)+" is longer than "+strconv.Itoa(f.Max)+" characters.")
		}
		if len(f.Options) > 0 && !has(f.Options, s) {
			return fail("NOT_ONE_OF", label(f.Key)+" must be one of: "+strings.Join(f.Options, ", ")+".")
		}
		if f.Kind == Image && s != "" && !pictureAddress(s) {
			return fail("INVALID_FORMAT", label(f.Key)+" must be empty, a path starting with /, or an http(s) address.")
		}
		return s, true, nil
	case Int, Price:
		n, ok := whole(raw)
		if !ok {
			return fail("INVALID_TYPE", label(f.Key)+" must be a whole number.")
		}
		if f.Kind == Price && (n < 0 || n > maxPrice) {
			return fail("OUT_OF_RANGE", label(f.Key)+" must be between 0 and 1,000,000,000,000.")
		}
		if len(f.IntOptions) > 0 && !hasInt(f.IntOptions, n) {
			return fail("NOT_ONE_OF", label(f.Key)+" is not one of the lengths offered.")
		}
		if f.HasRange && (n < f.Lo || n > f.Hi) {
			return fail("OUT_OF_RANGE", label(f.Key)+" must be between "+strconv.FormatInt(f.Lo, 10)+" and "+strconv.FormatInt(f.Hi, 10)+".")
		}
		return n, true, nil
	case Bool:
		b, ok := raw.(bool)
		if !ok {
			return fail("INVALID_TYPE", label(f.Key)+" must be true or false.")
		}
		return b, true, nil
	case List:
		return f.list(raw)
	case Date:
		s, ok := raw.(string)
		if !ok {
			return fail("INVALID_TYPE", label(f.Key)+" must be a day written YYYY-MM-DD.")
		}
		s = strings.TrimSpace(s)
		if _, err := time.Parse(time.DateOnly, s); err != nil {
			return fail("INVALID_FORMAT", label(f.Key)+" must be a real day written YYYY-MM-DD.")
		}
		return s, true, nil
	case Time:
		s, ok := raw.(string)
		if !ok {
			return fail("INVALID_TYPE", label(f.Key)+" must be a time written HH:MM.")
		}
		s = strings.TrimSpace(s)
		if !clockRe.MatchString(s) {
			return fail("INVALID_FORMAT", label(f.Key)+" must be a time written HH:MM, 24-hour.")
		}
		return s, true, nil
	}
	return fail("INVALID_TYPE", label(f.Key)+" cannot be set.")
}

func (f Field) list(raw any) (any, bool, *apikit.Detail) {
	fail := func(code, msg string) (any, bool, *apikit.Detail) {
		x := detail(f, code, msg)
		return nil, false, &x
	}
	items, ok := raw.([]any)
	if !ok {
		return fail("INVALID_TYPE", label(f.Key)+" must be a list of text.")
	}
	out := []string{}
	for _, it := range items {
		s, ok := it.(string)
		if !ok {
			return fail("INVALID_TYPE", label(f.Key)+" must be a list of text.")
		}
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		if utf8.RuneCountInString(s) > maxListEntry {
			return fail("TOO_LONG", "An entry of "+label(f.Key)+" is longer than 300 characters.")
		}
		if len(f.ListOptions) > 0 && !has(f.ListOptions, s) {
			return fail("NOT_ONE_OF", label(f.Key)+" may hold only: "+strings.Join(f.ListOptions, ", ")+".")
		}
		if f.Key == "days_off" {
			if _, err := time.Parse(time.DateOnly, s); err != nil {
				return fail("INVALID_FORMAT", "Each of "+label(f.Key)+" must be a real day written YYYY-MM-DD.")
			}
		}
		out = append(out, s)
	}
	if len(out) > maxListEntries {
		return fail("OUT_OF_RANGE", label(f.Key)+" holds at most 50 entries.")
	}
	return out, true, nil
}

func whole(raw any) (int64, bool) {
	n, ok := raw.(float64)
	if !ok || n != math.Trunc(n) || math.Abs(n) > 1<<53 {
		return 0, false
	}
	return int64(n), true
}

func has(set []string, s string) bool {
	for _, x := range set {
		if x == s {
			return true
		}
	}
	return false
}

func hasInt(set []int64, n int64) bool {
	for _, x := range set {
		if x == n {
			return true
		}
	}
	return false
}

// pictureAddress is what an image field may hold: a path of this site or an
// http(s) address. Never javascript: or data:, and never a "//host" path.
func pictureAddress(s string) bool {
	if strings.HasPrefix(s, "//") || strings.HasPrefix(s, `/\`) {
		return false
	}
	return strings.HasPrefix(s, "/") || strings.HasPrefix(s, "http://") || strings.HasPrefix(s, "https://")
}

func asInt(v any) int64 {
	n, _ := v.(int64)
	return n
}

func asString(v any) string {
	s, _ := v.(string)
	return s
}

// cross judges the pairs of fields that only make sense together, on the
// record as it will be stored.
func (c *Collection) cross(m Record) []apikit.Detail {
	var det []apikit.Detail
	switch c.Name {
	case "treatments":
		minutes, long, priceLong := asInt(m["minutes"]), asInt(m["minutes_long"]), asInt(m["price_long"])
		if long == 0 {
			if priceLong != 0 {
				det = append(det, apikit.Detail{Field: "price_long", Code: "OUT_OF_RANGE", Message: "Price long must be 0 when there is no longer length."})
			}
		} else {
			if long <= minutes {
				det = append(det, apikit.Detail{Field: "minutes_long", Code: "OUT_OF_RANGE", Message: "Minutes long must be more than the treatment's own length."})
			}
			if priceLong <= 0 {
				det = append(det, apikit.Detail{Field: "price_long", Code: "OUT_OF_RANGE", Message: "Price long is needed when a longer length is offered."})
			}
		}
	case "therapists":
		if asString(m["shift_end"]) <= asString(m["shift_start"]) {
			det = append(det, apikit.Detail{Field: "shift_end", Code: "OUT_OF_RANGE", Message: "Shift end must be after shift start."})
		}
	case "settings":
		if asString(m["close"]) <= asString(m["open"]) {
			det = append(det, apikit.Detail{Field: "close", Code: "OUT_OF_RANGE", Message: "Close must be after open."})
		}
	}
	return det
}

func (c *Collection) defaults() Record {
	m := Record{}
	for _, f := range c.Fields {
		if f.Default != nil {
			m[f.Key] = f.Default
		}
	}
	return m
}

// checkRefs refuses a reference to a record that does not exist.
func (c *Collection) checkRefs(ctx context.Context, q Querier, values map[string]any) ([]apikit.Detail, error) {
	var det []apikit.Detail
	check := func(f Field, target string, ids []string) error {
		if len(ids) == 0 {
			return nil
		}
		t, ok := Lookup(target)
		if !ok {
			return errors.New("records: no collection " + target)
		}
		var b strings.Builder
		b.WriteString(`SELECT "id" FROM ` + t.Table + ` WHERE "id" = ANY ($1::text[])`)
		rows, err := q.Query(ctx, b.String(), ids)
		if err != nil {
			return err
		}
		defer rows.Close()
		found := map[string]bool{}
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				return err
			}
			found[id] = true
		}
		if err := rows.Err(); err != nil {
			return err
		}
		for _, id := range ids {
			if !found[id] {
				det = append(det, detail(f, "UNKNOWN_REFERENCE", label(f.Key)+" names "+id+", which does not exist."))
				return nil
			}
		}
		return nil
	}
	for _, f := range c.Fields {
		v, ok := values[f.Key]
		if !ok || v == nil {
			continue
		}
		switch {
		case f.Kind == Ref:
			if s, _ := v.(string); s != "" {
				if err := check(f, f.Ref, []string{s}); err != nil {
					return nil, err
				}
			}
		case c.Name == "therapists" && f.Key == "categories":
			ids, _ := v.([]string)
			if err := check(f, "categories", ids); err != nil {
				return nil, err
			}
		}
	}
	return det, nil
}

func param(f Field, n string) string {
	switch f.Kind {
	case Date:
		return "(" + n + "::text)::date"
	case Time:
		return "(" + n + "::text)::time"
	case List:
		return n + "::text[]"
	case Int, Price:
		return n + "::bigint"
	case Bool:
		return n + "::boolean"
	}
	return n + "::text"
}

// storedValue turns a nullable empty reference or text into a database NULL.
func storedValue(f Field, v any) any {
	if v == nil {
		return nil
	}
	if s, ok := v.(string); ok && s == "" && f.Nullable {
		return nil
	}
	return v
}

// Create adds a record the server gives an id, a position and a stamp.
func (s *Store) Create(ctx context.Context, c *Collection, in map[string]any) (Record, error) {
	if c.Singleton {
		return nil, singleton()
	}
	values, det := c.Validate(in, c.defaults(), true)
	if len(det) > 0 {
		return nil, apikit.Invalid(det...)
	}
	if f, ok := c.Field("date"); ok && f.Kind == Date {
		if _, given := values["date"]; !given {
			values["date"] = bizclock.Today()
		}
	}
	refs, err := c.checkRefs(ctx, s.pool, values)
	if err != nil {
		return nil, err
	}
	if len(refs) > 0 {
		return nil, apikit.Invalid(refs...)
	}

	cols := []string{`"id"`, `"position"`}
	marks := []string{"$1::text", `COALESCE((SELECT max("position") + 1 FROM ` + c.Table + `), 0)`}
	args := []any{""}
	for _, f := range c.Fields {
		v, ok := values[f.Key]
		if !ok {
			continue
		}
		args = append(args, storedValue(f, v))
		cols = append(cols, col(f))
		marks = append(marks, param(f, "$"+strconv.Itoa(len(args))))
	}
	var b strings.Builder
	b.WriteString("INSERT INTO " + c.Table + " (" + strings.Join(cols, ", ") + ") VALUES (" + strings.Join(marks, ", ") + ") RETURNING " + c.selectList())

	seed := asString(values[c.SlugFrom])
	for try := 0; try < slugTries; try++ {
		args[0] = slug(seed, try > 0 || seed == "")
		d := c.dests()
		err := s.pool.QueryRow(ctx, b.String(), args...).Scan(c.targets(d)...)
		if err == nil {
			return c.record(d), nil
		}
		var pg *pgconn.PgError
		switch {
		case errors.As(err, &pg) && pg.Code == "23505" && strings.HasSuffix(pg.ConstraintName, "_pkey"):
			continue
		case errors.As(err, &pg) && pg.Code == "23503":
			return nil, referenceError(pg.ConstraintName, c)
		}
		return nil, err
	}
	return nil, errors.New("records: no free id after several tries")
}

// Update changes the keys sent and stamps updated_at, under a row lock so two
// changes to one record apply in the order they arrive.
func (s *Store) Update(ctx context.Context, c *Collection, id string, in map[string]any) (Record, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	stored, err := get(ctx, tx, c, id, true)
	if err != nil {
		return nil, err
	}
	values, det := c.Validate(in, stored, false)
	if len(det) > 0 {
		return nil, apikit.Invalid(det...)
	}
	refs, err := c.checkRefs(ctx, tx, values)
	if err != nil {
		return nil, err
	}
	if len(refs) > 0 {
		return nil, apikit.Invalid(refs...)
	}

	args := []any{id}
	var sets []string
	for _, f := range c.Fields {
		v, ok := values[f.Key]
		if !ok {
			continue
		}
		args = append(args, storedValue(f, v))
		sets = append(sets, col(f)+" = "+param(f, "$"+strconv.Itoa(len(args))))
	}
	sets = append(sets, `"updated_at" = now()`)
	var b strings.Builder
	b.WriteString("UPDATE " + c.Table + " SET " + strings.Join(sets, ", ") + ` WHERE "id" = $1 RETURNING ` + c.selectList())
	d := c.dests()
	if err := tx.QueryRow(ctx, b.String(), args...).Scan(c.targets(d)...); err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23503" {
			return nil, referenceError(pg.ConstraintName, c)
		}
		return nil, notFound(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return c.record(d), nil
}

// referenceError is the 422 of a foreign key the database refused, a backstop
// for a record deleted between the check and the write.
func referenceError(constraint string, c *Collection) *apikit.Error {
	key := strings.TrimPrefix(strings.TrimPrefix(constraint, "fk_"+c.Table+"_"), "fk_")
	return apikit.Invalid(apikit.Detail{Field: key, Code: "UNKNOWN_REFERENCE", Message: label(key) + " names a record that does not exist."})
}

func singleton() *apikit.Error {
	return apikit.E(http.StatusConflict, apikit.CodeConflict, "There is only one set of booking rules; change it instead.",
		apikit.Detail{Code: "SINGLETON", Message: "There is only one record in this collection."})
}

// Singleton is the 409 for adding to or deleting from a one-record collection.
func Singleton() *apikit.Error { return singleton() }

// slug is the id of a new record: the name with accents folded and anything
// but a-z and 0-9 turned into "-". A taken or empty slug gets 4 random hex
// characters after it.
func slug(from string, suffix bool) string {
	folded := strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		if i := strings.IndexRune(foldFrom, r); i >= 0 {
			return rune(foldTo[utf8.RuneCountInString(foldFrom[:i])])
		}
		return r
	}, strings.ToLower(from))
	s := strings.Trim(slugRe.ReplaceAllString(folded, "-"), "-")
	if len(s) > slugMax {
		s = strings.Trim(s[:slugMax], "-")
	}
	if s == "" {
		s = "item"
		suffix = true
	}
	if suffix {
		var b [2]byte
		_, _ = rand.Read(b[:])
		s += "-" + hex.EncodeToString(b[:])
	}
	return s
}
