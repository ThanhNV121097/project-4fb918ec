package records

import (
	"encoding/json"
	"net/url"
	"os"
	"sort"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

type schemaFile struct {
	Collections map[string]struct {
		Fields []struct {
			Key      string            `json:"key"`
			Type     string            `json:"type"`
			Max      int               `json:"max"`
			Required bool              `json:"required"`
			Readonly bool              `json:"readonly"`
			Hidden   bool              `json:"hidden"`
			Options  []json.RawMessage `json:"options"`
		} `json:"fields"`
	} `json:"collections"`
}

// The registry is written by hand, so this is what keeps it and the front
// end's schema.json one description of the same eight collections.
func TestTheRegistryMatchesTheFrontEndsSchema(t *testing.T) {
	raw, err := os.ReadFile("../../../frontend/src/data/schema.json")
	if err != nil {
		t.Skip("schema.json is not reachable from here (the image build)")
	}
	var sf schemaFile
	if err := json.Unmarshal(raw, &sf); err != nil {
		t.Fatal(err)
	}
	for _, c := range All() {
		sc, ok := sf.Collections[c.Name]
		if !ok {
			t.Fatalf("%s is not in schema.json", c.Name)
		}
		var want, got []string
		for _, f := range sc.Fields {
			want = append(want, f.Key)
		}
		for _, f := range c.Fields {
			got = append(got, f.Key)
		}
		sort.Strings(want)
		sort.Strings(got)
		if strings.Join(want, ",") != strings.Join(got, ",") {
			t.Fatalf("%s: schema has %v, registry has %v", c.Name, want, got)
		}
		for _, sfield := range sc.Fields {
			f, _ := c.Field(sfield.Key)
			where := c.Name + "." + f.Key
			if sfield.Max > 0 && f.Max != sfield.Max {
				t.Errorf("%s: max %d, schema %d", where, f.Max, sfield.Max)
			}
			if sfield.Required != f.Required || sfield.Readonly != f.ReadOnly || sfield.Hidden != f.Hidden {
				t.Errorf("%s: required/readonly/hidden differ from schema", where)
			}
			if !kindMatches(f, sfield.Type) {
				t.Errorf("%s: kind %d is not schema type %q", where, f.Kind, sfield.Type)
			}
			if len(sfield.Options) > 0 {
				var values []string
				for _, o := range sfield.Options {
					var one string
					var pair []string
					if json.Unmarshal(o, &one) == nil {
						values = append(values, one)
					} else if json.Unmarshal(o, &pair) == nil && len(pair) > 0 {
						values = append(values, pair[0])
					}
				}
				if strings.Join(values, ",") != strings.Join(f.Options, ",") {
					t.Errorf("%s: options %v, schema %v", where, f.Options, values)
				}
			} else if len(f.Options) > 0 {
				t.Errorf("%s: has options the schema does not", where)
			}
		}
	}
}

func kindMatches(f Field, schemaType string) bool {
	switch schemaType {
	case "text":
		return f.Kind == Text || f.Kind == Date || f.Kind == Time || f.Kind == Instant
	case "longtext":
		return f.Kind == Long
	case "number":
		return f.Kind == Int
	case "price":
		return f.Kind == Price
	case "image":
		return f.Kind == Image
	case "bool":
		return f.Kind == Bool
	case "list":
		return f.Kind == List
	}
	if target, ok := strings.CutPrefix(schemaType, "ref:"); ok {
		return f.Kind == Ref && f.Ref == target
	}
	return false
}

func TestTheFoldTablesAreTheSameLengthAndTheMigrationHoldsThem(t *testing.T) {
	if utf8.RuneCountInString(foldFrom) != utf8.RuneCountInString(foldTo) || utf8.RuneCountInString(foldFrom) != 67 {
		t.Fatalf("fold tables are %d and %d characters, want 67 and 67",
			utf8.RuneCountInString(foldFrom), utf8.RuneCountInString(foldTo))
	}
	sql, err := os.ReadFile("../../migrations/20261216090000_helpers.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(sql), "'"+foldFrom+"'") || !strings.Contains(string(sql), "'"+foldTo+"'") {
		t.Fatal("the helpers migration does not hold the same fold tables as write.go")
	}
}

func TestASlugFoldsAccentsAndNeverEmpties(t *testing.T) {
	cases := map[string]string{
		"Gội Đầu Dưỡng Sinh":  "goi-dau-duong-sinh",
		"Neck, Shoulder & Back": "neck-shoulder-back",
		"  --  ":              "item",
	}
	for in, want := range cases {
		got := slug(in, false)
		if want == "item" {
			if !strings.HasPrefix(got, "item-") {
				t.Errorf("slug(%q) = %q, want item-xxxx", in, got)
			}
			continue
		}
		if got != want {
			t.Errorf("slug(%q) = %q, want %q", in, got, want)
		}
	}
	if a, b := slug("Same", true), slug("Same", true); a == b || !strings.HasPrefix(a, "same-") {
		t.Errorf("a taken slug should get a random suffix: %q %q", a, b)
	}
}

func plan(t *testing.T, collection, query string) (Plan, error) {
	t.Helper()
	c, _ := Lookup(collection)
	v, err := url.ParseQuery(query)
	if err != nil {
		t.Fatal(err)
	}
	p, e := ParsePlan(c, v, time.UTC)
	if e != nil {
		return p, e
	}
	return p, nil
}

func TestAListAsksForTheDesignsOwnOrderAndABoundedPage(t *testing.T) {
	p, err := plan(t, "treatments", "")
	if err != nil || p.Order != `"position", "id"` || p.Page != 1 || p.Limit != 12 || p.Where != "" {
		t.Fatalf("default plan = %+v, %v", p, err)
	}
	p, _ = plan(t, "treatments", "limit=1000&page=3")
	if p.Limit != 100 || p.Page != 3 {
		t.Fatalf("limit=1000 gave %d, page %d", p.Limit, p.Page)
	}
	p, _ = plan(t, "treatments", "limit=0&page=-4")
	if p.Limit != 12 || p.Page != 1 {
		t.Fatalf("limit=0 page=-4 gave %d and %d", p.Limit, p.Page)
	}
	if _, err := plan(t, "treatments", "limit=many"); err == nil {
		t.Fatal("a limit that is not a number should be refused")
	}
}

func TestAnEmptyValueFiltersNothingAndRepeatsMeanEither(t *testing.T) {
	p, err := plan(t, "treatments", "category=&status=")
	if err != nil || p.Where != "" || len(p.Args) != 0 {
		t.Fatalf("empty values narrowed the list: %+v %v", p, err)
	}
	p, _ = plan(t, "treatments", "category=facial&category=body")
	if !strings.Contains(p.Where, `"category" = ANY($1::text[])`) || len(p.Args) != 1 {
		t.Fatalf("either-of filter = %q %v", p.Where, p.Args)
	}
	p, _ = plan(t, "therapists", "categories=facial")
	if !strings.Contains(p.Where, `"categories" && $1::text[]`) {
		t.Fatalf("list filter = %q", p.Where)
	}
}

func TestAWordTheSchemaDoesNotHoldIsRefusedAndNamed(t *testing.T) {
	for query, field := range map[string]string{
		"nonsense=1":       "nonsense",
		"sort=colour":      "colour",
		"colour_from=1":    "colour_from",
		"q=a&search=nope":  "nope",
		"name_from=1":      "name_from",
		"updated_at=today": "updated_at",
	} {
		_, err := plan(t, "treatments", query)
		if err == nil || !strings.Contains(err.Error(), "VALIDATION_FAILED") {
			t.Fatalf("%s should be refused naming %s: err = %v", query, field, err)
		}
	}
	_, err := plan(t, "treatments", "nonsense=1&sort=colour")
	if err == nil {
		t.Fatal("expected a refusal")
	}
}

func TestSearchFoldsBothSidesAndEveryWordMustBeFound(t *testing.T) {
	p, err := plan(t, "treatments", "q=goi+dau&search=name,summary")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Count(p.Where, "strpos(") != 2 || !strings.Contains(p.Where, "fold_text($1::text)") || len(p.Args) != 2 {
		t.Fatalf("q plan = %q %v", p.Where, p.Args)
	}
	p, _ = plan(t, "settings", "q=anything")
	if p.Where != " WHERE false" {
		t.Fatalf("a collection with nothing to search should match nothing: %q", p.Where)
	}
}

func TestRangesIncludeBothEndsAndSortBreaksTiesById(t *testing.T) {
	p, err := plan(t, "treatments", "price_from=400000&price_to=600000&sort=-price")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(p.Where, `"price" >= $1::bigint`) || !strings.Contains(p.Where, `"price" <= $2::bigint`) {
		t.Fatalf("range = %q", p.Where)
	}
	if p.Order != `"price" DESC NULLS LAST, "id" ASC` {
		t.Fatalf("order = %q", p.Order)
	}
	if _, err := plan(t, "treatments", "name_from=a"); err == nil {
		t.Fatal("a range on a text field should be refused")
	}
}

func values(c string) *Collection { x, _ := Lookup(c); return x }

func TestAWriteNamesEveryFieldItBreaks(t *testing.T) {
	c := values("treatments")
	_, det := c.Validate(map[string]any{
		"name": strings.Repeat("x", 61), "colour": "red", "minutes": "60", "price": 300000.0, "category": "facial",
	}, c.defaults(), true)
	codes := map[string]string{}
	for _, d := range det {
		codes[d.Field] = d.Code
	}
	if codes["name"] != "TOO_LONG" || codes["colour"] != "UNKNOWN_FIELD" || codes["minutes"] != "INVALID_TYPE" {
		t.Fatalf("details = %v", codes)
	}
	if _, det := c.Validate(map[string]any{"category": "facial", "minutes": 60.0, "price": 1.0}, c.defaults(), true); len(det) != 1 || det[0].Field != "name" || det[0].Code != "REQUIRED" {
		t.Fatalf("a missing name should be REQUIRED: %v", det)
	}
	if _, det := c.Validate(map[string]any{"name": strings.Repeat("x", 60), "category": "facial", "minutes": 60.0, "price": 1.0}, c.defaults(), true); len(det) != 0 {
		t.Fatalf("60 characters should be accepted: %v", det)
	}
}

func TestAFormsEmptyBoxesAreNotGivenAndTheServersOwnKeysAreIgnored(t *testing.T) {
	c := values("treatments")
	out, det := c.Validate(map[string]any{
		"id": "x", "updated_at": "2001-01-01T00:00:00+07:00", "_source": "owner",
		"name": " Lotus ", "category": "facial", "minutes": 60.0, "price": 1.0,
		"minutes_long": "", "price_long": "", "status": "", "steps": []any{" a ", "", "b"},
	}, c.defaults(), true)
	if len(det) != 0 {
		t.Fatalf("details = %v", det)
	}
	if out["name"] != "Lotus" {
		t.Fatalf("out = %v", out)
	}
	for _, key := range []string{"minutes_long", "price_long", "status", "id", "updated_at"} {
		if _, ok := out[key]; ok {
			t.Fatalf("%s should be left to the database, got %v", key, out[key])
		}
	}
	if got := out["steps"].([]string); len(got) != 2 || got[0] != "a" {
		t.Fatalf("steps = %v", got)
	}
}

func TestACrossFieldPairIsJudgedOnTheWholeRecord(t *testing.T) {
	c := values("treatments")
	stored := Record{"minutes": int64(60), "minutes_long": int64(90), "price_long": int64(790000)}
	if _, det := c.Validate(map[string]any{"price_long": 0.0}, stored, false); len(det) != 1 || det[0].Field != "price_long" {
		t.Fatalf("a longer length with no price should name price_long: %v", det)
	}
	if _, det := c.Validate(map[string]any{"minutes": 90.0}, stored, false); len(det) != 1 || det[0].Field != "minutes_long" {
		t.Fatalf("a longer length not above the length should name minutes_long: %v", det)
	}
	th := values("therapists")
	if _, det := th.Validate(map[string]any{"shift_end": "08:00"}, Record{"shift_start": "09:00", "shift_end": "17:00"}, false); len(det) != 1 || det[0].Field != "shift_end" {
		t.Fatalf("shift end before start: %v", det)
	}
	if _, det := th.Validate(map[string]any{"days": []any{"mon", "funday"}, "days_off": []any{"2026-02-30"}}, Record{}, false); len(det) != 2 {
		t.Fatalf("days and days off should both fail: %v", det)
	}
}

func TestAPictureAddressIsAPathOrAnHTTPAddressAndNothingElse(t *testing.T) {
	for addr, ok := range map[string]bool{
		"/images/a.webp": true, "https://cdn.example.com/a.webp": true, "/api/v1/files/a.webp": true,
		"javascript:alert(1)": false, "data:image/png;base64,AA": false, "//evil.example.com/a.png": false, "images/a.webp": false,
	} {
		if pictureAddress(addr) != ok {
			t.Errorf("pictureAddress(%q) = %v, want %v", addr, !ok, ok)
		}
	}
}
