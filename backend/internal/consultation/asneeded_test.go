package consultation_test

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// specs/095: a medication «en caso de» (as needed) has an indication and no schedule: no frequency, no duration, no start
// time, no doses. Everything derived from the doses (active treatment, today's doses, reminders, the free plan's rule) stays
// as it was, exactly like a consultation saved only as a record.

func asNeeded(name, indication string) consultation.CreateMedicationInput {
	return consultation.CreateMedicationInput{Name: name, Kind: consultation.KindAsNeeded, Indication: indication}
}

func asNeededInput(meds ...consultation.CreateMedicationInput) consultation.CreateConsultationInput {
	return consultation.CreateConsultationInput{DoctorName: "Dra. López", ConsultDate: time.Now().AddDate(0, 0, -1), Photo: samplePhoto(), Medications: meds}
}

func fieldsOf(t *testing.T, err error) map[string]string {
	t.Helper()
	var verrs consultation.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	out := map[string]string{}
	for _, e := range verrs {
		out[e.Field] = e.Message
	}
	return out
}

func TestRepository_ReadsAnAsNeededMedicationInsertedWithSQL(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	childID := createTestChild(t, pool)
	c, err := svc.CreateConsultation(context.Background(), childID, asNeededInput(asNeeded("Motrin 5 ml", "en caso de fiebre")))
	require.NoError(t, err)
	var accountID uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, childID).Scan(&accountID))
	medID := c.Medications[0].ID
	older, newer := time.Now().Add(-5*time.Hour).UTC().Truncate(time.Second), time.Now().Add(-1*time.Hour).UTC().Truncate(time.Second)
	for _, g := range []struct {
		at   time.Time
		note any
	}{{older, nil}, {newer, "medio sobre"}} {
		_, err := pool.Exec(context.Background(),
			`INSERT INTO as_needed_doses (medication_id, given_at, note, recorded_by_account_id) VALUES ($1, $2, $3, $4)`, medID, g.at, g.note, accountID)
		require.NoError(t, err)
	}

	got, err := svc.GetConsultation(context.Background(), c.ID)

	require.NoError(t, err)
	m := got.Medications[0]
	require.Equal(t, consultation.KindAsNeeded, m.Kind)
	require.Equal(t, "en caso de fiebre", *m.Indication)
	require.Zero(t, m.FrequencyHours)
	require.Zero(t, m.DurationDays)
	require.Nil(t, m.StartTime)
	require.Empty(t, m.Doses)
	require.NotNil(t, m.AsNeeded)
	require.Equal(t, 2, m.AsNeeded.Count)
	require.True(t, m.AsNeeded.Last.GivenAt.Equal(newer), "the most recent first")
	require.Equal(t, "medio sobre", *m.AsNeeded.Last.Note)
	require.Equal(t, "Ana", *m.AsNeeded.Last.RecordedByName)
	require.True(t, m.AsNeeded.Doses[1].GivenAt.Equal(older))
}

func TestRepository_AScheduledMedicationHasNoAsNeededInfo(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	c, err := svc.CreateConsultation(context.Background(), createTestChild(t, pool), activeInput())
	require.NoError(t, err)

	got, err := svc.GetConsultation(context.Background(), c.ID)

	require.NoError(t, err)
	require.Equal(t, consultation.KindScheduled, got.Medications[0].Kind)
	require.Nil(t, got.Medications[0].Indication)
	require.Nil(t, got.Medications[0].AsNeeded)
	require.NotEmpty(t, got.Medications[0].Doses)
}

func TestService_CreateConsultation_AsNeededValidation(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	childID := createTestChild(t, pool)
	create := func(m consultation.CreateMedicationInput) error {
		_, err := svc.CreateConsultation(context.Background(), childID, asNeededInput(m))
		return err
	}

	require.Equal(t, "required", fieldsOf(t, create(asNeeded("Motrin", "   ")))["medications[0].indication"])
	require.Equal(t, "too_long", fieldsOf(t, create(asNeeded("Motrin", strings.Repeat("á", 201))))["medications[0].indication"])
	require.Equal(t, "invalid", fieldsOf(t, create(consultation.CreateMedicationInput{Name: "Motrin", Kind: "weekly"}))["medications[0].kind"])
	require.Equal(t, "medication name is required", fieldsOf(t, create(asNeeded("", "en caso de fiebre")))["medications[0].name"])
	require.NoError(t, create(asNeeded("Motrin", strings.Repeat("á", 200))))
}

func TestService_CreateConsultation_AsNeededIgnoresAnyScheduleThatArrives(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	m := asNeeded("Motrin", "  en caso de fiebre  ")
	m.FrequencyHours, m.DurationDays, m.StartTime = 8, 5, strPtr("99:99")

	c, err := svc.CreateConsultation(context.Background(), createTestChild(t, pool), asNeededInput(m))

	require.NoError(t, err)
	got, err := svc.GetConsultation(context.Background(), c.ID)
	require.NoError(t, err)
	require.Equal(t, "en caso de fiebre", *got.Medications[0].Indication, "saved trimmed")
	require.Zero(t, got.Medications[0].FrequencyHours)
	require.Nil(t, got.Medications[0].StartTime)
	var doses int
	require.NoError(t, pool.QueryRow(context.Background(),
		`SELECT count(*) FROM doses d JOIN medications m ON m.id = d.medication_id WHERE m.consultation_id = $1`, c.ID).Scan(&doses))
	require.Zero(t, doses)
}

func TestService_CreateConsultation_AsNeededAlongsideAScheduledOneKeepsItsDoses(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	in := activeInput()
	in.Medications = append(in.Medications, asNeeded("Motrin", "en caso de fiebre"))

	c, err := svc.CreateConsultation(context.Background(), createTestChild(t, pool), in)

	require.NoError(t, err)
	require.Len(t, c.Medications[0].Doses, 9)
	require.Empty(t, c.Medications[1].Doses)
}

func TestPlan_Free_AnAsNeededMedicationNeverCountsAsAnActiveTreatment(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	childID := createFreeTestChild(t, pool)
	_, err := svc.CreateConsultation(context.Background(), childID, activeInput())
	require.NoError(t, err)

	// FR-025: with a treatment running, a consultation of only «en caso de» medications still saves…
	_, err = svc.CreateConsultation(context.Background(), childID, asNeededInput(asNeeded("Motrin", "en caso de fiebre")))
	require.NoError(t, err)
	// …and it is the scheduled one that the free plan refuses.
	_, err = svc.CreateConsultation(context.Background(), childID, activeInput())
	requirePlanLimit(t, err, consultation.PlanLimitActiveTreatment)
}

func TestRepository_GetOverview_AnAsNeededMedicationIsNeverActiveNorTodaysDose(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	childID := createTestChild(t, pool)
	_, err := svc.CreateConsultation(context.Background(), childID, asNeededInput(asNeeded("Motrin", "en caso de fiebre")))
	require.NoError(t, err)

	from := time.Now().Add(-24 * time.Hour)
	overview, err := svc.GetChildOverview(context.Background(), childID, from, from.Add(48*time.Hour))

	require.NoError(t, err)
	require.Nil(t, overview.ActiveTreatment)
	require.Empty(t, overview.Doses)
}

func TestService_CreateConsultation_RecordOnlyAdmitsAnAsNeededMedication(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	in := asNeededInput(asNeeded("Motrin", "en caso de fiebre"))
	in.RecordOnly = true

	c, err := svc.CreateConsultation(context.Background(), createTestChild(t, pool), in)

	require.NoError(t, err)
	require.Equal(t, consultation.KindAsNeeded, c.Medications[0].Kind)
}

func TestService_CreateOwnConsultation_AdmitsAnAsNeededMedication(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	childID := createTestChild(t, pool)
	var accountID uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, childID).Scan(&accountID))

	c, err := svc.CreateOwnConsultation(context.Background(), accountID, asNeededInput(asNeeded("Loratadina", "en caso de alergia")))

	require.NoError(t, err)
	require.Equal(t, "en caso de alergia", *c.Medications[0].Indication)
	require.True(t, c.IsOwn())
}

func TestService_ExtendTreatment_AnAsNeededMedicationHasNothingToExtend(t *testing.T) {
	pool := testPool(t)
	svc := consultation.NewService(consultation.NewRepository(pool))
	c, err := svc.CreateConsultation(context.Background(), createTestChild(t, pool), asNeededInput(asNeeded("Motrin", "en caso de fiebre")))
	require.NoError(t, err)

	_, err = svc.ExtendTreatment(context.Background(), c.ID, c.Medications[0].ID, 3)

	require.ErrorIs(t, err, consultation.ErrNotScheduled)
}

// ---- Editing (specs/051 with the kind)

func TestEdit_AsNeeded_TheIndicationIsCorrectedAndTheKindNeverChanges(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	c := w.consult(t, false,
		consultation.CreateMedicationInput{Name: "Amoxicilina", FrequencyHours: 6, DurationDays: 7, StartTime: strPtr("08:00")},
		asNeeded("Motrin", "en caso de fiebre"))
	doses := len(c.Medications[0].Doses)

	in := inputOf(c)
	in.Medications[1].Indication = "si hay dolor"
	got, err := w.edit(c, in)

	require.NoError(t, err)
	require.Equal(t, "si hay dolor", *got.Medications[1].Indication)
	require.Len(t, got.Medications[0].Doses, doses, "the scheduled one is untouched")
	require.Empty(t, got.Medications[1].Doses, "an as-needed one never goes through reschedule")

	// A saved medication cannot change its kind, in either direction.
	again := inputOf(got)
	again.Medications[1].Kind = consultation.KindScheduled
	again.Medications[1].FrequencyHours, again.Medications[1].DurationDays, again.Medications[1].StartTime = 8, 3, strPtr("08:00")
	_, err = w.edit(got, again)
	require.Equal(t, "kind_change", fieldsOf(t, err)["medications[1].kind"])
	toAsNeeded := inputOf(got)
	toAsNeeded.Medications[0].Kind, toAsNeeded.Medications[0].Indication = consultation.KindAsNeeded, "si hay dolor"
	_, err = w.edit(got, toAsNeeded)
	require.Equal(t, "kind_change", fieldsOf(t, err)["medications[0].kind"])
}

func TestEdit_AsNeeded_ANewOneIsInsertedWithoutDoses(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	c := w.consult(t, false)

	in := inputOf(c)
	in.Medications = append(in.Medications, consultation.UpdateMedicationInput{Name: "Motrin", Kind: consultation.KindAsNeeded, Indication: "en caso de fiebre"})
	got, err := w.edit(c, in)

	require.NoError(t, err)
	require.Len(t, got.Medications, 2)
	require.Equal(t, consultation.KindAsNeeded, got.Medications[1].Kind)
	require.Empty(t, got.Medications[1].Doses)

	empty := inputOf(got)
	empty.Medications[1].Indication = " "
	_, err = w.edit(got, empty)
	require.Equal(t, "required", fieldsOf(t, err)["medications[1].indication"])
}

func TestEdit_AsNeeded_RemovingOneWithRegisteredDosesIsRefusedAndWithoutThemItGoes(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	c := w.consult(t, false,
		consultation.CreateMedicationInput{Name: "Amoxicilina", FrequencyHours: 6, DurationDays: 7, StartTime: strPtr("08:00")},
		asNeeded("Motrin", "en caso de fiebre"))
	medID := c.Medications[1].ID
	_, err := w.pool.Exec(context.Background(), `INSERT INTO as_needed_doses (medication_id, given_at) VALUES ($1, $2)`, medID, w.now.Add(-time.Hour))
	require.NoError(t, err)

	without := inputOf(c)
	without.Medications = without.Medications[:1]
	_, err = w.edit(c, without)
	require.ErrorIs(t, err, consultation.ErrMedicationHasMarks)

	_, err = w.pool.Exec(context.Background(), `DELETE FROM as_needed_doses WHERE medication_id = $1`, medID)
	require.NoError(t, err)
	got, err := w.edit(c, without)
	require.NoError(t, err)
	require.Len(t, got.Medications, 1)
}

// ---- The JSON

func TestHandler_AsNeeded_CreateAndDetailJSON(t *testing.T) {
	pool := testPool(t)
	childID := createTestChild(t, pool)
	var accountID uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, childID).Scan(&accountID))
	router, _ := routerAs(t, access.Access{Level: access.Mark, ActorAccountID: accountID})

	created := doPostPath(t, router, "/children/"+childID.String()+"/consultations", map[string]any{
		"doctorName": "Dra. López", "consultDate": "2026-01-15", "photoBase64": base64.StdEncoding.EncodeToString(testJPEG),
		"medications": []map[string]any{
			validMedicationPayload(),
			{"name": "Motrin 5 ml", "kind": "as_needed", "indication": "en caso de fiebre", "frequencyHours": 8},
		},
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	var resp struct {
		ID          string           `json:"id"`
		Medications []map[string]any `json:"medications"`
	}
	require.NoError(t, json.Unmarshal(created.Body.Bytes(), &resp))
	scheduled, needed := resp.Medications[0], resp.Medications[1]
	require.Equal(t, "scheduled", scheduled["kind"])
	require.Nil(t, scheduled["indication"])
	require.Nil(t, scheduled["asNeeded"])
	require.NotNil(t, scheduled["frequencyHours"])
	require.Equal(t, "as_needed", needed["kind"])
	require.Equal(t, "en caso de fiebre", needed["indication"])
	require.Nil(t, needed["frequencyHours"])
	require.Nil(t, needed["durationDays"])
	require.Nil(t, needed["startTime"])
	require.Empty(t, needed["doses"])
	require.Equal(t, map[string]any{"count": float64(0), "last": nil, "doses": []any{}}, needed["asNeeded"])

	// Two registered doses: one by the viewer, one by somebody else.
	other := uuid.New()
	_, err := pool.Exec(context.Background(), `INSERT INTO accounts (id, first_name, last_name, email) VALUES ($1, 'Luis', 'Pérez', $2)`, other, uniqueEmail("luis"))
	require.NoError(t, err)
	medID := needed["id"].(string)
	_, err = pool.Exec(context.Background(), `
		INSERT INTO as_needed_doses (medication_id, given_at, note, recorded_by_account_id)
		VALUES ($1, now() - interval '3 hours', NULL, $2), ($1, now() - interval '1 hour', 'medio sobre', $3)`, medID, accountID, other)
	require.NoError(t, err)

	detail := doGet(t, router, "/consultations/"+resp.ID)
	require.Equal(t, http.StatusOK, detail.Code)
	var got struct {
		Medications []struct {
			AsNeeded struct {
				Count int              `json:"count"`
				Last  map[string]any   `json:"last"`
				Doses []map[string]any `json:"doses"`
			} `json:"asNeeded"`
		} `json:"medications"`
	}
	require.NoError(t, json.Unmarshal(detail.Body.Bytes(), &got))
	info := got.Medications[1].AsNeeded
	require.Equal(t, 2, info.Count)
	require.Equal(t, "Luis", info.Last["recordedByName"])
	require.Equal(t, "medio sobre", info.Last["note"])
	require.Equal(t, false, info.Last["canEdit"], "a Mark viewer does not correct somebody else's")
	require.Equal(t, true, info.Doses[1]["canEdit"], "…but corrects their own")
	require.Equal(t, false, info.Last["mine"])
	require.Equal(t, true, info.Doses[1]["mine"])
	require.Equal(t, info.Last["id"], info.Doses[0]["id"])

	full, _ := routerAs(t, access.Access{Level: access.Full})
	var fullGot struct {
		Medications []struct {
			AsNeeded struct {
				Doses []map[string]any `json:"doses"`
			} `json:"asNeeded"`
		} `json:"medications"`
	}
	require.NoError(t, json.Unmarshal(doGet(t, full, "/consultations/"+resp.ID).Body.Bytes(), &fullGot))
	for _, d := range fullGot.Medications[1].AsNeeded.Doses {
		require.Equal(t, true, d["canEdit"], "somebody who can do everything corrects any")
	}
}

func TestHandler_AsNeeded_ValidationAnd400s(t *testing.T) {
	pool := testPool(t)
	childID := createTestChild(t, pool)
	router, _ := routerWithPool(t)

	rec := doPostPath(t, router, "/children/"+childID.String()+"/consultations", map[string]any{
		"doctorName": "Dra. López", "consultDate": "2026-01-15", "photoBase64": base64.StdEncoding.EncodeToString(testJPEG),
		"medications": []map[string]any{{"name": "Motrin", "kind": "as_needed", "indication": ""}},
	})

	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), `"medications[0].indication"`)
	require.Contains(t, rec.Body.String(), `"required"`)
}

func TestHandler_AsNeeded_ExtendIsNotScheduled(t *testing.T) {
	pool := testPool(t)
	childID := createTestChild(t, pool)
	router, _ := routerWithPool(t)
	created := doPostPath(t, router, "/children/"+childID.String()+"/consultations", map[string]any{
		"doctorName": "Dra. López", "consultDate": "2026-01-15", "photoBase64": base64.StdEncoding.EncodeToString(testJPEG),
		"medications": []map[string]any{{"name": "Motrin", "kind": "as_needed", "indication": "en caso de fiebre"}},
	})
	var resp struct {
		ID          string `json:"id"`
		Medications []struct {
			ID string `json:"id"`
		} `json:"medications"`
	}
	require.NoError(t, json.Unmarshal(created.Body.Bytes(), &resp))

	rec := doPostPath(t, router, "/consultations/"+resp.ID+"/medications/"+resp.Medications[0].ID+"/extend", map[string]any{"doses": 2})

	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "not_scheduled")
}

// What the family wrote about an «en caso de» medication (its indication and the notes of each dose) never reaches error_logs,
// not even when the request is refused (specs/095, Principio II).
func TestErrorLogsNeverCarryTheIndication(t *testing.T) {
	w := newGivenWorld(t)
	logs := &logCapture{}
	h := consultation.NewHandler(w.svc, httpx.NewResponder(logs))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
			next.ServeHTTP(rw, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: access.Full, ActorAccountID: w.owner})))
		})
	})
	r.Post("/children/{childId}/consultations", h.CreateConsultation)
	r.Post("/consultations/{consultationId}/medications/{medicationId}/given", h.RecordGiven)
	r.Patch("/consultations/{consultationId}/medications/{medicationId}/given/{givenId}", h.UpdateGiven)

	secret := "secreto-" + strings.Repeat("x", 200)
	now := ago(time.Minute).UTC().Format(time.RFC3339)
	var childID uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT child_id FROM consultations WHERE id = $1`, w.consultationID).Scan(&childID))

	// 400: an indication that is too long, a note that is too long, a note on a dose in the future
	require.Equal(t, http.StatusBadRequest, doPostPath(t, r, "/children/"+childID.String()+"/consultations", map[string]any{
		"doctorName": "Dra. López", "consultDate": "2026-01-15", "photoBase64": base64.StdEncoding.EncodeToString(testJPEG),
		"medications": []map[string]any{{"name": "Motrin", "kind": "as_needed", "indication": secret}},
	}).Code)
	require.Equal(t, http.StatusBadRequest, doPostPath(t, r, givenPath(w, ""), map[string]any{"givenAt": now, "note": secret}).Code)
	require.Equal(t, http.StatusBadRequest, doPostPath(t, r, givenPath(w, ""),
		map[string]any{"givenAt": time.Now().Add(time.Hour).UTC().Format(time.RFC3339), "note": "secreto-nota"}).Code)
	// 404: a dose that does not exist, written with a secret note
	require.Equal(t, http.StatusNotFound, doPatchPath(t, r, givenPath(w, uuid.NewString()), map[string]any{"givenAt": now, "note": "secreto-nota"}).Code)
	// 409: the medication is no longer used
	_, err := w.pool.Exec(context.Background(), `UPDATE medications SET ended_at = now() WHERE id = $1`, w.medicationID)
	require.NoError(t, err)
	require.Equal(t, http.StatusConflict, doPostPath(t, r, givenPath(w, ""), map[string]any{"givenAt": now, "note": "secreto-nota"}).Code)

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && len(logs.all()) < 5 {
		time.Sleep(10 * time.Millisecond)
	}
	entries := logs.all()
	require.Len(t, entries, 5, "every refusal was logged, as always")
	for _, e := range entries {
		for _, text := range []string{e.Message, e.Endpoint, e.File} {
			require.NotContains(t, text, "secreto")
		}
	}
}
