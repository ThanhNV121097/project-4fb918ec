package records

import (
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/apikit"
)

// Paging limits (DATA-002).
const (
	DefaultLimit = 12
	MaxLimit     = 100
	maxPage      = 1_000_000
	maxQuery     = 200
	maxWords     = 8
)

// Plan is a list request turned into SQL pieces. Table and column names come
// from the registry only; every request value is a bound parameter.
type Plan struct {
	Page, Limit int
	Where       string // "" or " WHERE ..."
	Args        []any
	Order       string
}

// Own narrows the plan to the rows of one account, by the uuid in column.
// The value is the session's, never a request's.
func (p *Plan) Own(column, userID string) {
	p.Args = append(p.Args, userID)
	cond := `"` + column + `" = $` + strconv.Itoa(len(p.Args)) + "::uuid"
	if p.Where == "" {
		p.Where = " WHERE " + cond
	} else {
		p.Where += " AND " + cond
	}
}

var clockRe = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)

type planner struct {
	c     *Collection
	zone  *time.Location
	conds []string
	args  []any
	det   []apikit.Detail
}

func (p *planner) arg(v any) string {
	p.args = append(p.args, v)
	return "$" + strconv.Itoa(len(p.args))
}

func (p *planner) bad(field, code, msg string) {
	p.det = append(p.det, apikit.Detail{Field: field, Code: code, Message: msg})
}

// lookup finds a field by key, including the two every record has.
func (p *planner) lookup(key string) (Field, bool) {
	switch key {
	case "id":
		return Field{Key: "id", Column: "id", Kind: Text}, true
	case "_source":
		return Field{Key: "_source", Column: "source", Kind: Text}, true
	}
	return p.c.Field(key)
}

// ParsePlan reads a list request's query string. A name the collection does
// not hold is refused with 422 and named; empty values filter nothing.
func ParsePlan(c *Collection, v url.Values, zone *time.Location) (Plan, *apikit.Error) {
	p := &planner{c: c, zone: zone}
	plan := Plan{Page: 1, Limit: DefaultLimit}

	keys := make([]string, 0, len(v))
	for k := range v {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	for _, k := range keys {
		switch k {
		case "page":
			plan.Page = p.number(k, v[k], 1, maxPage, 1)
		case "limit":
			plan.Limit = p.number(k, v[k], DefaultLimit, MaxLimit, DefaultLimit)
		case "q", "search", "sort":
		default:
			p.filter(k, v[k])
		}
	}
	p.words(v)
	order := p.order(v)
	if len(p.det) > 0 {
		return Plan{}, apikit.Invalid(p.det...)
	}
	if len(p.conds) > 0 {
		plan.Where = " WHERE " + strings.Join(p.conds, " AND ")
	}
	plan.Args = p.args
	plan.Order = order
	return plan, nil
}

// number reads page or limit: below 1 is the fallback, above max is max.
func (p *planner) number(key string, vals []string, fallback, max, below int) int {
	s := first(vals)
	if s == "" {
		return fallback
	}
	n, err := strconv.Atoi(s)
	if err != nil {
		p.bad(key, "INVALID_TYPE", key+" must be a whole number.")
		return fallback
	}
	switch {
	case n < 1:
		return below
	case n > max:
		return max
	}
	return n
}

func first(vals []string) string {
	for _, s := range vals {
		if s = strings.TrimSpace(s); s != "" {
			return s
		}
	}
	return ""
}

func nonEmpty(vals []string) []string {
	var out []string
	for _, s := range vals {
		if strings.TrimSpace(s) != "" {
			out = append(out, s)
		}
	}
	return out
}

func (p *planner) filter(key string, vals []string) {
	if f, ok := p.lookup(key); ok {
		p.equals(key, f, nonEmpty(vals))
		return
	}
	for _, suffix := range []string{"_from", "_to"} {
		if stem, ok := strings.CutSuffix(key, suffix); ok {
			if f, ok := p.lookup(stem); ok {
				p.bound(key, f, suffix == "_from", first(vals))
				return
			}
		}
	}
	p.bad(key, "UNKNOWN_FIELD", key+" is not a field of "+p.c.Name+".")
}

func col(f Field) string { return `"` + f.Column + `"` }

func (p *planner) equals(key string, f Field, vals []string) {
	if len(vals) == 0 {
		return
	}
	if f.Kind == Instant {
		p.bad(key, "INVALID_TYPE", "Filter "+key+" with "+key+"_from and "+key+"_to.")
		return
	}
	switch f.Kind {
	case List:
		p.conds = append(p.conds, col(f)+" && "+p.arg(vals)+"::text[]")
	case Int, Price:
		nums := make([]int64, 0, len(vals))
		for _, s := range vals {
			n, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
			if err != nil {
				p.bad(key, "INVALID_TYPE", key+" must be a whole number.")
				return
			}
			nums = append(nums, n)
		}
		p.conds = append(p.conds, col(f)+" = ANY("+p.arg(nums)+"::bigint[])")
	case Bool:
		bools := make([]bool, 0, len(vals))
		for _, s := range vals {
			b, err := strconv.ParseBool(strings.TrimSpace(s))
			if err != nil {
				p.bad(key, "INVALID_TYPE", key+" must be true or false.")
				return
			}
			bools = append(bools, b)
		}
		p.conds = append(p.conds, col(f)+" = ANY("+p.arg(bools)+"::boolean[])")
	case Date:
		for _, s := range vals {
			if _, err := time.Parse(time.DateOnly, strings.TrimSpace(s)); err != nil {
				p.bad(key, "INVALID_TYPE", key+" must be a day written YYYY-MM-DD.")
				return
			}
		}
		p.conds = append(p.conds, col(f)+" = ANY(("+p.arg(vals)+"::text[])::date[])")
	case Time:
		for _, s := range vals {
			if !clockRe.MatchString(strings.TrimSpace(s)) {
				p.bad(key, "INVALID_TYPE", key+" must be a time written HH:MM.")
				return
			}
		}
		p.conds = append(p.conds, col(f)+" = ANY(("+p.arg(vals)+"::text[])::time[])")
	default:
		p.conds = append(p.conds, col(f)+" = ANY("+p.arg(vals)+"::text[])")
	}
}

func (p *planner) bound(key string, f Field, from bool, s string) {
	if s == "" {
		return
	}
	op := "<="
	if from {
		op = ">="
	}
	switch f.Kind {
	case Int, Price:
		n, err := strconv.ParseInt(s, 10, 64)
		if err != nil {
			p.bad(key, "INVALID_FORMAT", key+" must be a whole number.")
			return
		}
		p.conds = append(p.conds, col(f)+" "+op+" "+p.arg(n)+"::bigint")
	case Date:
		if _, err := time.Parse(time.DateOnly, s); err != nil {
			p.bad(key, "INVALID_FORMAT", key+" must be a day written YYYY-MM-DD.")
			return
		}
		p.conds = append(p.conds, col(f)+" "+op+" ("+p.arg(s)+"::text)::date")
	case Time:
		if !clockRe.MatchString(s) {
			p.bad(key, "INVALID_FORMAT", key+" must be a time written HH:MM.")
			return
		}
		p.conds = append(p.conds, col(f)+" "+op+" ("+p.arg(s)+"::text)::time")
	case Instant:
		t, err := p.moment(s, from)
		if err != nil {
			p.bad(key, "INVALID_FORMAT", key+" must be a day (YYYY-MM-DD) or an RFC 3339 moment.")
			return
		}
		p.conds = append(p.conds, col(f)+" "+op+" "+p.arg(t)+"::timestamptz")
	default:
		p.bad(key, "INVALID_TYPE", key+" cannot be used as a range: "+f.Key+" is not a number, price or date.")
	}
}

// moment reads a day as its first or last instant on the business's clock, or
// a full RFC 3339 moment as given.
func (p *planner) moment(s string, from bool) (time.Time, error) {
	if d, err := time.ParseInLocation(time.DateOnly, s, p.zone); err == nil {
		if from {
			return d, nil
		}
		return d.AddDate(0, 0, 1).Add(-time.Microsecond), nil
	}
	return time.Parse(time.RFC3339, s)
}

// words adds the q search: every word found, in any searched field, ignoring
// capitals and accents. strpos, not LIKE, so % and _ are plain characters.
func (p *planner) words(v url.Values) {
	q := first(v["q"])
	fields := p.searchFields(v)
	if q == "" {
		return
	}
	if utf8.RuneCountInString(q) > maxQuery {
		p.bad("q", "TOO_LONG", "q is longer than 200 characters.")
		return
	}
	words := strings.Fields(q)
	if len(words) > maxWords {
		words = words[:maxWords]
	}
	if len(fields) == 0 {
		p.conds = append(p.conds, "false")
		return
	}
	pieces := make([]string, 0, len(fields))
	for _, f := range fields {
		if f.Kind == List {
			pieces = append(pieces, "array_to_string("+col(f)+", ' ')")
		} else {
			pieces = append(pieces, col(f))
		}
	}
	hay := "fold_text(concat_ws(' ', " + strings.Join(pieces, ", ") + "))"
	for _, w := range words {
		p.conds = append(p.conds, "strpos("+hay+", fold_text("+p.arg(w)+"::text)) > 0")
	}
}

func (p *planner) searchFields(v url.Values) []Field {
	named := v["search"]
	if len(nonEmpty(named)) == 0 {
		return p.c.searchable()
	}
	var out []Field
	for _, group := range named {
		for _, name := range strings.Split(group, ",") {
			name = strings.TrimSpace(name)
			if name == "" {
				continue
			}
			f, ok := p.c.Field(name)
			switch {
			case !ok:
				p.bad(name, "UNKNOWN_FIELD", name+" is not a field of "+p.c.Name+".")
			case f.Kind != Text && f.Kind != Long && f.Kind != List:
				p.bad(name, "INVALID_TYPE", name+" is not a text field, so it cannot be searched.")
			default:
				out = append(out, f)
			}
		}
	}
	return out
}

// order is the ORDER BY: the design's own order unless a sort is asked for.
func (p *planner) order(v url.Values) string {
	s := first(v["sort"])
	if s == "" {
		return `"position", "id"`
	}
	name, desc := strings.CutPrefix(s, "-")
	f, ok := p.lookup(name)
	if !ok {
		p.bad(name, "UNKNOWN_FIELD", name+" is not a field of "+p.c.Name+", so it cannot be sorted.")
		return ""
	}
	dir := " ASC"
	if desc {
		dir = " DESC"
	}
	var b strings.Builder
	if f.Kind == Text || f.Kind == Long {
		b.WriteString("fold_text(" + col(f) + ")" + dir + " NULLS LAST, ")
	}
	b.WriteString(col(f) + dir + " NULLS LAST, \"id\" ASC")
	return b.String()
}
