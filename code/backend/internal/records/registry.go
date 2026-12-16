// Package records is the schema-driven layer behind every collection the
// owner edits: what each one holds, how a list is asked for, how a write is
// judged. The collections are written out here by hand because the rules
// beyond schema.json (closed sets, ranges, cross-field pairs) live here, and
// registry_test.go fails when this and the front end's schema.json disagree.
package records

// Kind is how a field is stored and judged.
type Kind int

// The kinds of field.
const (
	Text    Kind = iota // short text
	Long                // longer text
	Image               // a picture address
	Int                 // a whole number
	Price               // whole VND
	Bool                // true or false
	List                // a list of text
	Ref                 // the id of a record of another collection
	Date                // YYYY-MM-DD
	Time                // HH:MM
	Instant             // a moment, served as RFC 3339 on the business's clock
)

// Field is one key of a record.
type Field struct {
	Key      string // the name on the wire, as the design's files wrote it
	Column   string
	Kind     Kind
	Required bool
	ReadOnly bool
	Hidden   bool
	Nullable bool
	Max      int // characters, for text; 0 for none
	Ref      string
	Search   bool // read by q when no search is named

	Options     []string // the closed set of a text field
	ListOptions []string // the closed set each entry of a list comes from
	IntOptions  []int64
	HasRange    bool
	Lo, Hi      int64
	Default     any // int64, bool or string; what the column holds when nothing is sent
}

// Collection is one table the API serves.
type Collection struct {
	Name      string
	Table     string
	Fields    []Field
	SlugFrom  string
	Singleton bool
	// Owned collections hold people's own records: every read needs a session,
	// and a customer's reads are held to the rows of their own account.
	Owned bool
}

type opt func(*Field)

func field(key string, kind Kind, max int, opts ...opt) Field {
	f := Field{Key: key, Column: key, Kind: kind, Max: max}
	for _, o := range opts {
		o(&f)
	}
	return f
}

func req() opt      { return func(f *Field) { f.Required = true } }
func readOnly() opt { return func(f *Field) { f.ReadOnly = true } }
func column(name string) opt {
	return func(f *Field) { f.Column = name }
}
func search() opt   { return func(f *Field) { f.Search = true } }
func nullable() opt { return func(f *Field) { f.Nullable = true } }
func hidden() opt   { return func(f *Field) { f.Hidden = true } }
func ref(c string) opt {
	return func(f *Field) { f.Ref = c }
}
func oneOf(v ...string) opt   { return func(f *Field) { f.Options = v } }
func ofList(v ...string) opt  { return func(f *Field) { f.ListOptions = v } }
func ints(v ...int64) opt     { return func(f *Field) { f.IntOptions = v } }
func def(v any) opt           { return func(f *Field) { f.Default = v } }
func between(lo, hi int64) opt {
	return func(f *Field) { f.HasRange, f.Lo, f.Hi = true, lo, hi }
}

var weekdays = []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}

func stamp() Field {
	f := field("updated_at", Instant, 40)
	f.ReadOnly = true
	return f
}

func invented() Field {
	f := field("_invented", List, 0, hidden())
	f.Column = "invented"
	return f
}

var collections = []*Collection{
	{
		Name: "treatments", Table: "treatments", SlugFrom: "name",
		Fields: []Field{
			field("image", Image, 500),
			field("name", Text, 60, req(), search()),
			field("category", Ref, 0, req(), ref("categories")),
			field("summary", Text, 110, search()),
			field("minutes", Int, 0, req(), ints(60, 90)),
			field("price", Price, 0, req()),
			field("minutes_long", Int, 0, ints(0, 60, 90), def(int64(0))),
			field("price_long", Price, 0, def(int64(0))),
			field("popular", Bool, 0, def(false)),
			field("tint", Int, 0, hidden(), between(0, 32767), def(int64(0))),
			field("status", Text, 0, oneOf("draft", "live"), def("draft")),
			field("description", Long, 600, search()),
			field("steps", List, 0),
			field("herbs", List, 0),
			field("good_for", List, 0),
			field("aftercare", Long, 400, search()),
			field("image_back", Image, 500),
			field("image_detail", Image, 500),
			stamp(),
			invented(),
		},
	},
	{
		Name: "categories", Table: "categories", SlugFrom: "name",
		Fields: []Field{
			field("name", Text, 40, req(), search()),
			field("blurb", Text, 140, search()),
			stamp(),
		},
	},
	{
		Name: "therapists", Table: "therapists", SlugFrom: "name",
		Fields: []Field{
			field("name", Text, 60, req(), search()),
			field("role", Text, 60, search()),
			field("bio", Long, 400, search()),
			field("joined", Int, 0, nullable(), between(2000, 2100)),
			field("categories", List, 0),
			field("status", Text, 0, oneOf("live", "away"), def("live")),
			field("days", List, 0, ofList(weekdays...)),
			field("shift_start", Time, 5, def("09:00")),
			field("shift_end", Time, 5, def("21:00")),
			field("days_off", List, 0),
			stamp(),
			invented(),
		},
	},
	{
		Name: "reviews", Table: "reviews", SlugFrom: "name",
		Fields: []Field{
			field("name", Text, 40, req(), search()),
			field("treatment", Ref, 0, nullable(), ref("treatments")),
			field("rating", Int, 0, req(), between(1, 5)),
			field("date", Date, 10),
			field("body", Long, 320, req(), search()),
			stamp(),
			invented(),
		},
	},
	{
		Name: "plans", Table: "plans", SlugFrom: "name",
		Fields: []Field{
			field("name", Text, 40, req(), search()),
			field("tagline", Text, 110, search()),
			field("visits", Int, 0, req(), between(1, 10000)),
			field("minutes", Int, 0, ints(60, 90), def(int64(60))),
			field("price", Price, 0, req()),
			field("valid_days", Int, 0, between(0, 10000), def(int64(0))),
			field("perks", List, 0),
			field("best_for", Text, 110, search()),
			field("featured", Bool, 0, def(false)),
			stamp(),
			invented(),
		},
	},
	{
		Name: "gallery", Table: "gallery", SlugFrom: "caption",
		Fields: []Field{
			field("image", Image, 500, req()),
			field("caption", Text, 90, search()),
			field("kind", Text, 0, oneOf("treatment", "herbs", "space"), def("treatment")),
			field("featured", Bool, 0, def(false)),
			stamp(),
			invented(),
		},
	},
	{
		Name: "faqs", Table: "faqs", SlugFrom: "question",
		Fields: []Field{
			field("question", Text, 120, req(), search()),
			field("answer", Long, 400, req(), search()),
			stamp(),
			invented(),
		},
	},
	{
		// Written by the booking store (POST, and the owner's PUT); the generic
		// layer reads it, deletes from it, and judges the owner's changes.
		Name: "bookings", Table: "bookings", Owned: true,
		Fields: []Field{
			field("reference", Text, 20, readOnly(), search()),
			field("customer", Text, 80, req(), search()),
			field("email", Text, 120, search()),
			field("phone", Text, 30, search()),
			field("note", Long, 300),
			field("treatment", Ref, 0, req(), ref("treatments")),
			field("minutes", Int, 0, ints(60, 90)),
			field("therapist", Ref, 0, req(), ref("therapists")),
			field("date", Date, 10, req()),
			field("start", Time, 5, req(), column("start_time")),
			field("end", Time, 5, readOnly(), column("end_time")),
			field("price", Price, 0, readOnly()),
			field("status", Text, 0, oneOf("pending", "confirmed", "completed", "cancelled", "no_show"), def("pending")),
			field("placed_at", Instant, 40, readOnly()),
			stamp(),
		},
	},
	{
		Name: "settings", Table: "settings", Singleton: true,
		Fields: []Field{
			field("open", Time, 5, req()),
			field("close", Time, 5, req()),
			field("slot_step", Int, 0, between(5, 240), def(int64(30))),
			field("buffer_minutes", Int, 0, between(0, 240), def(int64(15))),
			field("lead_minutes", Int, 0, between(0, 1000000), def(int64(120))),
			field("days_ahead", Int, 0, between(1, 365), def(int64(30))),
			field("cancel_hours", Int, 0, between(0, 10000), def(int64(4))),
			field("auto_confirm", Bool, 0, def(true)),
			stamp(),
			invented(),
		},
	},
}

// Lookup is the collection called name, when it is served.
func Lookup(name string) (*Collection, bool) {
	for _, c := range collections {
		if c.Name == name {
			return c, true
		}
	}
	return nil, false
}

// All is every served collection, in the order above.
func All() []*Collection { return collections }

// Field is the field of the collection with this key.
func (c *Collection) Field(key string) (Field, bool) {
	for _, f := range c.Fields {
		if f.Key == key {
			return f, true
		}
	}
	return Field{}, false
}

func (c *Collection) searchable() []Field {
	var out []Field
	for _, f := range c.Fields {
		if f.Search {
			out = append(out, f)
		}
	}
	return out
}
