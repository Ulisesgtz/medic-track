package illnesslog_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

func closedPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	pool.Close()
	return pool
}

// capture keeps what the Responder would write to error_logs.
type capture struct {
	mu      sync.Mutex
	entries []errorlog.Entry
}

func (c *capture) Create(_ context.Context, e *errorlog.Entry) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entries = append(c.entries, *e)
	return nil
}

func (c *capture) all() []errorlog.Entry {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]errorlog.Entry(nil), c.entries...)
}

type family struct {
	accountID, childID uuid.UUID
	birth              time.Time
}

// newFamily is an owner account (Ana) with one child born two years ago.
func newFamily(t *testing.T, pool *pgxpool.Pool, plan account.Plan) family {
	t.Helper()
	suffix := fmt.Sprintf("%d.%s", time.Now().UnixNano(), uuid.NewString()[:6])
	birth := time.Now().UTC().AddDate(-2, 0, 0)
	acc := &account.Account{
		FirstName: "Ana", LastName: "Prueba", Email: "illness." + suffix + "@example.com", Plan: plan,
		Children: []account.Child{{FirstName: "Mateo", LastName: "Prueba", BirthDate: birth, Height: f(85), Weight: f(12)}},
	}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	return family{accountID: acc.ID, childID: acc.Children[0].ID, birth: birth}
}

// newAccount is another account (a Caregiver, a Tutor) with a first name.
func newAccount(t *testing.T, pool *pgxpool.Pool, first string) uuid.UUID {
	t.Helper()
	acc := &account.Account{
		FirstName: first, LastName: "Prueba", Plan: account.PlanFree,
		Email:    fmt.Sprintf("illness.%d.%s@example.com", time.Now().UnixNano(), uuid.NewString()[:6]),
		Children: []account.Child{{FirstName: "Hijo", LastName: "Prueba", BirthDate: time.Now().AddDate(-1, 0, 0)}},
	}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	return acc.ID
}

func addConsultation(t *testing.T, pool *pgxpool.Pool, accountID uuid.UUID, childID *uuid.UUID, doctor string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO consultations (child_id, account_id, doctor_name, consult_date, photo)
		VALUES ($1, $2, $3, '2026-11-20', '\x89504e47'::bytea) RETURNING id`, childID, accountID, doctor).Scan(&id))
	return id
}

func tempSymptom(t *testing.T, pool *pgxpool.Pool, code string, active bool) {
	t.Helper()
	ctx := context.Background()
	_, err := pool.Exec(ctx, `INSERT INTO symptoms (code, name, category, sort_order, active) SELECT $1, 'Prueba', 'general', COALESCE(max(sort_order), 0) + 1, $2 FROM symptoms
		ON CONFLICT (code) DO UPDATE SET active = $2`, code, active)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM illness_log_symptoms WHERE symptom_code = $1`, code)
		_, _ = pool.Exec(ctx, `DELETE FROM symptoms WHERE code = $1`, code)
	})
}

func nowAt(d time.Duration) string { return time.Now().Add(d).UTC().Format(time.RFC3339) }

func owner(a uuid.UUID) illnesslog.Actor { return illnesslog.Actor{AccountID: a, Full: true} }

func TestRepository_AnnotateAndListNewestFirst(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	fam := newFamily(t, pool, account.PlanFree)
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	subject := illnesslog.ChildSubject(fam.childID)

	// a free family annotates and lists everything: only the chart is the paid plan's
	temp, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-3 * time.Hour), UTCOffsetMinutes: -360,
		Temperature: f(38.5), MeasureSite: "axillary"})
	require.NoError(t, err)
	require.Equal(t, 38.5, *temp.Temperature())
	require.Equal(t, "axillary", *temp.MeasureSite)
	require.Equal(t, "Ana", *temp.CreatedByName)
	require.True(t, temp.CanEdit)
	require.Equal(t, 1, temp.Version)
	require.Nil(t, temp.CorrectedAt)
	require.Empty(t, temp.Symptoms)

	sym, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-2 * time.Hour), SymptomCodes: []string{"fever", "cough"}})
	require.NoError(t, err)
	require.Len(t, sym.Symptoms, 2)
	require.NotEmpty(t, sym.Symptoms[0].Name, "symptoms come with their names")
	note, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "vomitó una vez"})
	require.NoError(t, err)
	require.Equal(t, "vomitó una vez", *note.Note)

	page, err := svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{})
	require.NoError(t, err)
	require.Equal(t, 3, page.Total)
	require.Nil(t, page.NextCursor)
	require.Equal(t, []uuid.UUID{note.ID, sym.ID, temp.ID}, []uuid.UUID{page.Entries[0].ID, page.Entries[1].ID, page.Entries[2].ID})
	require.Len(t, page.Entries[1].Symptoms, 2)
	require.Empty(t, page.Entries[2].Symptoms)

	// a Caregiver reads everything but can only correct what they wrote
	caregiver := newAccount(t, pool, "Lucía")
	page, err = svc.List(ctx, subject, illnesslog.Actor{AccountID: caregiver}, illnesslog.ListQuery{})
	require.NoError(t, err)
	for _, e := range page.Entries {
		require.False(t, e.CanEdit)
	}
	mine, err := svc.Create(ctx, subject, illnesslog.Actor{AccountID: caregiver}, illnesslog.Input{RecordedAt: nowAt(0), Note: "ya durmió"})
	require.NoError(t, err)
	require.True(t, mine.CanEdit, "the author corrects their own")
	require.Equal(t, "Lucía", *mine.CreatedByName)
}

func TestRepository_PagesByCursor(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	fam := newFamily(t, pool, account.PlanFree)
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	subject := illnesslog.ChildSubject(fam.childID)
	var ids []uuid.UUID
	for i := 0; i < 5; i++ {
		e, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Duration(5-i) * time.Hour), Note: fmt.Sprint("n", i)})
		require.NoError(t, err)
		ids = append([]uuid.UUID{e.ID}, ids...)
	}
	// two with the very same instant: the id breaks the tie, so no entry is skipped or repeated
	at := nowAt(-30 * time.Minute)
	for i := 0; i < 2; i++ {
		_, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: at, Note: "igual"})
		require.NoError(t, err)
	}

	seen := map[uuid.UUID]bool{}
	cursor := ""
	pages := 0
	for {
		p, err := svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{Before: cursor, Limit: 3})
		require.NoError(t, err)
		require.Equal(t, 7, p.Total, "the total is the subject's, not the page's")
		for _, e := range p.Entries {
			require.False(t, seen[e.ID], "an entry is not repeated")
			seen[e.ID] = true
		}
		pages++
		if p.NextCursor == nil {
			break
		}
		cursor = *p.NextCursor
	}
	require.Equal(t, 3, pages)
	require.Len(t, seen, 7)

	_, err := svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{Before: "no-es-cursor!"})
	var verrs illnesslog.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	_, err = svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{Before: "YWJj"})
	require.ErrorAs(t, err, &verrs)
	_, err = svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{Before: "MTIzfG5vLXV1aWQ"})
	require.ErrorAs(t, err, &verrs)
	_, err = svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{Before: "bm8tbnVtfDAwMDAwMDAwLTAwMDAtMDAwMC0wMDAwLTAwMDAwMDAwMDAwMA"})
	require.ErrorAs(t, err, &verrs)

	// an out of range limit goes back to the default
	p, err := svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{Limit: 1000})
	require.NoError(t, err)
	require.Len(t, p.Entries, 7)
}

func TestRepository_TheDateIsCheckedAgainstTheBirthInTheLocalDay(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	fam := newFamily(t, pool, account.PlanFree)
	subject := illnesslog.ChildSubject(fam.childID)
	birthDay := time.Date(fam.birth.Year(), fam.birth.Month(), fam.birth.Day(), 0, 0, 0, 0, time.UTC)

	var verrs illnesslog.ValidationErrors
	_, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: birthDay.Add(-time.Hour).Format(time.RFC3339), Note: "antes"})
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "before_birth", fieldCodes(verrs)["recordedAt"])

	// 02:00 UTC of the birth day is still the day before in Mexico (UTC-6): refused; the same instant read in UTC+0 is the birth day
	early := birthDay.Add(2 * time.Hour).Format(time.RFC3339)
	_, err = svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: early, UTCOffsetMinutes: -360, Note: "antes en Mexico"})
	require.ErrorAs(t, err, &verrs)
	_, err = svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: early, UTCOffsetMinutes: 0, Note: "el día del nacimiento"})
	require.NoError(t, err)
}

func TestRepository_TheLinkedConsultationIsOfTheSamePerson(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	fam := newFamily(t, pool, account.PlanFree)
	other := newFamily(t, pool, account.PlanFree)
	subject := illnesslog.ChildSubject(fam.childID)
	mine := addConsultation(t, pool, fam.accountID, &fam.childID, "Dra. Pérez")
	theirs := addConsultation(t, pool, other.accountID, &other.childID, "Dr. Otro")
	own := addConsultation(t, pool, fam.accountID, nil, "Dr. Propio")

	e, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), Note: "antes de la cita", ConsultationID: mine.String()})
	require.NoError(t, err)
	require.Equal(t, mine, e.Consultation.ID)
	require.Equal(t, "Dra. Pérez", e.Consultation.DoctorName)
	require.Equal(t, "2026-11-20", e.Consultation.Date)

	var verrs illnesslog.ValidationErrors
	for _, bad := range []uuid.UUID{theirs, own, uuid.New()} {
		_, err = svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), Note: "x", ConsultationID: bad.String()})
		require.ErrorAs(t, err, &verrs)
		require.Equal(t, "invalid", fieldCodes(verrs)["consultationId"])
	}

	// the filter keeps only the linked ones (and another person's consultation gives none)
	_, err = svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), Note: "sin ligar"})
	require.NoError(t, err)
	p, err := svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{ConsultationID: &mine})
	require.NoError(t, err)
	require.Len(t, p.Entries, 1)
	require.Equal(t, 1, p.Total)
	p, err = svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{ConsultationID: &theirs})
	require.NoError(t, err)
	require.Empty(t, p.Entries)

	// the person's own log links only the person's own consultations
	person := illnesslog.PersonSubject(fam.accountID)
	_, err = svc.Create(ctx, person, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), Note: "propia", ConsultationID: mine.String()})
	require.ErrorAs(t, err, &verrs, "a child's consultation is not the person's")
	pe, err := svc.Create(ctx, person, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), Note: "propia", ConsultationID: own.String()})
	require.NoError(t, err)
	require.Equal(t, "Dr. Propio", pe.Consultation.DoctorName)
}

func TestRepository_OnlyActiveSymptoms(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	fam := newFamily(t, pool, account.PlanFree)
	subject := illnesslog.ChildSubject(fam.childID)
	tempSymptom(t, pool, "test_retired_082", false)

	var verrs illnesslog.ValidationErrors
	for _, codes := range [][]string{{"no-existe"}, {"test_retired_082"}, {"cough", "no-existe"}} {
		_, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), SymptomCodes: codes})
		require.ErrorAs(t, err, &verrs, "%v", codes)
		require.Equal(t, "invalid", fieldCodes(verrs)["symptomCodes"])
	}
	p, err := svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{})
	require.NoError(t, err)
	require.Empty(t, p.Entries, "nothing is saved when a symptom is refused")

	// a symptom retired later still shows with its name on the entry that has it
	tempSymptom(t, pool, "test_active_082", true)
	e, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), SymptomCodes: []string{"test_active_082"}})
	require.NoError(t, err)
	tempSymptom(t, pool, "test_active_082", false)
	p, err = svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{})
	require.NoError(t, err)
	require.Equal(t, e.ID, p.Entries[0].ID)
	require.Equal(t, "Prueba", p.Entries[0].Symptoms[0].Name)
}

func TestRepository_NothingOfAPersonShowsInAChildNorTheOtherWayRound(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	fam := newFamily(t, pool, account.PlanFree)
	child, person := illnesslog.ChildSubject(fam.childID), illnesslog.PersonSubject(fam.accountID)

	c, err := svc.Create(ctx, child, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), Note: "del hijo"})
	require.NoError(t, err)
	p, err := svc.Create(ctx, person, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Hour), Temperature: f(37), Note: "de la persona"})
	require.NoError(t, err)

	cl, err := svc.List(ctx, child, owner(fam.accountID), illnesslog.ListQuery{})
	require.NoError(t, err)
	require.Len(t, cl.Entries, 1)
	require.Equal(t, c.ID, cl.Entries[0].ID)
	pl, err := svc.List(ctx, person, owner(fam.accountID), illnesslog.ListQuery{})
	require.NoError(t, err)
	require.Len(t, pl.Entries, 1)
	require.Equal(t, p.ID, pl.Entries[0].ID)
	require.Equal(t, 1, pl.Total)

	// another person's log is empty for this one
	other := newAccount(t, pool, "Otra")
	ol, err := svc.List(ctx, illnesslog.PersonSubject(other), owner(other), illnesslog.ListQuery{})
	require.NoError(t, err)
	require.Empty(t, ol.Entries)
}

func TestRepository_UnknownSubject(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	_, err := svc.Create(ctx, illnesslog.ChildSubject(uuid.New()), owner(uuid.New()), illnesslog.Input{RecordedAt: nowAt(0), Note: "x"})
	require.ErrorIs(t, err, illnesslog.ErrSubjectNotFound)
	_, err = svc.Create(ctx, illnesslog.PersonSubject(uuid.New()), owner(uuid.New()), illnesslog.Input{RecordedAt: nowAt(0), Note: "x"})
	require.ErrorIs(t, err, illnesslog.ErrSubjectNotFound)
}

func TestCreate_TheCapHoldsWithSimultaneousRequests(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	fam := newFamily(t, pool, account.PlanFree)
	_, err := pool.Exec(ctx, `
		INSERT INTO illness_log_entries (account_id, child_id, recorded_at, utc_offset_minutes, note, created_by_account_id)
		SELECT $2, $1, now() - interval '1 day', 0, 'x', $2 FROM generate_series(1, $3)`, fam.childID, fam.accountID, illnesslog.MaxPerSubject-3)
	require.NoError(t, err)
	repo := illnesslog.NewRepository(pool)
	note := "una más"
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := repo.Create(ctx, illnesslog.ChildSubject(fam.childID), fam.accountID, illnesslog.Cleaned{RecordedAt: time.Now(), Note: &note})
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	limited := 0
	for err := range errs {
		if err != nil {
			require.ErrorIs(t, err, illnesslog.ErrLimitExceeded)
			limited++
		}
	}
	require.Equal(t, 5, limited)
	var n int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM illness_log_entries WHERE child_id = $1`, fam.childID).Scan(&n))
	require.Equal(t, illnesslog.MaxPerSubject, n)
}

func TestRepository_APoolThatFailsIsAnError(t *testing.T) {
	pool := closedPool(t)
	ctx := context.Background()
	repo := illnesslog.NewRepository(pool)
	_, err := repo.Create(ctx, illnesslog.ChildSubject(uuid.New()), uuid.New(), illnesslog.Cleaned{})
	require.Error(t, err)
	_, err = repo.List(ctx, illnesslog.ChildSubject(uuid.New()), illnesslog.ListQuery{})
	require.Error(t, err)
	svc := illnesslog.NewService(repo)
	_, err = svc.List(ctx, illnesslog.ChildSubject(uuid.New()), owner(uuid.New()), illnesslog.ListQuery{})
	require.Error(t, err)
	_, err = svc.Create(ctx, illnesslog.ChildSubject(uuid.New()), owner(uuid.New()), illnesslog.Input{RecordedAt: nowAt(0), Note: "x"})
	require.Error(t, err)
}

func TestService_UsesItsClock(t *testing.T) {
	pool := testPool(t)
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	fixed := time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)
	svc.SetNow(func() time.Time { return fixed })
	fam := newFamily(t, pool, account.PlanFree)
	_, err := svc.Create(context.Background(), illnesslog.ChildSubject(fam.childID), owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(0), Note: "x"})
	var verrs illnesslog.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "future", fieldCodes(verrs)["recordedAt"])
}

// --- the handler, behind a stand-in of the access middleware ---

type env struct {
	router http.Handler
	log    *capture
	fam    family
}

func newEnv(t *testing.T, level access.Level, pool *pgxpool.Pool) *env {
	t.Helper()
	if pool == nil {
		pool = testPool(t)
	}
	e := &env{log: &capture{}, fam: newFamily(t, testPool(t), account.PlanFree)}
	h := illnesslog.NewHandler(illnesslog.NewService(illnesslog.NewRepository(pool)), httpx.NewResponder(e.log))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			actor := e.fam.accountID
			if req.Header.Get("X-No-Actor") != "" {
				actor = uuid.Nil
			}
			next.ServeHTTP(w, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: level, ActorAccountID: actor})))
		})
	})
	r.Get("/children/{childId}/illness-log", h.List)
	r.Post("/children/{childId}/illness-log", h.Create)
	r.Get("/accounts/{accountId}/illness-log", h.List)
	r.Post("/accounts/{accountId}/illness-log", h.Create)
	r.Get("/x/illness-log", h.List)
	e.router = r
	return e
}

func (e *env) do(t *testing.T, method, path, body string, headers ...string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, req)
	return rec
}

func TestHandler_TheContract(t *testing.T) {
	e := newEnv(t, access.Full, nil)
	base := "/children/" + e.fam.childID.String() + "/illness-log"
	consultation := addConsultation(t, testPool(t), e.fam.accountID, &e.fam.childID, "Dra. Pérez")

	body := `{"recordedAt":"` + nowAt(-time.Minute) + `","utcOffsetMinutes":-360,"temperature":38.5,"measureSite":"axillary","symptomCodes":["cough"],"note":"vomitó una vez","consultationId":"` + consultation.String() + `"}`
	created := e.do(t, http.MethodPost, base, body)
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	var entry struct {
		ID               string
		RecordedAt       string
		UTCOffsetMinutes int
		Temperature      float64
		MeasureSite      string
		Symptoms         []struct{ Code, Name string }
		Note             string
		Consultation     struct{ ID, DoctorName, Date string }
		CreatedByName    string
		CorrectedByName  *string
		CorrectedAt      *string
		Version          int
		CanEdit          bool
	}
	require.NoError(t, json.Unmarshal(created.Body.Bytes(), &entry))
	require.Equal(t, 38.5, entry.Temperature)
	require.Equal(t, "axillary", entry.MeasureSite)
	require.Equal(t, "cough", entry.Symptoms[0].Code)
	require.Equal(t, "Tos", entry.Symptoms[0].Name)
	require.Equal(t, "Dra. Pérez", entry.Consultation.DoctorName)
	require.Equal(t, "Ana", entry.CreatedByName)
	require.Equal(t, -360, entry.UTCOffsetMinutes)
	require.Nil(t, entry.CorrectedAt)
	require.Equal(t, 1, entry.Version)
	require.True(t, entry.CanEdit)

	// a second one with nothing but a note: the null fields are present and symptoms is []
	e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(-2*time.Hour)+`","note":"solo nota"}`)
	list := e.do(t, http.MethodGet, base+"?limit=1", "")
	require.Equal(t, http.StatusOK, list.Code, list.Body.String())
	var l struct {
		Entries    []json.RawMessage
		NextCursor *string
		Total      int
	}
	require.NoError(t, json.Unmarshal(list.Body.Bytes(), &l))
	require.Len(t, l.Entries, 1)
	require.NotNil(t, l.NextCursor)
	require.Equal(t, 2, l.Total)

	next := e.do(t, http.MethodGet, base+"?before="+*l.NextCursor, "")
	require.Equal(t, http.StatusOK, next.Code)
	require.Contains(t, next.Body.String(), `"temperature":null`)
	require.Contains(t, next.Body.String(), `"symptoms":[]`)
	require.Contains(t, next.Body.String(), `"nextCursor":null`)

	filtered := e.do(t, http.MethodGet, base+"?consultationId="+consultation.String(), "")
	require.Equal(t, http.StatusOK, filtered.Code)
	require.Contains(t, filtered.Body.String(), `"total":1`)
}

func TestHandler_Errors(t *testing.T) {
	e := newEnv(t, access.Full, nil)
	base := "/children/" + e.fam.childID.String() + "/illness-log"
	secret := "una-nota-muy-privada-xyz"

	empty := e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(0)+`"}`)
	require.Equal(t, http.StatusBadRequest, empty.Code)
	require.Contains(t, empty.Body.String(), `"field":"entry"`)
	require.Contains(t, empty.Body.String(), `"message":"empty"`)

	future := e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(time.Hour)+`","note":"`+secret+`"}`)
	require.Equal(t, http.StatusBadRequest, future.Code)
	require.Contains(t, future.Body.String(), `"message":"future"`)
	require.NotContains(t, future.Body.String(), secret)

	require.Equal(t, http.StatusBadRequest, e.do(t, http.MethodPost, base, `{no json`).Code)
	require.Equal(t, http.StatusBadRequest, e.do(t, http.MethodGet, base+"?limit=0", "").Code)
	require.Equal(t, http.StatusBadRequest, e.do(t, http.MethodGet, base+"?limit=abc", "").Code)
	require.Equal(t, http.StatusBadRequest, e.do(t, http.MethodGet, base+"?consultationId=nope", "").Code)
	require.Equal(t, http.StatusBadRequest, e.do(t, http.MethodGet, base+"?before=nope", "").Code)
	require.Equal(t, http.StatusNotFound, e.do(t, http.MethodGet, "/children/no-es-uuid/illness-log", "").Code)
	require.Equal(t, http.StatusNotFound, e.do(t, http.MethodGet, "/accounts/no-es-uuid/illness-log", "").Code)
	require.Equal(t, http.StatusNotFound, e.do(t, http.MethodGet, "/x/illness-log", "").Code, "neither a child nor an account")
	require.Equal(t, http.StatusNotFound, e.do(t, http.MethodPost, "/children/"+uuid.NewString()+"/illness-log", `{"recordedAt":"`+nowAt(0)+`","note":"x"}`).Code)
	require.Equal(t, http.StatusInternalServerError, e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(0)+`","note":"x"}`, "X-No-Actor", "1").Code)

	// the cap is a 422 the screen words
	pool := testPool(t)
	_, err := pool.Exec(context.Background(), `
		INSERT INTO illness_log_entries (account_id, child_id, recorded_at, utc_offset_minutes, note, created_by_account_id)
		SELECT $2, $1, now() - interval '1 day', 0, 'x', $2 FROM generate_series(1, $3)`, e.fam.childID, e.fam.accountID, illnesslog.MaxPerSubject)
	require.NoError(t, err)
	capped := e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(0)+`","note":"`+secret+`"}`)
	require.Equal(t, http.StatusUnprocessableEntity, capped.Code)
	require.Contains(t, capped.Body.String(), "illness_log_limit_exceeded")
	require.Contains(t, capped.Body.String(), `"limit":"5000"`)

	// error_logs gets the fixed messages and never what was written
	time.Sleep(300 * time.Millisecond)
	require.NotEmpty(t, e.log.all())
	for _, row := range e.log.all() {
		require.NotContains(t, row.Message, secret)
		require.NotContains(t, row.Endpoint, secret)
		require.NotContains(t, row.Endpoint, e.fam.childID.String()[:8], "the route template, not the address")
	}
}

func TestHandler_ThePersonsLogHasTheSameShape(t *testing.T) {
	e := newEnv(t, access.Full, nil)
	base := "/accounts/" + e.fam.accountID.String() + "/illness-log"
	created := e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(0)+`","temperature":37.2}`)
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	list := e.do(t, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, list.Code)
	require.Contains(t, list.Body.String(), `"total":1`)
	child := e.do(t, http.MethodGet, "/children/"+e.fam.childID.String()+"/illness-log", "")
	require.Contains(t, child.Body.String(), `"total":0`, "nothing of the person in the child")
}

func TestHandler_AMarkLevelActorCannotCorrect(t *testing.T) {
	e := newEnv(t, access.Mark, nil)
	base := "/children/" + e.fam.childID.String() + "/illness-log"
	created := e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(0)+`","note":"mía"}`)
	require.Equal(t, http.StatusCreated, created.Code)
	require.Contains(t, created.Body.String(), `"canEdit":true`, "the author")
	// the same entry read by somebody else with Mark
	pool := testPool(t)
	other := newAccount(t, pool, "Otra")
	_, err := pool.Exec(context.Background(), `UPDATE illness_log_entries SET created_by_account_id = $2 WHERE child_id = $1`, e.fam.childID, other)
	require.NoError(t, err)
	list := e.do(t, http.MethodGet, base, "")
	require.Contains(t, list.Body.String(), `"canEdit":false`)
}

func TestHandler_ADatabaseThatFailsIs500(t *testing.T) {
	e := newEnv(t, access.Full, closedPool(t))
	base := "/children/" + e.fam.childID.String() + "/illness-log"
	require.Equal(t, http.StatusInternalServerError, e.do(t, http.MethodGet, base, "").Code)
	require.Equal(t, http.StatusInternalServerError, e.do(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(0)+`","note":"x"}`).Code)
}

func TestTheNoteNeverAppearsInATemplateOrAMessage(t *testing.T) {
	// the packages' fixed messages are plain constants: none interpolates what the parent wrote
	_, errs := illnesslog.Validate(illnesslog.Input{RecordedAt: nowAt(0), Note: strings.Repeat("secreto ", 100)}, time.Now())
	require.NotContains(t, errs.Error(), "secreto")
}
