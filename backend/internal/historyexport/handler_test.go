package historyexport_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/childrecord"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/historyexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
)

func post(t *testing.T, h *historyexport.Handler, childID, body string) *httptest.ResponseRecorder {
	t.Helper()
	r := chi.NewRouter()
	r.Post("/children/{childId}/export", h.Export)
	req := httptest.NewRequest(http.MethodPost, "/children/"+childID+"/export", strings.NewReader(body))
	// As behind the route's access check: a session with an account.
	req = req.WithContext(access.WithAccess(req.Context(), access.Access{Level: access.Mark, ActorAccountID: uuid.New()}))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	return rec
}

func handler(t *testing.T, recorder *capture) *historyexport.Handler {
	t.Helper()
	return historyexport.NewHandler(newService(testPool(t)), httpx.NewResponder(recorder))
}

// waitLogs gives the Responder's background writes a moment.
func waitLogs(c *capture, n int) {
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && len(c.all()) < n {
		time.Sleep(10 * time.Millisecond)
	}
}

func TestExport_AnswersTheDocument(t *testing.T) {
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanPaid)
	consult(t, pool, f, today(), "Dra. Laura Cázares", consultation.CreateMedicationInput{Name: "Amoxicilina", FrequencyHours: 8, DurationDays: 1, StartTime: strPtr("00:00")})

	rec := post(t, handler(t, &capture{}), f.childID.String(), `{"period":{"kind":"all"},"sections":{"consultations":true,"vaccinations":true,"photos":true}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Mateo", body["child"].(map[string]any)["firstName"])
	consultations := body["consultations"].([]any)
	require.Len(t, consultations, 1)
	c := consultations[0].(map[string]any)
	require.Equal(t, today().Format("2006-01-02"), c["consultDate"])
	med := c["medications"].([]any)[0].(map[string]any)
	require.Equal(t, float64(3), med["doses"].(map[string]any)["total"])
	require.NotNil(t, body["photos"])
	require.Equal(t, []any{}, body["vaccinations"])
}

// Every part of the answer: the running treatment, the next appointment, an ended medication with its last mark, a corrected
// vaccine of the family's own, and the photos.
func TestExport_AnswersEveryPart(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanPaid)
	c := consult(t, pool, f, today(), "Dra. Laura Cázares",
		consultation.CreateMedicationInput{Name: "Amoxicilina", FrequencyHours: 8, DurationDays: 30, StartTime: strPtr("00:00")},
		consultation.CreateMedicationInput{Name: "Ibuprofeno", FrequencyHours: 8, DurationDays: 30, StartTime: strPtr("00:00")})
	svc := consultation.NewService(consultation.NewRepository(pool))
	_, err := svc.MarkDose(ctx, c.ID, c.Medications[1].Doses[0].ID, true, consultation.Actor{AccountID: f.accountID, Full: true})
	require.NoError(t, err)
	_, err = svc.EndTreatment(ctx, c.ID, c.Medications[1].ID)
	require.NoError(t, err)
	vacc := vaccination.NewService(vaccination.NewRepository(pool))
	v, err := vacc.Create(ctx, f.childID, f.accountID, vaccination.Input{CustomName: "Vacuna del viaje", AppliedOn: "2024-05-02"})
	require.NoError(t, err)
	_, err = vacc.Update(ctx, f.childID, v.ID, f.accountID, vaccination.Input{CustomName: "Vacuna del viaje", AppliedOn: "2024-05-03", Lot: "L-1"})
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO consultation_appointments (consultation_id, child_id, account_id, starts_at, utc_offset_minutes, created_by_account_id, location)
		VALUES ($1, $2, $3, now() + interval '2 days', -360, $3, 'Consultorio 204')`, c.ID, f.childID, f.accountID)
	require.NoError(t, err)

	rec := post(t, handler(t, &capture{}), f.childID.String(), `{"period":{"kind":"all"},"sections":{"consultations":true,"vaccinations":true,"photos":true}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ActiveTreatment *struct{ MedicationName, DoctorName string } `json:"activeTreatment"`
		NextAppointment *struct{ Location string }                   `json:"nextAppointment"`
		Consultations   []struct {
			Appointment *struct{ Location string } `json:"appointment"`
			Medications []struct {
				EndedAt  *string              `json:"endedAt"`
				LastMark *struct{ By string } `json:"lastMark"`
				Doses    struct{ Total int }  `json:"doses"`
			} `json:"medications"`
		} `json:"consultations"`
		Vaccinations []struct {
			Custom    bool                  `json:"custom"`
			Corrected *struct{ By *string } `json:"corrected"`
		} `json:"vaccinations"`
		Photos struct {
			Consultations []struct{ ConsultationID string } `json:"consultations"`
		} `json:"photos"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Amoxicilina", body.ActiveTreatment.MedicationName)
	require.Equal(t, "Consultorio 204", body.NextAppointment.Location)
	require.Equal(t, "Consultorio 204", body.Consultations[0].Appointment.Location)
	ibu := body.Consultations[0].Medications[1]
	require.NotNil(t, ibu.EndedAt)
	require.Equal(t, "Ana", ibu.LastMark.By)
	require.True(t, body.Vaccinations[0].Custom)
	require.Equal(t, "Ana", *body.Vaccinations[0].Corrected.By)
	require.Equal(t, c.ID.String(), body.Photos.Consultations[0].ConsultationID)
}

func TestExport_AFreeFamilyGets422AndNoData(t *testing.T) {
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanFree)
	rec := post(t, handler(t, &capture{}), f.childID.String(), `{"period":{"kind":"all"},"sections":{"vaccinations":true}}`)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "freemium_consultation_limit_exceeded", body["error"])
	require.Equal(t, "pdf_export", body["reason"])
	require.NotContains(t, body, "child")
}

func TestExport_RefusesABadRequest(t *testing.T) {
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanPaid)
	h := handler(t, &capture{})
	cases := map[string]string{
		`not json`: "",
		`{"period":{"kind":"week"},"sections":{"consultations":true}}`:                                        "period.kind",
		`{"period":{"kind":"all"},"sections":{}}`:                                                             "sections",
		`{"period":{"kind":"range","from":"2026-10-24","to":"2026-01-01"},"sections":{"consultations":true}}`: "period.to",
		`{"period":{"kind":"range"},"sections":{"consultations":true}}`:                                       "period.from",
		`{"period":{"kind":"range","from":"ayer","to":"2026-01-01"},"sections":{"consultations":true}}`:       "period.from",
		`{"period":{"kind":"filters","filters":{"kind":"otra"}},"sections":{"consultations":true}}`:           "period.filters.kind",
		`{"period":{"kind":"filters","filters":{"from":"x"}},"sections":{"consultations":true}}`:              "period.filters.from",
	}
	for body, field := range cases {
		rec := post(t, h, f.childID.String(), body)
		require.Equal(t, http.StatusBadRequest, rec.Code, body)
		require.Contains(t, rec.Body.String(), field, body)
	}
}

func TestExport_AnUnknownSymptomInTheFilters(t *testing.T) {
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanPaid)
	rec := post(t, handler(t, &capture{}), f.childID.String(), `{"period":{"kind":"filters","filters":{"symptomCodes":["no_existe"]}},"sections":{"consultations":true}}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "symptom_not_available")
}

func TestExport_AChildThatDoesNotExistOrAMalformedID(t *testing.T) {
	h := handler(t, &capture{})
	ok := `{"period":{"kind":"all"},"sections":{"consultations":true}}`
	require.Equal(t, http.StatusNotFound, post(t, h, "no-es-un-id", ok).Code)
	require.Equal(t, http.StatusNotFound, post(t, h, uuid.NewString(), ok).Code)
}

// What the parent chose (a doctor, a text) is never written to error_logs.
func TestExport_ErrorLogsNeverCarryTheChoice(t *testing.T) {
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanFree)
	logs := &capture{}
	h := handler(t, logs)
	post(t, h, f.childID.String(), `{"period":{"kind":"filters","filters":{"doctor":"Dra. Secreta","q":"varicela"}},"sections":{"consultations":true}}`)
	post(t, h, f.childID.String(), `{"period":{"kind":"filters","filters":{"doctor":"Dra. Secreta","kind":"mala"}},"sections":{"consultations":true}}`)
	waitLogs(logs, 2)
	entries := logs.all()
	require.NotEmpty(t, entries)
	for _, e := range entries {
		require.NotContains(t, e.Message, "Secreta")
		require.NotContains(t, e.Message, "varicela")
		require.NotContains(t, e.Endpoint, "Secreta")
	}
}

func TestGetPhoto_TheConsultationPhotoAlone(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanPaid)
	c := consult(t, pool, f, today(), "Dra. Laura Cázares")
	repo := consultation.NewRepository(pool)
	got, err := repo.Photo(ctx, c.ID)
	require.NoError(t, err)
	require.Equal(t, jpeg, got)
	_, err = repo.Photo(ctx, uuid.New())
	require.ErrorIs(t, err, consultation.ErrConsultationNotFound)

	h := consultation.NewHandler(consultation.NewService(repo), httpx.NewResponder(&capture{}))
	r := chi.NewRouter()
	r.Get("/consultations/{consultationId}/photo", h.GetPhoto)
	for id, want := range map[string]int{c.ID.String(): http.StatusOK, uuid.NewString(): http.StatusNotFound, "x": http.StatusNotFound} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/consultations/"+id+"/photo", nil))
		require.Equal(t, want, rec.Code, id)
	}
}

// sections.record is on by default; false leaves it out; the answer has no version or canEdit worth acting on.
func TestExport_TheRecordSheetOnTheCover(t *testing.T) {
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanPaid)
	h := handler(t, &capture{})
	period := `"period":{"kind":"all"}`

	var body map[string]any
	rec := post(t, h, f.childID.String(), `{`+period+`,"sections":{"consultations":true}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Contains(t, body, "record")
	require.Nil(t, body["record"], "no sheet yet")

	content, errs := childrecord.Validate(childrecord.Content{
		GeneralNote: strPtr("Usa lentes"), Pediatrician: &childrecord.Pediatrician{Name: strPtr("Dra. Ruiz"), Phone: strPtr("33 1234 5678")},
		Allergies: []childrecord.Allergy{{Name: "Penicilina", Kind: strPtr("medication")}}, Conditions: []childrecord.Condition{{Name: "Asma"}},
	})
	require.Empty(t, errs)
	_, err := childrecord.NewRepository(pool).Save(context.Background(), f.childID, f.accountID, content, 0)
	require.NoError(t, err)

	rec = post(t, h, f.childID.String(), `{`+period+`,"sections":{"consultations":true}}`)
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	record := body["record"].(map[string]any)
	require.Equal(t, "Usa lentes", record["generalNote"])
	require.Equal(t, "Dra. Ruiz", record["pediatrician"].(map[string]any)["name"])
	require.Equal(t, "Penicilina", record["allergies"].([]any)[0].(map[string]any)["name"])
	require.Equal(t, "Ana", record["updated"].(map[string]any)["by"])

	rec = post(t, h, f.childID.String(), `{`+period+`,"sections":{"consultations":true,"record":false}}`)
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Nil(t, body["record"])
}

// Specs/095: the JSON of an «en caso de» medication: kind, indication and the given doses (at, note, first name of the author).
func TestExport_AnswersAnAsNeededMedication(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanPaid)
	c := consult(t, pool, f, today(), "Dra. Laura Cázares",
		consultation.CreateMedicationInput{Name: "Amoxicilina", FrequencyHours: 8, DurationDays: 1, StartTime: strPtr("00:00")},
		consultation.CreateMedicationInput{Name: "Motrin", Kind: consultation.KindAsNeeded, Indication: "En caso de fiebre"})
	_, err := consultation.NewService(consultation.NewRepository(pool)).RecordGiven(ctx, c.ID, c.Medications[1].ID,
		consultation.GivenInput{GivenAt: time.Now().Add(-time.Hour)}, consultation.Actor{AccountID: f.accountID, Full: true})
	require.NoError(t, err)

	rec := post(t, handler(t, &capture{}), f.childID.String(), `{"period":{"kind":"all"},"sections":{"consultations":true}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	type given struct {
		At   string  `json:"at"`
		Note *string `json:"note"`
		By   *string `json:"by"`
	}
	var body struct {
		Consultations []struct {
			Medications []struct {
				Kind       string  `json:"kind"`
				Indication *string `json:"indication"`
				Given      []given `json:"given"`
			} `json:"medications"`
		} `json:"consultations"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	scheduled, asNeeded := body.Consultations[0].Medications[0], body.Consultations[0].Medications[1]
	require.Equal(t, "scheduled", scheduled.Kind)
	require.Nil(t, scheduled.Indication)
	require.Equal(t, []given{}, scheduled.Given, "always a list")
	require.Equal(t, "as_needed", asNeeded.Kind)
	require.Equal(t, "En caso de fiebre", *asNeeded.Indication)
	require.Len(t, asNeeded.Given, 1)
	require.NotEmpty(t, asNeeded.Given[0].At)
	require.Nil(t, asNeeded.Given[0].Note)
	require.Equal(t, "Ana", *asNeeded.Given[0].By)
}
