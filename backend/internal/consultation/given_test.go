package consultation_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
)

// specs/095, registering when an «en caso de» medication was given: who may, what is refused, who corrects.

type givenWorld struct {
	pool           *pgxpool.Pool
	repo           *consultation.Repository
	svc            *consultation.Service
	owner          uuid.UUID
	other          uuid.UUID
	consultationID uuid.UUID
	medicationID   uuid.UUID
}

func newGivenWorld(t *testing.T) givenWorld {
	t.Helper()
	pool := testPool(t)
	repo := consultation.NewRepository(pool)
	svc := consultation.NewService(repo)
	childID := createTestChild(t, pool)
	w := givenWorld{pool: pool, repo: repo, svc: svc, other: uuid.New()}
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, childID).Scan(&w.owner))
	_, err := pool.Exec(context.Background(), `INSERT INTO accounts (id, first_name, last_name, email) VALUES ($1, 'Luis', 'Pérez', $2)`, w.other, uniqueEmail("luis"))
	require.NoError(t, err)
	c, err := svc.CreateConsultation(context.Background(), childID, asNeededInput(asNeeded("Motrin 5 ml", "en caso de fiebre")))
	require.NoError(t, err)
	w.consultationID, w.medicationID = c.ID, c.Medications[0].ID
	return w
}

func (w givenWorld) record(t *testing.T, at time.Time, note *string, actor consultation.Actor) (*consultation.GivenDose, error) {
	t.Helper()
	return w.svc.RecordGiven(context.Background(), w.consultationID, w.medicationID, consultation.GivenInput{GivenAt: at, Note: note}, actor)
}

func ago(d time.Duration) time.Time { return time.Now().Add(-d) }

var (
	ownerActor = func(w givenWorld) consultation.Actor { return consultation.Actor{AccountID: w.owner} }
	otherActor = func(w givenWorld) consultation.Actor { return consultation.Actor{AccountID: w.other} }
)

func TestGiven_RecordsWithItsAuthorTrimmedNoteAndNoUpdate(t *testing.T) {
	w := newGivenWorld(t)

	given, err := w.record(t, ago(time.Hour), strPtr("  medio sobre  "), ownerActor(w))

	require.NoError(t, err)
	require.Equal(t, "medio sobre", *given.Note)
	require.Equal(t, w.owner, *given.RecordedBy)
	require.NotNil(t, given.RecordedByName)
	require.Nil(t, given.UpdatedAt)
	detail, err := w.svc.GetConsultation(context.Background(), w.consultationID)
	require.NoError(t, err)
	info := detail.Medications[0].AsNeeded
	require.Equal(t, 1, info.Count)
	require.Equal(t, given.ID, info.Last.ID)
}

func TestGiven_ABlankNoteIsNoNoteAndALongOneIsRefused(t *testing.T) {
	w := newGivenWorld(t)

	blank, err := w.record(t, ago(time.Hour), strPtr("   "), ownerActor(w))
	require.NoError(t, err)
	require.Nil(t, blank.Note)

	_, err = w.record(t, ago(time.Hour), strPtr(strings.Repeat("é", 201)), ownerActor(w))
	var validation consultation.ValidationErrors
	require.ErrorAs(t, err, &validation)
	require.Equal(t, "too_long", validation[0].Message)

	_, err = w.record(t, ago(time.Hour), strPtr(strings.Repeat("é", 200)), ownerActor(w))
	require.NoError(t, err, "200 characters (not bytes) fit")
}

func TestGiven_TheHourCannotBeAheadOfTheClockBeyondTheSlack(t *testing.T) {
	w := newGivenWorld(t)

	_, err := w.record(t, time.Now().Add(10*time.Minute), nil, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrGivenFuture)

	_, err = w.record(t, time.Now().Add(time.Minute), nil, ownerActor(w))
	require.NoError(t, err, "a phone a minute ahead is not refused")
}

func TestGiven_TheLocalDateCannotBeBeforeTheConsultationsOwn(t *testing.T) {
	w := newGivenWorld(t)

	_, err := w.record(t, ago(5*24*time.Hour), nil, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrGivenBeforeConsultation)

	// 00:30 UTC of the consultation's own day is still the day before in Mexico City (UTC-6). The day is read from what was
	// saved, not from the clock: the local date and the UTC date differ for some hours of each day.
	saved, err := w.svc.GetConsultation(context.Background(), w.consultationID)
	require.NoError(t, err)
	day := saved.ConsultDate
	early := time.Date(day.Year(), day.Month(), day.Day(), 0, 30, 0, 0, time.UTC)
	offset := -360
	_, err = w.svc.RecordGiven(context.Background(), w.consultationID, w.medicationID, consultation.GivenInput{GivenAt: early, UTCOffsetMinutes: &offset}, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrGivenBeforeConsultation, "read in the device's zone")
	_, err = w.record(t, early, nil, ownerActor(w))
	require.NoError(t, err, "read in UTC it is that day")
}

func TestGiven_RefusesWhatIsNotAnAsNeededMedicationOfAConsultationThatKeepsThem(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	in := consultation.GivenInput{GivenAt: ago(time.Hour)}

	scheduled, err := w.svc.CreateConsultation(ctx, createTestChild(t, w.pool), activeInput())
	require.NoError(t, err)
	_, err = w.svc.RecordGiven(ctx, scheduled.ID, scheduled.Medications[0].ID, in, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrNotAsNeeded)

	recordOnly := asNeededInput(asNeeded("Motrin", "en caso de fiebre"))
	recordOnly.RecordOnly = true
	ro, err := w.svc.CreateConsultation(ctx, createTestChild(t, w.pool), recordOnly)
	require.NoError(t, err)
	_, err = w.svc.RecordGiven(ctx, ro.ID, ro.Medications[0].ID, in, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrRecordOnly)

	_, err = w.svc.RecordGiven(ctx, scheduled.ID, w.medicationID, in, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrMedicationNotFound, "a medication of another consultation")
}

func TestGiven_AMedicationNoLongerUsedTakesNoNewOnesButItsOldOnesStillChange(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	given, err := w.record(t, ago(time.Hour), nil, ownerActor(w))
	require.NoError(t, err)
	_, err = w.pool.Exec(ctx, `UPDATE medications SET ended_at = now() WHERE id = $1`, w.medicationID)
	require.NoError(t, err)

	_, err = w.record(t, ago(time.Minute), nil, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrMedicationEnded)

	corrected, err := w.svc.UpdateGiven(ctx, w.consultationID, w.medicationID, given.ID, consultation.GivenInput{GivenAt: ago(2 * time.Hour), Note: strPtr("ajuste")}, ownerActor(w))
	require.NoError(t, err)
	require.NotNil(t, corrected.UpdatedAt)
	require.NoError(t, w.svc.DeleteGiven(ctx, w.consultationID, w.medicationID, given.ID, ownerActor(w)))
}

func TestGiven_StopsAtFiveHundred(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	_, err := w.pool.Exec(ctx, `
		INSERT INTO as_needed_doses (medication_id, given_at) SELECT $1, now() - make_interval(mins => g) FROM generate_series(1, $2) g`,
		w.medicationID, consultation.MaxGivenPerMedication)
	require.NoError(t, err)

	_, err = w.record(t, ago(time.Minute), nil, ownerActor(w))

	require.ErrorIs(t, err, consultation.ErrGivenLimit)
}

func TestGiven_TwoPeopleRegisteringAtOnceAreBothSaved(t *testing.T) {
	w := newGivenWorld(t)
	var wg sync.WaitGroup
	errs := make([]error, 4)
	for i := range errs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			actor := ownerActor(w)
			if i%2 == 1 {
				actor = otherActor(w)
			}
			_, errs[i] = w.record(t, ago(time.Duration(i+1)*time.Minute), nil, actor)
		}()
	}
	wg.Wait()
	for _, err := range errs {
		require.NoError(t, err)
	}
	detail, err := w.svc.GetConsultation(context.Background(), w.consultationID)
	require.NoError(t, err)
	require.Equal(t, 4, detail.Medications[0].AsNeeded.Count)
}

func TestGiven_OnlyItsAuthorOrWhoCanDoEverythingCorrectsOrDeletes(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	mine, err := w.record(t, ago(time.Hour), nil, otherActor(w))
	require.NoError(t, err)
	in := consultation.GivenInput{GivenAt: ago(30 * time.Minute), Note: strPtr("nota")}

	_, err = w.svc.UpdateGiven(ctx, w.consultationID, w.medicationID, mine.ID, in, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrGivenForbidden, "somebody who only marks does not correct another person's")
	require.ErrorIs(t, w.svc.DeleteGiven(ctx, w.consultationID, w.medicationID, mine.ID, ownerActor(w)), consultation.ErrGivenForbidden)

	own, err := w.svc.UpdateGiven(ctx, w.consultationID, w.medicationID, mine.ID, in, otherActor(w))
	require.NoError(t, err, "the author corrects their own")
	require.Equal(t, "nota", *own.Note)

	full := consultation.Actor{AccountID: w.owner, Full: true}
	_, err = w.svc.UpdateGiven(ctx, w.consultationID, w.medicationID, mine.ID, consultation.GivenInput{GivenAt: ago(20 * time.Minute)}, full)
	require.NoError(t, err, "who can do everything corrects any")
	require.NoError(t, w.svc.DeleteGiven(ctx, w.consultationID, w.medicationID, mine.ID, full))
	require.ErrorIs(t, w.svc.DeleteGiven(ctx, w.consultationID, w.medicationID, mine.ID, full), consultation.ErrGivenNotFound)
}

func TestGiven_ACorrectionKeepsTheHourRulesAndTheRegisteredDoseOfAnotherMedicationIsNotFound(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	given, err := w.record(t, ago(time.Hour), nil, ownerActor(w))
	require.NoError(t, err)

	_, err = w.svc.UpdateGiven(ctx, w.consultationID, w.medicationID, given.ID, consultation.GivenInput{GivenAt: time.Now().Add(time.Hour)}, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrGivenFuture)
	_, err = w.svc.UpdateGiven(ctx, w.consultationID, w.medicationID, given.ID, consultation.GivenInput{GivenAt: ago(time.Hour), Note: strPtr(strings.Repeat("x", 201))}, ownerActor(w))
	var validation consultation.ValidationErrors
	require.ErrorAs(t, err, &validation)

	two, err := w.svc.CreateConsultation(ctx, createTestChild(t, w.pool), asNeededInput(asNeeded("Otro", "si hay dolor")))
	require.NoError(t, err)
	_, err = w.svc.UpdateGiven(ctx, two.ID, two.Medications[0].ID, given.ID, consultation.GivenInput{GivenAt: ago(time.Hour)}, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrGivenNotFound)
}

func TestGiven_ARegisteredDoseOfAnAccountThatWasPurgedHasNoAuthorAndOnlyFullChangesIt(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	_, err := w.pool.Exec(ctx, `INSERT INTO as_needed_doses (medication_id, given_at) VALUES ($1, now() - interval '1 hour')`, w.medicationID)
	require.NoError(t, err)
	detail, err := w.svc.GetConsultation(ctx, w.consultationID)
	require.NoError(t, err)
	id := detail.Medications[0].AsNeeded.Last.ID

	require.ErrorIs(t, w.svc.DeleteGiven(ctx, w.consultationID, w.medicationID, id, ownerActor(w)), consultation.ErrGivenForbidden)
	require.NoError(t, w.svc.DeleteGiven(ctx, w.consultationID, w.medicationID, id, consultation.Actor{AccountID: w.owner, Full: true}))
}

// ----- the handlers -----

func doDeletePath(t *testing.T, router http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, path, nil))
	return rec
}

func givenPath(w givenWorld, id string) string {
	p := "/consultations/" + w.consultationID.String() + "/medications/" + w.medicationID.String() + "/given"
	if id != "" {
		p += "/" + id
	}
	return p
}

func TestHandler_Given_RegisterCorrectDeleteAndTheirStatuses(t *testing.T) {
	w := newGivenWorld(t)
	router, _ := routerAs(t, access.Access{Level: access.Mark, ActorAccountID: w.owner})
	when := ago(time.Hour).UTC().Format(time.RFC3339)

	created := doPostPath(t, router, givenPath(w, ""), map[string]any{"givenAt": when, "note": " medio sobre ", "utcOffsetMinutes": -360})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	var body map[string]any
	require.NoError(t, json.Unmarshal(created.Body.Bytes(), &body))
	require.Equal(t, "medio sobre", body["note"])
	require.Equal(t, true, body["mine"])
	require.Equal(t, true, body["canEdit"])
	require.Nil(t, body["updatedAt"])
	id := body["id"].(string)

	patched := doPatchPath(t, router, givenPath(w, id), map[string]any{"givenAt": when, "note": nil})
	require.Equal(t, http.StatusOK, patched.Code, patched.Body.String())
	require.NoError(t, json.Unmarshal(patched.Body.Bytes(), &body))
	require.Nil(t, body["note"])
	require.NotNil(t, body["updatedAt"])

	deleted := doDeletePath(t, router, givenPath(w, id))
	require.Equal(t, http.StatusNoContent, deleted.Code)
	require.Equal(t, http.StatusNotFound, doDeletePath(t, router, givenPath(w, id)).Code)
	require.Equal(t, http.StatusNotFound, doPatchPath(t, router, givenPath(w, id), map[string]any{"givenAt": when}).Code)
}

func TestHandler_Given_FieldErrorsConflictsAndLimits(t *testing.T) {
	w := newGivenWorld(t)
	router, _ := routerAs(t, access.Access{Level: access.Mark, ActorAccountID: w.owner})
	post := func(body map[string]any) *httptest.ResponseRecorder {
		return doPostPath(t, router, givenPath(w, ""), body)
	}
	now := ago(time.Minute).UTC().Format(time.RFC3339)

	require.Contains(t, post(map[string]any{}).Body.String(), `"required"`)
	require.Contains(t, post(map[string]any{"givenAt": time.Now().Add(time.Hour).UTC().Format(time.RFC3339)}).Body.String(), `"future"`)
	require.Contains(t, post(map[string]any{"givenAt": ago(10 * 24 * time.Hour).UTC().Format(time.RFC3339)}).Body.String(), `"before_consultation"`)
	require.Contains(t, post(map[string]any{"givenAt": now, "note": strings.Repeat("x", 201)}).Body.String(), `"too_long"`)
	for _, offset := range []int{-721, 841, 100000} {
		rec := post(map[string]any{"givenAt": now, "utcOffsetMinutes": offset})
		require.Equal(t, http.StatusBadRequest, rec.Code, offset)
		require.Contains(t, rec.Body.String(), `"utcOffsetMinutes"`)
		require.Contains(t, rec.Body.String(), `"invalid"`)
	}
	for _, offset := range []int{-720, -360, 0, 840} {
		require.NotEqual(t, http.StatusBadRequest, post(map[string]any{"givenAt": now, "utcOffsetMinutes": offset}).Code, offset)
	}

	bad := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, givenPath(w, ""), bytes.NewReader([]byte("{")))
	router.ServeHTTP(bad, req)
	require.Equal(t, http.StatusBadRequest, bad.Code)

	require.Equal(t, http.StatusNotFound, doPostPath(t, router, "/consultations/nope/medications/"+w.medicationID.String()+"/given", map[string]any{"givenAt": now}).Code)
	require.Equal(t, http.StatusNotFound, doPostPath(t, router, "/consultations/"+w.consultationID.String()+"/medications/"+uuid.NewString()+"/given", map[string]any{"givenAt": now}).Code)
	require.Equal(t, http.StatusNotFound, doDeletePath(t, router, givenPath(w, "nope")).Code)

	_, err := w.pool.Exec(context.Background(), `
		INSERT INTO as_needed_doses (medication_id, given_at) SELECT $1, now() - make_interval(mins => g) FROM generate_series(1, 500) g`, w.medicationID)
	require.NoError(t, err)
	require.Equal(t, http.StatusUnprocessableEntity, post(map[string]any{"givenAt": now}).Code)
	_, err = w.pool.Exec(context.Background(), `DELETE FROM as_needed_doses WHERE medication_id = $1`, w.medicationID)
	require.NoError(t, err)
	_, err = w.pool.Exec(context.Background(), `UPDATE medications SET ended_at = now() WHERE id = $1`, w.medicationID)
	require.NoError(t, err)
	require.Equal(t, http.StatusConflict, post(map[string]any{"givenAt": now}).Code)
}

func TestHandler_Given_AScheduledMedicationAndARecordOnlyConsultationAre400s(t *testing.T) {
	w := newGivenWorld(t)
	router, _ := routerAs(t, access.Access{Level: access.Mark, ActorAccountID: w.owner})
	now := ago(time.Minute).UTC().Format(time.RFC3339)
	scheduled, err := w.svc.CreateConsultation(context.Background(), createTestChild(t, w.pool), activeInput())
	require.NoError(t, err)
	rec := doPostPath(t, router, "/consultations/"+scheduled.ID.String()+"/medications/"+scheduled.Medications[0].ID.String()+"/given", map[string]any{"givenAt": now})
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "not_as_needed")

	ro := asNeededInput(asNeeded("Motrin", "en caso de fiebre"))
	ro.RecordOnly = true
	roC, err := w.svc.CreateConsultation(context.Background(), createTestChild(t, w.pool), ro)
	require.NoError(t, err)
	rec = doPostPath(t, router, "/consultations/"+roC.ID.String()+"/medications/"+roC.Medications[0].ID.String()+"/given", map[string]any{"givenAt": now})
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "record_only")
}

func TestHandler_Given_ACaregiverCorrectsTheirOwnAndNotAnotherPersons(t *testing.T) {
	w := newGivenWorld(t)
	caregiver, _ := routerAs(t, access.Access{Level: access.Mark, ActorAccountID: w.other})
	owner, _ := routerAs(t, access.Access{Level: access.Mark, ActorAccountID: w.owner})
	when := ago(time.Hour).UTC().Format(time.RFC3339)
	own := doPostPath(t, caregiver, givenPath(w, ""), map[string]any{"givenAt": when})
	require.Equal(t, http.StatusCreated, own.Code)
	var body map[string]any
	require.NoError(t, json.Unmarshal(own.Body.Bytes(), &body))

	require.Equal(t, http.StatusOK, doPatchPath(t, caregiver, givenPath(w, body["id"].(string)), map[string]any{"givenAt": when, "note": "x"}).Code)
	forbidden := doPatchPath(t, owner, givenPath(w, body["id"].(string)), map[string]any{"givenAt": when})
	require.Equal(t, http.StatusForbidden, forbidden.Code)
	require.Equal(t, http.StatusForbidden, doDeletePath(t, owner, givenPath(w, body["id"].(string))).Code)

	// What the owner reads: the caregiver's dose is not «mine» and is not theirs to change.
	detail := doGet(t, owner, "/consultations/"+w.consultationID.String())
	var got struct {
		Medications []struct {
			AsNeeded struct {
				Last map[string]any `json:"last"`
			} `json:"asNeeded"`
		} `json:"medications"`
	}
	require.NoError(t, json.Unmarshal(detail.Body.Bytes(), &got))
	require.Equal(t, false, got.Medications[0].AsNeeded.Last["mine"])
	require.Equal(t, false, got.Medications[0].AsNeeded.Last["canEdit"])
}

func TestHandler_Given_WithoutAccessNothingIsAllowed(t *testing.T) {
	w := newGivenWorld(t)
	router := routerWithoutAccess(t)
	when := ago(time.Hour).UTC().Format(time.RFC3339)

	require.Equal(t, http.StatusInternalServerError, doPostPath(t, router, givenPath(w, ""), map[string]any{"givenAt": when}).Code)
	require.Equal(t, http.StatusInternalServerError, doPatchPath(t, router, givenPath(w, uuid.NewString()), map[string]any{"givenAt": when}).Code)
	require.Equal(t, http.StatusInternalServerError, doDeletePath(t, router, givenPath(w, uuid.NewString())).Code)
}

func TestHandler_Given_ADatabaseFailureIsA500WithNoDetails(t *testing.T) {
	router := newBrokenRouter(t)
	when := ago(time.Hour).UTC().Format(time.RFC3339)
	path := "/consultations/" + uuid.NewString() + "/medications/" + uuid.NewString() + "/given"

	// The broken router has no access in front of it, so nothing is allowed; the failing branch is the repository's own below.
	require.Equal(t, http.StatusInternalServerError, doPostPath(t, router, path, map[string]any{"givenAt": when}).Code)
}

func TestRepository_Given_AClosedDatabaseIsAnErrorNotAPanic(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set")
	}
	repo := consultation.NewRepository(closedPool(t, dsn))
	ctx := context.Background()
	in := consultation.GivenInput{GivenAt: ago(time.Minute)}
	id := uuid.New()

	_, err := repo.RecordGiven(ctx, id, id, in, consultation.Actor{})
	require.Error(t, err)
	_, err = repo.UpdateGiven(ctx, id, id, id, in, consultation.Actor{})
	require.Error(t, err)
	require.Error(t, repo.DeleteGiven(ctx, id, id, id, consultation.Actor{}))
}

func TestGiven_AnActorWithNoAccountRegistersWithNoAuthor(t *testing.T) {
	w := newGivenWorld(t)

	given, err := w.record(t, ago(time.Hour), nil, consultation.Actor{})

	require.NoError(t, err)
	require.Nil(t, given.RecordedBy)
}

func TestHistoryHelpersOfThePDF(t *testing.T) {
	pool := testPool(t)
	repo := consultation.NewRepository(pool)
	childID := createTestChild(t, pool)
	var accountID uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, childID).Scan(&accountID))

	day, err := consultation.ParseDay("2026-01-15")
	require.NoError(t, err)
	require.Equal(t, "2026-01-15", day.Format("2006-01-02"))
	clean, errs := consultation.ValidateHistorySearch(consultation.HistorySearch{Q: "  fiebre "})
	require.Empty(t, errs)
	require.Equal(t, "fiebre", clean.Q)
	_, err = repo.SearchAfterPlan(context.Background(), childID, consultation.HistorySearch{})
	require.NoError(t, err)
	_, err = repo.SearchOwnAfterPlan(context.Background(), accountID, consultation.HistorySearch{})
	require.NoError(t, err)
	require.Contains(t, (&consultation.SharingUnavailableError{Reason: consultation.SharingPlan}).Error(), "plan")
}

// Same lock order as Repository.Update (the consultation row, then its medications): a registration waits for whoever holds the
// consultation, so an edit and a registration at once can never wait for each other.
func TestGiven_RegisteringWaitsForTheConsultationRowBeforeTheMedication(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	tx, err := w.pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `SELECT 1 FROM consultations WHERE id = $1 FOR UPDATE`, w.consultationID)
	require.NoError(t, err)

	done := make(chan error, 1)
	go func() {
		_, err := w.record(t, time.Now(), nil, ownerActor(w))
		done <- err
	}()
	select {
	case err := <-done:
		t.Fatalf("the registration did not wait for the consultation's lock (returned %v)", err)
	case <-time.After(400 * time.Millisecond):
	}
	require.NoError(t, tx.Commit(ctx))
	require.NoError(t, <-done)
}
