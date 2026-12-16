package server

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/migrate"
	"github.com/ThanhNV121097/project-4fb918ec/backend/internal/principal"
	"github.com/ThanhNV121097/project-4fb918ec/backend/migrations"
	"github.com/jackc/pgx/v5/pgxpool"
)

// testAuth reads the caller's role from a header; it exists in this file only.
type testAuth struct{}

func (testAuth) Identify(r *http.Request) (principal.Identity, error) {
	if role := r.Header.Get("X-Test-Role"); role != "" {
		return principal.Identity{UserID: "test-" + role, Role: role}, nil
	}
	return principal.Identity{}, nil
}

// database makes a schema of its own (packages test at once), applies the
// migrations there, and answers a pool on it.
func database(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	var b [6]byte
	_, _ = rand.Read(b[:])
	name := "t_" + hex.EncodeToString(b[:])
	var create, drop strings.Builder
	create.WriteString("CREATE SCHEMA " + name)
	drop.WriteString("DROP SCHEMA " + name + " CASCADE")
	if _, err := admin.Exec(ctx, create.String()); err != nil {
		t.Fatal(err)
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = name
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		_, _ = admin.Exec(ctx, drop.String())
		admin.Close()
	})
	if err := migrate.Up(ctx, pool, migrations.FS); err != nil {
		t.Fatal(err)
	}
	return pool
}

// base only gives a request a well-formed address: the handler is called
// directly, so no port is opened.
const base = "http://example.test"

type site struct {
	t    *testing.T
	pool *pgxpool.Pool
	h    http.Handler
}

func newSite(t *testing.T) *site {
	t.Helper()
	pool := database(t)
	t.Setenv("UPLOAD_DIR", t.TempDir())
	t.Setenv("STORAGE_URL", "")
	return &site{t: t, pool: pool, h: Handler(pool, WithAuthenticator(testAuth{}))}
}

type answer struct {
	status int
	header http.Header
	body   map[string]any
	raw    []byte
}

func (a answer) items() []map[string]any {
	var out []map[string]any
	list, _ := a.body["items"].([]any)
	for _, it := range list {
		out = append(out, it.(map[string]any))
	}
	return out
}

func (a answer) ids() []string {
	var out []string
	for _, it := range a.items() {
		out = append(out, it["id"].(string))
	}
	return out
}

// detail is the code of the details entry that names field, or "".
func (a answer) detail(field string) string {
	errBody, _ := a.body["error"].(map[string]any)
	list, _ := errBody["details"].([]any)
	for _, d := range list {
		m := d.(map[string]any)
		if named, _ := m["field"].(string); named == field {
			return m["code"].(string)
		}
	}
	return ""
}

func (a answer) code() string {
	errBody, _ := a.body["error"].(map[string]any)
	c, _ := errBody["code"].(string)
	return c
}

func (s *site) call(method, path, role, body string) answer {
	s.t.Helper()
	var rd io.Reader = http.NoBody // a server always hands a handler a body
	if body != "" {
		rd = strings.NewReader(body)
	}
	req, err := http.NewRequestWithContext(context.Background(), method, base+path, rd)
	if err != nil {
		s.t.Fatal(err)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if role != "" {
		req.Header.Set("X-Test-Role", role)
	}
	return s.do(req)
}

func (s *site) do(req *http.Request) answer {
	s.t.Helper()
	rec := httptest.NewRecorder()
	s.h.ServeHTTP(rec, req)
	raw := rec.Body.Bytes()
	out := answer{status: rec.Code, header: rec.Header(), raw: raw}
	_ = json.Unmarshal(raw, &out.body)
	return out
}

func (s *site) mustBe(a answer, status int) answer {
	s.t.Helper()
	if a.status != status {
		s.t.Fatalf("status %d, want %d: %s", a.status, status, a.raw)
	}
	return a
}

func (s *site) total(path string) int {
	s.t.Helper()
	a := s.mustBe(s.call("GET", path, "", ""), 200)
	return int(a.body["total"].(float64))
}

const owner = "admin"

// age puts every record's stamp in the past, so a test that compares stamps
// does not depend on the clock the suite runs on being after the seed's.
func (s *site) age() {
	s.t.Helper()
	const past = `UPDATE categories SET updated_at = '2020-01-01T00:00:00+07:00';
		UPDATE treatments SET updated_at = '2020-01-01T00:00:00+07:00';
		UPDATE therapists SET updated_at = '2020-01-01T00:00:00+07:00';
		UPDATE reviews SET updated_at = '2020-01-01T00:00:00+07:00';
		UPDATE plans SET updated_at = '2020-01-01T00:00:00+07:00';
		UPDATE gallery SET updated_at = '2020-01-01T00:00:00+07:00';
		UPDATE faqs SET updated_at = '2020-01-01T00:00:00+07:00';
		UPDATE settings SET updated_at = '2020-01-01T00:00:00+07:00'`
	if _, err := s.pool.Exec(context.Background(), past); err != nil {
		s.t.Fatal(err)
	}
}

func TestEveryRecordOfTheDesignIsSeededAndBookingsIsEmpty(t *testing.T) {
	s := newSite(t)
	for name, want := range map[string]int{
		"categories": 4, "treatments": 12, "therapists": 6, "reviews": 24, "plans": 3, "gallery": 9, "faqs": 8, "settings": 1,
	} {
		if got := s.total("/v1/" + name + "?limit=100"); got != want {
			t.Errorf("%s holds %d records, the design had %d", name, got, want)
		}
	}
	var bookings int
	if err := s.pool.QueryRow(context.Background(), `SELECT count(*) FROM bookings`).Scan(&bookings); err != nil || bookings != 0 {
		t.Fatalf("bookings holds %d rows (%v), want none", bookings, err)
	}
	s.mustBe(s.call("GET", "/v1/bookings", owner, ""), 404)

	a := s.mustBe(s.call("GET", "/v1/treatments?limit=100", "", ""), 200)
	ids := a.ids()
	if ids[0] != "signature-lotus-facial" || ids[1] != "herbal-compress-massage" || ids[len(ids)-1] != "herbal-steam-scrub" {
		t.Fatalf("the owner's order was lost: %v", ids)
	}
	for _, it := range a.items() {
		if !strings.HasPrefix(it["image"].(string), "/images/") {
			t.Errorf("%v: image %q lost its /images/ path", it["id"], it["image"])
		}
		var one int
		if err := s.pool.QueryRow(context.Background(), `SELECT count(*) FROM categories WHERE id = $1`, it["category"]).Scan(&one); err != nil || one != 1 {
			t.Errorf("%v names category %v, which does not exist", it["id"], it["category"])
		}
	}

	lotus := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body
	if lotus["name"] != "Signature Lotus Facial" || lotus["price"] != 590000.0 || lotus["price_long"] != 790000.0 ||
		lotus["minutes"] != 60.0 || lotus["minutes_long"] != 90.0 || lotus["category"] != "facial" ||
		lotus["updated_at"] != "2026-12-01T09:00:00+07:00" || lotus["_source"] != "assumed" {
		t.Fatalf("Signature Lotus Facial = %v", lotus)
	}
	if steps := lotus["steps"].([]any); len(steps) != 6 || !strings.HasPrefix(steps[0].(string), "Skin reading:") {
		t.Fatalf("steps = %v", steps)
	}
	mai := s.mustBe(s.call("GET", "/v1/therapists/ngoc-mai", "", ""), 200).body
	if mai["shift_start"] != "09:00" || mai["shift_end"] != "17:00" || mai["joined"] != 2023.0 ||
		!strings.Contains(mai["bio"].(string), "grandmother's herb garden") {
		t.Fatalf("Ngọc Mai = %v", mai)
	}
	rules := s.mustBe(s.call("GET", "/v1/settings/spa", "", ""), 200).body
	if rules["open"] != "09:00" || rules["close"] != "21:00" || rules["cancel_hours"] != 4.0 || rules["auto_confirm"] != true {
		t.Fatalf("booking rules = %v", rules)
	}
}

func TestTheDatabaseRefusesWhatTheSchemaLimits(t *testing.T) {
	s := newSite(t)
	ctx := context.Background()
	insert := func(name string) error {
		_, err := s.pool.Exec(ctx, `INSERT INTO treatments (id, category, name, minutes, price, position)
			VALUES ($1, 'facial', $2, 60, 1, 99)`, "t-"+hex.EncodeToString([]byte(name))[:8], name)
		return err
	}
	if err := insert(strings.Repeat("a", 61)); err == nil {
		t.Fatal("a 61-character name was accepted")
	}
	if err := insert(strings.Repeat("b", 60)); err != nil {
		t.Fatalf("a 60-character name was refused: %v", err)
	}
}

func TestSearchFoldsVietnameseLettersOntoTheirPlainOnes(t *testing.T) {
	s := newSite(t)
	var got string
	err := s.pool.QueryRow(context.Background(), `SELECT fold_text('GỘI ĐẦU Dưỡng Sinh')`).Scan(&got)
	if err != nil || got != "goi dau duong sinh" {
		t.Fatalf("fold_text = %q, %v", got, err)
	}
	var plain, marked string
	if err := s.pool.QueryRow(context.Background(), `SELECT fold_text('ộ'), fold_text('o' || U&'\0323\0302')`).Scan(&marked, &plain); err != nil || marked != "o" || plain != "o" {
		t.Fatalf("a typed ộ and o plus two marks should both fold to o: %q %q %v", marked, plain, err)
	}
}

func TestNoMigrationInsertsIntoBookings(t *testing.T) {
	files, err := filepath.Glob("../../migrations/*.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("no migrations found: %v", err)
	}
	re := regexp.MustCompile(`(?i)insert\s+into\s+"?bookings`)
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if re.Match(raw) {
			t.Errorf("%s inserts into bookings: the design's examples belong to nobody", f)
		}
	}
}

func TestStartingAgainDuplicatesNothingAndKeepsTheOwnersEdits(t *testing.T) {
	s := newSite(t)
	s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"price": 480000}`), 200)
	before := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body["updated_at"]
	s.mustBe(s.call("DELETE", "/v1/faqs/late", owner, ""), 204)

	if err := migrate.Up(context.Background(), s.pool, migrations.FS); err != nil {
		t.Fatal(err)
	}
	if got := s.total("/v1/treatments?limit=100"); got != 12 {
		t.Fatalf("treatments = %d after a second start", got)
	}
	if got := s.total("/v1/faqs?limit=100"); got != 7 {
		t.Fatalf("a deleted question came back: %d", got)
	}
	after := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body
	if after["price"] != 480000.0 || after["updated_at"] != before {
		t.Fatalf("the owner's edit was overwritten: %v", after)
	}
}

func TestReadingPagesFiltersSearchesAndOrders(t *testing.T) {
	s := newSite(t)
	s.age()
	for _, n := range []string{"Extra One", "Extra Two"} {
		s.mustBe(s.call("POST", "/v1/treatments", owner, `{"name":"`+n+`","category":"body","minutes":60,"price":300000}`), 201)
	}
	// SC-10: 14 treatments, page 2 holds the last two.
	p2 := s.mustBe(s.call("GET", "/v1/treatments?page=2&limit=12", "", ""), 200)
	if len(p2.items()) != 2 || p2.body["total"] != 14.0 || p2.body["page"] != 2.0 || p2.body["limit"] != 12.0 {
		t.Fatalf("page 2 = %s", p2.raw)
	}
	big := s.mustBe(s.call("GET", "/v1/treatments?limit=1000", "", ""), 200)
	if big.body["limit"] != 100.0 || len(big.items()) != 14 {
		t.Fatalf("limit=1000 = limit %v, %d items", big.body["limit"], len(big.items()))
	}
	low := s.mustBe(s.call("GET", "/v1/treatments?limit=0&page=0", "", ""), 200)
	if low.body["limit"] != 12.0 || low.body["page"] != 1.0 || len(low.items()) != 12 {
		t.Fatalf("limit=0 page=0 = %v %v", low.body["limit"], low.body["page"])
	}
	// The new ones came last in the owner's order.
	if ids := big.ids(); ids[12] == "" || !strings.HasPrefix(ids[12], "extra-one") || !strings.HasPrefix(ids[13], "extra-two") {
		t.Fatalf("added records are not last: %v", ids)
	}

	// Either of two kinds, and an empty value narrowing nothing.
	either := s.mustBe(s.call("GET", "/v1/treatments?category=facial&category=body&limit=100", "", ""), 200)
	for _, it := range either.items() {
		if it["category"] != "facial" && it["category"] != "body" {
			t.Errorf("%v is %v", it["id"], it["category"])
		}
	}
	if s.total("/v1/treatments?category=") != 14 {
		t.Error("an empty filter narrowed the list")
	}

	// A price range includes both ends.
	s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"price": 400000, "price_long": 790000}`), 200)
	s.mustBe(s.call("PUT", "/v1/treatments/aroma-body-massage", owner, `{"price": 600000}`), 200)
	s.mustBe(s.call("PUT", "/v1/treatments/jade-gua-sha-glow", owner, `{"price": 399999}`), 200)
	ranged := s.mustBe(s.call("GET", "/v1/treatments?price_from=400000&price_to=600000&limit=100", "", ""), 200)
	have := strings.Join(ranged.ids(), " ")
	if !strings.Contains(have, "signature-lotus-facial") || !strings.Contains(have, "aroma-body-massage") || strings.Contains(have, "jade-gua-sha-glow") {
		t.Fatalf("range = %v", ranged.ids())
	}
	for _, it := range ranged.items() {
		if p := it["price"].(float64); p < 400000 || p > 600000 {
			t.Errorf("%v costs %v", it["id"], p)
		}
	}

	// Search ignores capitals and accents, đ included.
	for _, q := range []string{"goi+dau", "G%E1%BB%98I+%C4%90%E1%BA%A6U"} {
		found := s.mustBe(s.call("GET", "/v1/treatments?q="+q+"&limit=100", "", ""), 200)
		if !strings.Contains(strings.Join(found.ids(), " "), "herbal-hair-wash") {
			t.Errorf("q=%s found %v", q, found.ids())
		}
	}
	nothing := s.mustBe(s.call("GET", "/v1/treatments?q=zzqqxx&limit=100", "", ""), 200)
	if nothing.body["total"] != 0.0 || nothing.body["limit"] != 100.0 || nothing.body["page"] != 1.0 || len(nothing.items()) != 0 || nothing.body["items"] == nil {
		t.Fatalf("no match = %s", nothing.raw)
	}

	// q on the name only ignores the description.
	s.mustBe(s.call("POST", "/v1/treatments", owner, `{"name":"Herbal Steam Ritual","category":"facial","minutes":60,"price":300000,"description":"A steam ritual finished with lotus petals."}`), 201)
	named := s.mustBe(s.call("GET", "/v1/treatments?q=lotus&search=name&limit=100", "", ""), 200)
	if joined := strings.Join(named.ids(), " "); !strings.Contains(joined, "signature-lotus-facial") || strings.Contains(joined, "herbal-steam-ritual") {
		t.Fatalf("q=lotus&search=name = %v", named.ids())
	}
	anywhere := s.mustBe(s.call("GET", "/v1/treatments?q=lotus&limit=100", "", ""), 200)
	if !strings.Contains(strings.Join(anywhere.ids(), " "), "herbal-steam-ritual") {
		t.Fatalf("q=lotus should also find the description: %v", anywhere.ids())
	}

	// total counts every match across pages.
	all := s.total("/v1/treatments?q=massage&limit=100")
	second := s.mustBe(s.call("GET", "/v1/treatments?q=massage&limit=2&page=2", "", ""), 200)
	if int(second.body["total"].(float64)) != all || len(second.items()) != 2 || all < 4 {
		t.Fatalf("total %v over %d matches", second.body["total"], all)
	}

	// Sort by price both ways, ties by id; the edited record first by -updated_at.
	asc := s.mustBe(s.call("GET", "/v1/treatments?sort=price&limit=100", "", ""), 200).items()
	desc := s.mustBe(s.call("GET", "/v1/treatments?sort=-price&limit=100", "", ""), 200).items()
	for i := 1; i < len(asc); i++ {
		if asc[i-1]["price"].(float64) > asc[i]["price"].(float64) || desc[i-1]["price"].(float64) < desc[i]["price"].(float64) {
			t.Fatalf("prices are not ordered at %d", i)
		}
	}
	s.mustBe(s.call("PUT", "/v1/treatments/hot-stone-massage", owner, `{"aftercare":"Rest well."}`), 200)
	latest := s.mustBe(s.call("GET", "/v1/treatments?sort=-updated_at&limit=100", "", ""), 200)
	if latest.ids()[0] != "hot-stone-massage" {
		t.Fatalf("the record changed last is not first: %v", latest.ids()[:3])
	}

	// A list field matches when any of its values equals.
	facial := s.mustBe(s.call("GET", "/v1/therapists?categories=facial&limit=100", "", ""), 200)
	if !strings.Contains(strings.Join(facial.ids(), " "), "lan-anh") || strings.Contains(strings.Join(facial.ids(), " "), "quoc-bao") {
		t.Fatalf("therapists?categories=facial = %v", facial.ids())
	}
}

func TestAListThatAsksForWhatDoesNotExistIsRefusedOrNotFound(t *testing.T) {
	s := newSite(t)
	bad := s.mustBe(s.call("GET", "/v1/treatments?nonsense=1", "", ""), 422)
	if bad.code() != "VALIDATION_FAILED" || bad.detail("nonsense") != "UNKNOWN_FIELD" || bad.body["items"] != nil {
		t.Fatalf("?nonsense=1 = %s", bad.raw)
	}
	if got := s.mustBe(s.call("GET", "/v1/treatments?sort=colour", "", ""), 422); got.detail("colour") != "UNKNOWN_FIELD" {
		t.Fatalf("?sort=colour = %s", got.raw)
	}
	if got := s.mustBe(s.call("GET", "/v1/nonsense-collection", "", ""), 404); got.code() != "NOT_FOUND" {
		t.Fatalf("unknown collection = %s", got.raw)
	}
	if got := s.mustBe(s.call("GET", "/v1/treatments/nope", "", ""), 404); got.code() != "NOT_FOUND" || got.body["name"] != nil {
		t.Fatalf("unknown id = %s", got.raw)
	}
	s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial?x=1", "", ""), 400)
	one := s.mustBe(s.call("GET", "/v1/treatments?limit=1", "", ""), 200)
	if one.header.Get("Cache-Control") != "no-store" || !strings.HasPrefix(one.header.Get("Content-Type"), "application/json; charset=utf-8") || one.header.Get("X-Request-Id") == "" {
		t.Fatalf("headers = %v", one.header)
	}
}

func TestOnlyTheOwnerWritesAndTheSessionIsAskedBeforeTheBody(t *testing.T) {
	s := newSite(t)
	before := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body
	if got := s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", "", `{"price": 1}`), 401); got.code() != "UNAUTHENTICATED" {
		t.Fatalf("no session = %s", got.raw)
	}
	if got := s.mustBe(s.call("POST", "/v1/treatments", "customer", `{"name":"Customer Attempt","category":"facial","minutes":60,"price":300000}`), 403); got.code() != "PERMISSION_DENIED" {
		t.Fatalf("customer = %s", got.raw)
	}
	s.mustBe(s.call("POST", "/v1/treatments", "", `{"nonsense": true}`), 401)
	s.mustBe(s.call("POST", "/v1/treatments", "customer", `{"nonsense": true}`), 403)
	s.mustBe(s.call("DELETE", "/v1/faqs/late", "customer", ""), 403)
	s.mustBe(s.call("DELETE", "/v1/faqs/late", "", ""), 401)
	if s.total("/v1/treatments?q=Customer+Attempt") != 0 {
		t.Fatal("a customer added a treatment")
	}
	after := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body
	if after["price"] != before["price"] || after["updated_at"] != before["updated_at"] {
		t.Fatalf("an unauthenticated write changed the record: %v", after)
	}
}

func TestTheOwnerAddsChangesAndRemovesRecords(t *testing.T) {
	s := newSite(t)
	s.age()
	added := s.mustBe(s.call("POST", "/v1/faqs", owner, `{"question":"Do you offer gift cards?","answer":"Yes, at the front desk."}`), 201)
	id, _ := added.body["id"].(string)
	if id == "" || added.header.Get("Location") != "/v1/faqs/"+id || added.body["question"] != "Do you offer gift cards?" {
		t.Fatalf("added = %s %v", added.raw, added.header)
	}
	if stamp, err := time.Parse(time.RFC3339, added.body["updated_at"].(string)); err != nil || time.Since(stamp) > time.Minute || !strings.HasSuffix(added.body["updated_at"].(string), "+07:00") {
		t.Fatalf("updated_at = %v (%v)", added.body["updated_at"], err)
	}
	list := s.mustBe(s.call("GET", "/v1/faqs?limit=100", "", ""), 200).ids()
	if list[len(list)-1] != id || len(list) != 9 {
		t.Fatalf("the new record is not last: %v", list)
	}

	// The price changes and the stamp moves on.
	was := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body["updated_at"].(string)
	changed := s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"price": 480000, "updated_at": "2001-01-01T00:00:00+07:00", "id": "other", "_source": "owner"}`), 200)
	if changed.body["price"] != 480000.0 || changed.body["id"] != "signature-lotus-facial" || changed.body["_source"] != "assumed" || changed.body["updated_at"].(string) <= was {
		t.Fatalf("changed = %s", changed.raw)
	}

	// Two changes in turn: the second is stored.
	s.mustBe(s.call("PUT", "/v1/faqs/"+id, owner, `{"answer":"First answer."}`), 200)
	s.mustBe(s.call("PUT", "/v1/faqs/"+id, owner, `{"answer":"Second answer."}`), 200)
	if got := s.mustBe(s.call("GET", "/v1/faqs/"+id, "", ""), 200).body["answer"]; got != "Second answer." {
		t.Fatalf("answer = %v", got)
	}

	s.mustBe(s.call("PUT", "/v1/faqs/no-such-faq", owner, `{"answer":"x"}`), 404)
	s.mustBe(s.call("DELETE", "/v1/faqs/"+id, owner, ""), 204)
	s.mustBe(s.call("GET", "/v1/faqs/"+id, "", ""), 404)
	s.mustBe(s.call("DELETE", "/v1/faqs/"+id, owner, ""), 404)
}

func TestAWriteThatBreaksARuleIsRefusedNamedAndChangesNothing(t *testing.T) {
	s := newSite(t)
	was := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body
	long := s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"name":"`+strings.Repeat("n", 61)+`"}`), 422)
	if long.code() != "VALIDATION_FAILED" || long.detail("name") != "TOO_LONG" || !strings.Contains(string(long.raw), "Name is longer than 60 characters.") {
		t.Fatalf("61 characters = %s", long.raw)
	}
	s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"name":"`+strings.Repeat("é", 60)+`"}`), 200)
	if got := s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"colour":"red"}`), 422); got.detail("colour") != "UNKNOWN_FIELD" {
		t.Fatalf("colour = %s", got.raw)
	}
	total := s.total("/v1/treatments")
	if got := s.mustBe(s.call("POST", "/v1/treatments", owner, `{"category":"facial","minutes":60,"price":300000}`), 422); got.detail("name") != "REQUIRED" {
		t.Fatalf("no name = %s", got.raw)
	}
	if s.total("/v1/treatments") != total {
		t.Fatal("a refused add stored a record")
	}
	if got := s.mustBe(s.call("POST", "/v1/treatments", owner, `{"name":"Typed","category":"facial","minutes":"60","price":300000}`), 422); got.detail("minutes") != "INVALID_TYPE" {
		t.Fatalf("minutes as text = %s", got.raw)
	}
	if got := s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"category":"no-such-category"}`), 422); got.detail("category") != "UNKNOWN_REFERENCE" {
		t.Fatalf("dangling category = %s", got.raw)
	}
	if got := s.mustBe(s.call("PUT", "/v1/treatments/signature-lotus-facial", owner, `{"price_long": 0}`), 422); got.detail("price_long") != "OUT_OF_RANGE" {
		t.Fatalf("a longer length with no price = %s", got.raw)
	}
	if got := s.mustBe(s.call("PUT", "/v1/therapists/lan-anh", owner, `{"categories":["facial","nope"]}`), 422); got.detail("categories") != "UNKNOWN_REFERENCE" {
		t.Fatalf("therapist kinds = %s", got.raw)
	}
	if got := s.mustBe(s.call("PUT", "/v1/therapists/lan-anh", owner, `{"days":["mon","funday"]}`), 422); got.detail("days") != "NOT_ONE_OF" {
		t.Fatalf("therapist days = %s", got.raw)
	}
	if got := s.mustBe(s.call("PUT", "/v1/gallery/g-room", owner, `{"image":"javascript:alert(1)"}`), 422); got.detail("image") != "INVALID_FORMAT" {
		t.Fatalf("picture address = %s", got.raw)
	}
	s.mustBe(s.call("PUT", "/v1/faqs/late", owner, `[1]`), 400)
	req, _ := http.NewRequestWithContext(context.Background(), "PUT", base+"/v1/faqs/late", strings.NewReader(`{"answer":"x"}`))
	req.Header.Set("Content-Type", "text/plain")
	req.Header.Set("X-Test-Role", owner)
	if got := s.mustBe(s.do(req), 400); got.code() != "MALFORMED_REQUEST" {
		t.Fatalf("text/plain = %s", got.raw)
	}
	now := s.mustBe(s.call("GET", "/v1/treatments/signature-lotus-facial", "", ""), 200).body
	if now["category"] != was["category"] || now["price_long"] != was["price_long"] {
		t.Fatalf("a refused write changed the record: %v", now)
	}
}

func TestAKindOfCareInUseCannotBeDeletedAndTheRulesHaveOneRecord(t *testing.T) {
	s := newSite(t)
	in := s.mustBe(s.call("DELETE", "/v1/categories/facial", owner, ""), 409)
	if in.code() != "CONFLICT" || in.detail("treatments") != "IN_USE" {
		t.Fatalf("delete of facial = %s", in.raw)
	}
	s.mustBe(s.call("GET", "/v1/categories/facial", "", ""), 200)
	if s.total("/v1/treatments?category=facial") == 0 {
		t.Fatal("the treatments went with it")
	}
	s.mustBe(s.call("POST", "/v1/categories", owner, `{"name":"Nails"}`), 201)
	s.mustBe(s.call("DELETE", "/v1/categories/nails", owner, ""), 204)

	// A therapist who gives a kind of care with no treatments still keeps it.
	s.mustBe(s.call("POST", "/v1/categories", owner, `{"name":"Waxing"}`), 201)
	s.mustBe(s.call("PUT", "/v1/therapists/lan-anh", owner, `{"categories":["facial","waxing"]}`), 200)
	if got := s.mustBe(s.call("DELETE", "/v1/categories/waxing", owner, ""), 409); got.detail("therapists") != "IN_USE" {
		t.Fatalf("delete of waxing = %s", got.raw)
	}
	s.mustBe(s.call("GET", "/v1/categories/waxing", "", ""), 200)

	s.mustBe(s.call("DELETE", "/v1/treatments/herbal-steam-scrub", owner, "x"), 400)
	if got := s.mustBe(s.call("POST", "/v1/settings", owner, `{"open":"09:00","close":"21:00"}`), 409); got.detail("") != "SINGLETON" {
		t.Fatalf("second settings record = %s", got.raw)
	}
	s.mustBe(s.call("DELETE", "/v1/settings/spa", owner, ""), 409)
	rules := s.mustBe(s.call("PUT", "/v1/settings/spa", owner, `{"cancel_hours": 6}`), 200)
	if rules.body["cancel_hours"] != 6.0 || rules.body["open"] != "09:00" {
		t.Fatalf("rules = %s", rules.raw)
	}
	if got := s.mustBe(s.call("PUT", "/v1/settings/spa", owner, `{"close":"08:00"}`), 422); got.detail("close") != "OUT_OF_RANGE" {
		t.Fatalf("close before open = %s", got.raw)
	}
}

func TestAFormsWholeRecordGoesBackAndEmptyBoxesMeanNotGiven(t *testing.T) {
	s := newSite(t)
	rec := s.mustBe(s.call("GET", "/v1/therapists/lan-anh", "", ""), 200).raw
	s.mustBe(s.call("PUT", "/v1/therapists/lan-anh", owner, string(rec)), 200)
	s.mustBe(s.call("PUT", "/v1/therapists/lan-anh", owner, `{"joined": ""}`), 200)
	if got := s.mustBe(s.call("GET", "/v1/therapists/lan-anh", "", ""), 200).body["joined"]; got != nil {
		t.Fatalf("an empty year should clear joined, got %v", got)
	}
	added := s.mustBe(s.call("POST", "/v1/treatments", owner, `{"name":"Form Add","category":"hair","minutes":60,"price":1,"minutes_long":"","price_long":"","status":"","summary":"","steps":[]}`), 201)
	if added.body["status"] != "draft" || added.body["minutes_long"] != 0.0 {
		t.Fatalf("form add = %s", added.raw)
	}
	review := s.mustBe(s.call("POST", "/v1/reviews", owner, `{"name":"Anna","rating":5,"body":"Lovely.","treatment":""}`), 201)
	if review.body["treatment"] != nil || review.body["date"] == "" {
		t.Fatalf("review = %s", review.raw)
	}
}

func TestWritesTriedWithNoSessionAreCountedAndTheOwnersAreNot(t *testing.T) {
	s := newSite(t)
	for i := 0; i < 25; i++ {
		s.mustBe(s.call("PUT", "/v1/faqs/late", owner, `{"answer":"Same answer."}`), 200)
	}
	for i := 0; i < 20; i++ {
		s.mustBe(s.call("PUT", "/v1/faqs/late", "", `{"answer":"x"}`), 401)
	}
	over := s.mustBe(s.call("PUT", "/v1/faqs/late", "", `{"answer":"x"}`), 429)
	if over.code() != "RATE_LIMITED" || over.header.Get("Retry-After") == "" {
		t.Fatalf("21st = %s %v", over.raw, over.header)
	}
	s.mustBe(s.call("PUT", "/v1/faqs/late", owner, `{"answer":"Still fine."}`), 200)
}

func TestAnUnreachableDatabaseIs503AndNotARetryableBug(t *testing.T) {
	s := newSite(t)
	s.pool.Close()
	got := s.call("GET", "/v1/treatments", "", "")
	if got.status != http.StatusServiceUnavailable || got.code() != "UNAVAILABLE" {
		t.Fatalf("closed pool = %d %s", got.status, got.raw)
	}
}

func jpeg1() []byte {
	img := image.NewRGBA(image.Rect(0, 0, 64, 48))
	for x := 0; x < 64; x++ {
		for y := 0; y < 48; y++ {
			img.Set(x, y, color.RGBA{R: uint8(x * 4), G: uint8(y * 5), B: 120, A: 255})
		}
	}
	var out bytes.Buffer
	_ = jpeg.Encode(&out, img, nil)
	return out.Bytes()
}

func (s *site) upload(role, name string, data []byte) answer {
	s.t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	h := textproto.MIMEHeader{}
	h.Set("Content-Disposition", `form-data; name="file"; filename="`+name+`"`)
	part, _ := mw.CreatePart(h)
	_, _ = part.Write(data)
	_ = mw.Close()
	req, err := http.NewRequestWithContext(context.Background(), "POST", base+"/v1/uploads", &buf)
	if err != nil {
		s.t.Fatal(err)
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	if role != "" {
		req.Header.Set("X-Test-Role", role)
	}
	return s.do(req)
}

func TestPicturesAreKeptAsWebPOnlyForTheOwner(t *testing.T) {
	s := newSite(t)
	s.mustBe(s.upload("", "a.jpg", jpeg1()), 401)
	s.mustBe(s.upload("customer", "a.jpg", jpeg1()), 403)
	if got := s.mustBe(s.upload(owner, "notes.txt", []byte("not a picture")), 422); got.detail("file") != "NOT_A_PICTURE" {
		t.Fatalf("text file = %s", got.raw)
	}
	files, _ := os.ReadDir(os.Getenv("UPLOAD_DIR"))
	if len(files) != 0 {
		t.Fatalf("a refused upload stored %d files", len(files))
	}

	ok := s.mustBe(s.upload(owner, "IMG_0001.jpg", jpeg1()), 201)
	url, _ := ok.body["url"].(string)
	if !strings.Contains(url, "/v1/files/") || !strings.HasSuffix(url, ".webp") {
		t.Fatalf("url = %q", url)
	}
	// The edge strips /api before the request arrives.
	opened := s.call("GET", strings.TrimPrefix(url, "/api"), "", "")
	if opened.status != 200 || opened.header.Get("Content-Type") != "image/webp" || http.DetectContentType(opened.raw) != "image/webp" {
		t.Fatalf("opening %s = %d %s", url, opened.status, opened.header.Get("Content-Type"))
	}
	s.mustBe(s.call("GET", "/v1/files/..%2Fsecret", "", ""), 404)
}
