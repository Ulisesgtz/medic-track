package illnesslog_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
)

func mark(a uuid.UUID) illnesslog.Actor { return illnesslog.Actor{AccountID: a, Full: false} }

func newSvc(t *testing.T) (*illnesslog.Service, *family) {
	t.Helper()
	pool := testPool(t)
	fam := newFamily(t, pool, account.PlanFree)
	return illnesslog.NewService(illnesslog.NewRepository(pool)), &fam
}

func TestUpdate_CorrectsAndStampsOnlyWhenSomethingChanged(t *testing.T) {
	svc, fam := newSvc(t)
	ctx := context.Background()
	subject := illnesslog.ChildSubject(fam.childID)
	pool := testPool(t)
	cons := addConsultation(t, pool, fam.accountID, &fam.childID, "Dra. Pérez")
	tempSymptom(t, pool, "test_retired_illness", true)

	at := nowAt(-2 * time.Hour)
	e, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: at, UTCOffsetMinutes: -360, Temperature: f(39.5),
		MeasureSite: "oral", SymptomCodes: []string{"cough", "test_retired_illness"}, Note: "nota"})
	require.NoError(t, err)

	// the same thing again: no mark, same version
	same, err := svc.Update(ctx, subject, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: at, UTCOffsetMinutes: -360, Temperature: f(39.5),
		MeasureSite: "oral", SymptomCodes: []string{"test_retired_illness", "cough"}, Note: " nota ", ExpectedVersion: 1})
	require.NoError(t, err)
	require.Equal(t, 1, same.Version)
	require.Nil(t, same.CorrectedAt)

	// a symptom retired from the catalog stays on the entry when it is corrected
	_, err = pool.Exec(ctx, `UPDATE symptoms SET active = false WHERE code = 'test_retired_illness'`)
	require.NoError(t, err)

	other := newAccount(t, pool, "Luis")
	fixed, err := svc.Update(ctx, subject, owner(other), e.ID, illnesslog.Input{RecordedAt: at, UTCOffsetMinutes: -360, Temperature: f(38.5),
		MeasureSite: "axillary", SymptomCodes: []string{"test_retired_illness"}, ConsultationID: cons.String(), ExpectedVersion: 1})
	require.NoError(t, err)
	require.Equal(t, 2, fixed.Version)
	require.Equal(t, 38.5, *fixed.Temperature())
	require.Nil(t, fixed.Note, "the note was left out")
	require.Equal(t, "Luis", *fixed.CorrectedByName)
	require.NotNil(t, fixed.CorrectedAt)
	require.Equal(t, "Ana", *fixed.CreatedByName)
	require.Len(t, fixed.Symptoms, 1)
	require.Equal(t, "Dra. Pérez", fixed.Consultation.DoctorName)

	// a retired symptom the entry does NOT have can't be added
	_, err = svc.Update(ctx, subject, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: at, Note: "x", SymptomCodes: []string{"nope-code"}, ExpectedVersion: 2})
	var verrs illnesslog.ValidationErrors
	require.ErrorAs(t, err, &verrs)

	// unlinking the consultation is a change too
	unlinked, err := svc.Update(ctx, subject, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: at, UTCOffsetMinutes: -360, Temperature: f(38.5),
		MeasureSite: "axillary", SymptomCodes: []string{"test_retired_illness"}, ExpectedVersion: 2})
	require.NoError(t, err)
	require.Nil(t, unlinked.Consultation)
	require.Equal(t, 3, unlinked.Version)
}

func TestUpdate_TheSameChecksAsCreating(t *testing.T) {
	svc, fam := newSvc(t)
	ctx := context.Background()
	pool := testPool(t)
	subject := illnesslog.ChildSubject(fam.childID)
	e, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "x"})
	require.NoError(t, err)

	// nothing written
	_, err = svc.Update(ctx, subject, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: nowAt(-time.Hour), ExpectedVersion: 1})
	var verrs illnesslog.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "empty", fieldCodes(verrs)["entry"])

	// before the birth
	_, err = svc.Update(ctx, subject, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: fam.birth.AddDate(0, 0, -3).UTC().Format(time.RFC3339), Note: "x", ExpectedVersion: 1})
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "before_birth", fieldCodes(verrs)["recordedAt"])

	// a consultation of another child
	otherFam := newFamily(t, pool, account.PlanFree)
	foreign := addConsultation(t, pool, otherFam.accountID, &otherFam.childID, "Otro")
	_, err = svc.Update(ctx, subject, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "x", ConsultationID: foreign.String(), ExpectedVersion: 1})
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "invalid", fieldCodes(verrs)["consultationId"])

	// the symptom check inside the transaction
	_, err = svc.Update(ctx, subject, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "x", SymptomCodes: []string{"no-existe"}, ExpectedVersion: 1})
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "invalid", fieldCodes(verrs)["symptomCodes"])

	// nothing of that changed the entry
	page, err := svc.List(ctx, subject, owner(fam.accountID), illnesslog.ListQuery{})
	require.NoError(t, err)
	require.Equal(t, 1, page.Entries[0].Version)
}

func TestUpdateAndDelete_ThePermissionsAndTheVersion(t *testing.T) {
	svc, fam := newSvc(t)
	ctx := context.Background()
	pool := testPool(t)
	subject := illnesslog.ChildSubject(fam.childID)
	caregiver := newAccount(t, pool, "Cuidadora")
	stranger := newAccount(t, pool, "Ajena")

	byOwner, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "de la dueña"})
	require.NoError(t, err)
	byCaregiver, err := svc.Create(ctx, subject, mark(caregiver), illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "de la cuidadora"})
	require.NoError(t, err)
	require.True(t, byCaregiver.CanEdit)
	require.True(t, mustCreate(t, svc, subject, owner(fam.accountID)).CanEdit)

	in := func(v int) illnesslog.Input {
		return illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "cambiada", ExpectedVersion: v}
	}
	// a Caregiver: only what they wrote
	_, err = svc.Update(ctx, subject, mark(caregiver), byOwner.ID, in(1))
	require.ErrorIs(t, err, illnesslog.ErrForbidden)
	require.ErrorIs(t, svc.Delete(ctx, subject, mark(caregiver), byOwner.ID, 1), illnesslog.ErrForbidden)
	mine, err := svc.Update(ctx, subject, mark(caregiver), byCaregiver.ID, in(1))
	require.NoError(t, err)
	require.Equal(t, 2, mine.Version)
	require.Equal(t, "Cuidadora", *mine.CorrectedByName)
	// the owner (Full) corrects what a Caregiver wrote
	changedByOwner := in(2)
	changedByOwner.Note = "corregida por la dueña"
	_, err = svc.Update(ctx, subject, owner(fam.accountID), byCaregiver.ID, changedByOwner)
	require.NoError(t, err)

	// a version that is not the saved one
	_, err = svc.Update(ctx, subject, owner(fam.accountID), byCaregiver.ID, in(1))
	var conflict *illnesslog.ConflictError
	require.ErrorAs(t, err, &conflict)
	require.Equal(t, 3, conflict.CurrentVersion)
	require.ErrorAs(t, svc.Delete(ctx, subject, owner(fam.accountID), byCaregiver.ID, 1), &conflict)

	// permissions are asked before the version: no version leaks to who may not touch it
	err = svc.Delete(ctx, subject, mark(stranger), byOwner.ID, 99)
	require.ErrorIs(t, err, illnesslog.ErrForbidden)
	// an entry whose author was purged is only for Full
	_, err = pool.Exec(ctx, `UPDATE illness_log_entries SET created_by_account_id = NULL WHERE id = $1`, byOwner.ID)
	require.NoError(t, err)
	require.ErrorIs(t, svc.Delete(ctx, subject, mark(fam.accountID), byOwner.ID, 1), illnesslog.ErrForbidden)

	// another subject's entry (or a made up id) is a 404, whoever asks
	otherFam := newFamily(t, pool, account.PlanFree)
	_, err = svc.Update(ctx, illnesslog.ChildSubject(otherFam.childID), owner(otherFam.accountID), byOwner.ID, in(1))
	require.ErrorIs(t, err, illnesslog.ErrNotFound)
	require.ErrorIs(t, svc.Delete(ctx, subject, owner(fam.accountID), uuid.New(), 1), illnesslog.ErrNotFound)

	// deleting is for real, with its symptoms
	withSymptom, err := svc.Create(ctx, subject, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Hour), SymptomCodes: []string{"cough"}})
	require.NoError(t, err)
	require.NoError(t, svc.Delete(ctx, subject, owner(fam.accountID), withSymptom.ID, 1))
	var n int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM illness_log_symptoms WHERE entry_id = $1`, withSymptom.ID).Scan(&n))
	require.Zero(t, n)
	require.ErrorIs(t, svc.Delete(ctx, subject, owner(fam.accountID), withSymptom.ID, 1), illnesslog.ErrNotFound)
}

func mustCreate(t *testing.T, svc *illnesslog.Service, s illnesslog.Subject, a illnesslog.Actor) *illnesslog.Entry {
	t.Helper()
	e, err := svc.Create(context.Background(), s, a, illnesslog.Input{RecordedAt: nowAt(-time.Minute), Note: "x"})
	require.NoError(t, err)
	return e
}

func TestUpdateAndDelete_ThePersonsEntries(t *testing.T) {
	svc, fam := newSvc(t)
	ctx := context.Background()
	pool := testPool(t)
	person := illnesslog.PersonSubject(fam.accountID)
	cons := addConsultation(t, pool, fam.accountID, nil, "Propia")
	childCons := addConsultation(t, pool, fam.accountID, &fam.childID, "Del hijo")

	e, err := svc.Create(ctx, person, owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Hour), Temperature: f(37.9), ConsultationID: cons.String()})
	require.NoError(t, err)
	require.Equal(t, "Propia", e.Consultation.DoctorName)

	// a child's consultation can't be linked to the person's entry, and the person's can't be linked to a child's
	_, err = svc.Update(ctx, person, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: nowAt(-time.Hour), Temperature: f(37.9), ConsultationID: childCons.String(), ExpectedVersion: 1})
	var verrs illnesslog.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	_, err = svc.Create(ctx, illnesslog.ChildSubject(fam.childID), owner(fam.accountID), illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "x", ConsultationID: cons.String()})
	require.ErrorAs(t, err, &verrs)

	// no check against a birth date for a person
	old, err := svc.Update(ctx, person, owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: "1990-01-01T00:00:00Z", Temperature: f(37.9), ExpectedVersion: 1})
	require.NoError(t, err)
	require.Equal(t, 2, old.Version)

	// the entry of the person is not reachable through a child, nor the child's through the person
	_, err = svc.Update(ctx, illnesslog.ChildSubject(fam.childID), owner(fam.accountID), e.ID, illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "x", ExpectedVersion: 2})
	require.ErrorIs(t, err, illnesslog.ErrNotFound)
	childEntry := mustCreate(t, svc, illnesslog.ChildSubject(fam.childID), owner(fam.accountID))
	require.ErrorIs(t, svc.Delete(ctx, person, owner(fam.accountID), childEntry.ID, 1), illnesslog.ErrNotFound)
	require.NoError(t, svc.Delete(ctx, person, owner(fam.accountID), e.ID, 2))

	// an unknown person (the subject row is locked first)
	_, err = svc.Update(ctx, illnesslog.PersonSubject(uuid.New()), owner(uuid.New()), e.ID, illnesslog.Input{RecordedAt: nowAt(-time.Hour), Note: "x", ExpectedVersion: 1})
	require.ErrorIs(t, err, illnesslog.ErrSubjectNotFound)
}

func TestChart_ThePlanIsDecidedFirstAndOnlyTemperaturesAreDrawn(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))

	free := newFamily(t, pool, account.PlanFree)
	paid := newFamily(t, pool, account.PlanPaid)
	for _, fam := range []family{free, paid} {
		s := illnesslog.ChildSubject(fam.childID)
		mustCreateAt(t, svc, s, fam.accountID, nowAt(-72*time.Hour), f(37.2))
		mustCreateAt(t, svc, s, fam.accountID, nowAt(-48*time.Hour), nil)
		mustCreateAt(t, svc, s, fam.accountID, nowAt(-24*time.Hour), f(38.6))
	}

	// free: no data at all, not even for a period with nothing
	_, err := svc.Chart(ctx, illnesslog.ChildSubject(free.childID), illnesslog.ChartQuery{})
	require.ErrorIs(t, err, illnesslog.ErrPlanRequired)

	s := illnesslog.ChildSubject(paid.childID)
	all, err := svc.Chart(ctx, s, illnesslog.ChartQuery{})
	require.NoError(t, err)
	require.Len(t, all.Points, 2, "the entry without a temperature is not a point")
	require.Equal(t, 37.2, all.Points[0].Temperature())
	require.Equal(t, 38.6, all.Points[1].Temperature())
	require.True(t, all.First.Before(*all.Last))

	from, to := time.Now().Add(-30*time.Hour), time.Now()
	last, err := svc.Chart(ctx, s, illnesslog.ChartQuery{From: &from, To: &to})
	require.NoError(t, err)
	require.Len(t, last.Points, 1)
	require.NotNil(t, last.First, "first and last are the subject's, not the period's")
	require.True(t, last.First.Before(from))

	empty := time.Now().Add(-400 * time.Hour)
	none, err := svc.Chart(ctx, s, illnesslog.ChartQuery{From: &empty, To: &empty})
	require.NoError(t, err)
	require.Empty(t, none.Points)
	require.NotNil(t, none.Points, "[] not null")

	// the period: not backwards, at most 400 days
	var verrs illnesslog.ValidationErrors
	_, err = svc.Chart(ctx, s, illnesslog.ChartQuery{From: &to, To: &from})
	require.ErrorAs(t, err, &verrs)
	wide := to.AddDate(-2, 0, 0)
	_, err = svc.Chart(ctx, s, illnesslog.ChartQuery{From: &wide, To: &to})
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "out_of_range", fieldCodes(verrs)["to"])
	onlyFrom, err := svc.Chart(ctx, s, illnesslog.ChartQuery{From: &from})
	require.NoError(t, err)
	require.Len(t, onlyFrom.Points, 1)

	_, err = svc.Chart(ctx, illnesslog.ChildSubject(uuid.New()), illnesslog.ChartQuery{})
	require.ErrorIs(t, err, illnesslog.ErrSubjectNotFound)
}

func mustCreateAt(t *testing.T, svc *illnesslog.Service, s illnesslog.Subject, actor uuid.UUID, at string, temp *float64) {
	t.Helper()
	in := illnesslog.Input{RecordedAt: at, Temperature: temp}
	if temp == nil {
		in.Note = "sin temperatura"
	}
	_, err := svc.Create(context.Background(), s, owner(actor), in)
	require.NoError(t, err)
}

func TestChart_ThePersonsPlanIsHerOwnOrHerFamilys(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))

	free := newFamily(t, pool, account.PlanFree)
	paid := newFamily(t, pool, account.PlanPaid)
	member := newAccount(t, pool, "Integrante")
	_, err := pool.Exec(ctx, `INSERT INTO family_members (family_account_id, account_id, role, invited_by_account_id, status) VALUES ($1, $2, 'tutor', $1, 'active')`, paid.accountID, member)
	require.NoError(t, err)

	for _, id := range []uuid.UUID{free.accountID, paid.accountID, member} {
		mustCreateAt(t, svc, illnesslog.PersonSubject(id), id, nowAt(-time.Hour), f(36.8))
	}
	_, err = svc.Chart(ctx, illnesslog.PersonSubject(free.accountID), illnesslog.ChartQuery{})
	require.ErrorIs(t, err, illnesslog.ErrPlanRequired)
	for _, id := range []uuid.UUID{paid.accountID, member} {
		c, err := svc.Chart(ctx, illnesslog.PersonSubject(id), illnesslog.ChartQuery{})
		require.NoError(t, err)
		require.Len(t, c.Points, 1, "nothing of the children in the person's chart")
	}
	_, err = svc.Chart(ctx, illnesslog.PersonSubject(uuid.New()), illnesslog.ChartQuery{})
	require.ErrorIs(t, err, illnesslog.ErrSubjectNotFound)
}

func TestRepository_WritesOnAClosedPoolAreErrors(t *testing.T) {
	testPool(t)
	svc := illnesslog.NewService(illnesslog.NewRepository(closedPool(t)))
	ctx := context.Background()
	s := illnesslog.ChildSubject(uuid.New())
	_, err := svc.Update(ctx, s, owner(uuid.New()), uuid.New(), illnesslog.Input{RecordedAt: nowAt(0), Note: "x"})
	require.Error(t, err)
	require.Error(t, svc.Delete(ctx, s, owner(uuid.New()), uuid.New(), 1))
	_, err = svc.Chart(ctx, s, illnesslog.ChartQuery{})
	require.Error(t, err)
}

// --- the handler: who the session is and its level come from headers of this stand-in ---

func newWriteEnv(t *testing.T) *env {
	t.Helper()
	pool := testPool(t)
	e := &env{log: &capture{}, fam: newFamily(t, pool, account.PlanFree)}
	h := illnesslog.NewHandler(illnesslog.NewService(illnesslog.NewRepository(pool)), httpx.NewResponder(e.log))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			actor := e.fam.accountID
			if raw := req.Header.Get("X-Actor"); raw != "" {
				actor = uuid.MustParse(raw)
			}
			level := access.Full
			if req.Header.Get("X-Level") == "mark" {
				level = access.Mark
			}
			next.ServeHTTP(w, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: level, ActorAccountID: actor})))
		})
	})
	for _, base := range []string{"/children/{childId}", "/accounts/{accountId}"} {
		r.Get(base+"/illness-log", h.List)
		r.Post(base+"/illness-log", h.Create)
		r.Get(base+"/illness-log/chart", h.Chart)
		r.Put(base+"/illness-log/{entryId}", h.Update)
		r.Delete(base+"/illness-log/{entryId}", h.Delete)
	}
	e.router = r
	return e
}

func (e *env) req(t *testing.T, method, path, body string, headers ...string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, req)
	return rec
}

func TestHandler_CorrectAndDelete(t *testing.T) {
	e := newWriteEnv(t)
	pool := testPool(t)
	base := "/children/" + e.fam.childID.String() + "/illness-log"
	secret := "nota-privada-abc"

	created := e.req(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(-time.Hour)+`","temperature":39.5,"note":"`+secret+`"}`)
	require.Equal(t, http.StatusCreated, created.Code)
	var entry struct {
		ID      string
		Version int
	}
	require.NoError(t, json.Unmarshal(created.Body.Bytes(), &entry))
	path := base + "/" + entry.ID

	put := e.req(t, http.MethodPut, path, `{"recordedAt":"`+nowAt(-time.Hour)+`","temperature":38.5,"expectedVersion":1}`)
	require.Equal(t, http.StatusOK, put.Code, put.Body.String())
	require.Contains(t, put.Body.String(), `"version":2`)
	require.Contains(t, put.Body.String(), `"correctedByName":"Ana"`)

	conflict := e.req(t, http.MethodPut, path, `{"recordedAt":"`+nowAt(-time.Hour)+`","temperature":38.5,"note":"`+secret+`","expectedVersion":1}`)
	require.Equal(t, http.StatusConflict, conflict.Code)
	require.Contains(t, conflict.Body.String(), `"error":"illness_log_conflict"`)
	require.Contains(t, conflict.Body.String(), `"currentVersion":2`)
	require.NotContains(t, conflict.Body.String(), secret)

	require.Equal(t, http.StatusBadRequest, e.req(t, http.MethodPut, path, `{"recordedAt":"`+nowAt(0)+`","expectedVersion":2}`).Code)
	require.Equal(t, http.StatusBadRequest, e.req(t, http.MethodPut, path, `{nope`).Code)
	require.Equal(t, http.StatusNotFound, e.req(t, http.MethodPut, base+"/no-es-uuid", `{}`).Code)
	require.Equal(t, http.StatusNotFound, e.req(t, http.MethodPut, "/children/no-es-uuid/illness-log/"+entry.ID, `{}`).Code)
	require.Equal(t, http.StatusNotFound, e.req(t, http.MethodPut, base+"/"+uuid.NewString(), `{"recordedAt":"`+nowAt(-time.Hour)+`","note":"x","expectedVersion":1}`).Code)

	// a Caregiver (Mark, another account) is refused on the owner's entry
	caregiver := newAccount(t, pool, "Cuidadora")
	forbidden := e.req(t, http.MethodPut, path, `{"recordedAt":"`+nowAt(-time.Hour)+`","note":"x","expectedVersion":2}`, "X-Actor", caregiver.String(), "X-Level", "mark")
	require.Equal(t, http.StatusForbidden, forbidden.Code)
	require.Contains(t, forbidden.Body.String(), "illness_log_forbidden")
	require.Equal(t, http.StatusForbidden, e.req(t, http.MethodDelete, path, `{"expectedVersion":2}`, "X-Actor", caregiver.String(), "X-Level", "mark").Code)
	// ... but not on their own
	mine := e.req(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(-time.Hour)+`","note":"mía"}`, "X-Actor", caregiver.String(), "X-Level", "mark")
	require.Equal(t, http.StatusCreated, mine.Code)
	var m struct{ ID string }
	require.NoError(t, json.Unmarshal(mine.Body.Bytes(), &m))
	require.Equal(t, http.StatusNoContent, e.req(t, http.MethodDelete, base+"/"+m.ID, `{"expectedVersion":1}`, "X-Actor", caregiver.String(), "X-Level", "mark").Code)

	require.Equal(t, http.StatusBadRequest, e.req(t, http.MethodDelete, path, `{nope`).Code)
	require.Equal(t, http.StatusNotFound, e.req(t, http.MethodDelete, base+"/no-es-uuid", `{}`).Code)
	require.Equal(t, http.StatusConflict, e.req(t, http.MethodDelete, path, `{"expectedVersion":1}`).Code)
	del := e.req(t, http.MethodDelete, path, `{"expectedVersion":2}`)
	require.Equal(t, http.StatusNoContent, del.Code)
	require.Equal(t, http.StatusNotFound, e.req(t, http.MethodDelete, path, `{"expectedVersion":2}`).Code)

	time.Sleep(300 * time.Millisecond)
	for _, row := range e.log.all() {
		require.NotContains(t, row.Message, secret)
		require.NotContains(t, row.Endpoint, entry.ID)
	}
}

func TestHandler_TheChartAndItsPlan(t *testing.T) {
	e := newWriteEnv(t)
	pool := testPool(t)
	base := "/children/" + e.fam.childID.String() + "/illness-log"
	require.Equal(t, http.StatusCreated, e.req(t, http.MethodPost, base, `{"recordedAt":"`+nowAt(-time.Hour)+`","temperature":38.5,"measureSite":"ear"}`).Code)

	// the free plan: 422, the reason and not a single point
	free := e.req(t, http.MethodGet, base+"/chart", "")
	require.Equal(t, http.StatusUnprocessableEntity, free.Code)
	require.Contains(t, free.Body.String(), `"reason":"illness_chart"`)
	require.NotContains(t, free.Body.String(), "points")
	require.NotContains(t, free.Body.String(), "38.5")

	_, err := pool.Exec(context.Background(), `UPDATE accounts SET plan = 'paid' WHERE id = $1`, e.fam.accountID)
	require.NoError(t, err)
	paid := e.req(t, http.MethodGet, base+"/chart", "")
	require.Equal(t, http.StatusOK, paid.Code, paid.Body.String())
	var out struct {
		Points []struct {
			Temperature float64
			MeasureSite string
		}
		First, Last string
	}
	require.NoError(t, json.Unmarshal(paid.Body.Bytes(), &out))
	require.Len(t, out.Points, 1)
	require.Equal(t, 38.5, out.Points[0].Temperature)
	require.Equal(t, "ear", out.Points[0].MeasureSite)
	require.NotEmpty(t, out.First)

	from := strconv.Quote(time.Now().Add(-48 * time.Hour).UTC().Format(time.RFC3339))
	to := time.Now().UTC().Format(time.RFC3339)
	ranged := e.req(t, http.MethodGet, base+"/chart?from="+from[1:len(from)-1]+"&to="+to, "")
	require.Equal(t, http.StatusOK, ranged.Code, ranged.Body.String())
	empty := e.req(t, http.MethodGet, "/accounts/"+e.fam.accountID.String()+"/illness-log/chart", "")
	require.Equal(t, http.StatusOK, empty.Code)
	require.Contains(t, empty.Body.String(), `"points":[]`)
	require.Contains(t, empty.Body.String(), `"first":null`)

	require.Equal(t, http.StatusBadRequest, e.req(t, http.MethodGet, base+"/chart?from=ayer", "").Code)
	require.Equal(t, http.StatusBadRequest, e.req(t, http.MethodGet, base+"/chart?from=2020-01-01T00:00:00Z&to=2026-01-01T00:00:00Z", "").Code)
	require.Equal(t, http.StatusNotFound, e.req(t, http.MethodGet, "/children/no-es-uuid/illness-log/chart", "").Code)
	require.Equal(t, http.StatusNotFound, e.req(t, http.MethodGet, "/children/"+uuid.NewString()+"/illness-log/chart", "").Code)
}

func TestHandler_TheWritesOnAClosedDatabaseAre500(t *testing.T) {
	pool := testPool(t)
	fam := newFamily(t, pool, account.PlanFree)
	e := &env{log: &capture{}, fam: fam}
	h := illnesslog.NewHandler(illnesslog.NewService(illnesslog.NewRepository(closedPool(t))), httpx.NewResponder(e.log))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			next.ServeHTTP(w, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: access.Full, ActorAccountID: fam.accountID})))
		})
	})
	r.Put("/children/{childId}/illness-log/{entryId}", h.Update)
	r.Delete("/children/{childId}/illness-log/{entryId}", h.Delete)
	r.Get("/children/{childId}/illness-log/chart", h.Chart)
	e.router = r
	p := "/children/" + fam.childID.String() + "/illness-log/" + uuid.NewString()
	require.Equal(t, http.StatusInternalServerError, e.req(t, http.MethodPut, p, `{"recordedAt":"`+nowAt(-time.Hour)+`","note":"x"}`).Code)
	require.Equal(t, http.StatusInternalServerError, e.req(t, http.MethodDelete, p, `{"expectedVersion":1}`).Code)
	require.Equal(t, http.StatusInternalServerError, e.req(t, http.MethodGet, "/children/"+fam.childID.String()+"/illness-log/chart", "").Code)
}
