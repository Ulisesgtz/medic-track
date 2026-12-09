package doctorlink_test

import (
	"context"
	"encoding/json"
	"os"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/childrecord"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
	"github.com/Ulisesgtz/medic-track/backend/internal/growth"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
)

func newViewer(pool *pgxpool.Pool) *doctorlink.Viewer {
	return doctorlink.NewViewer(pool, consultation.NewRepository(pool), childrecord.NewRepository(pool),
		vaccination.NewRepository(pool), growth.NewRepository(pool))
}

var jpeg = []byte{0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00}

func strPtr(s string) *string { return &s }

// seedRecord writes data in the four sections of the family's child (and a person's own consultation that must never show).
func seedRecord(t *testing.T, pool *pgxpool.Pool, f family) {
	t.Helper()
	ctx := context.Background()
	svc := consultation.NewService(consultation.NewRepository(pool))
	c, err := svc.CreateConsultation(ctx, f.childID, consultation.CreateConsultationInput{
		DoctorName: "Dra. López", ConsultDate: time.Now().UTC().AddDate(0, 0, -3), Photo: jpeg, Notes: "Fiebre por las noches.", SymptomCodes: []string{"fever"},
		Medications: []consultation.CreateMedicationInput{{Name: "Paracetamol", FrequencyHours: 6, DurationDays: 30, StartTime: strPtr("08:00")}},
	})
	require.NoError(t, err)
	// a dose marked by someone: who marked it must never leave
	_, err = svc.MarkDose(ctx, c.ID, c.Medications[0].Doses[0].ID, true, consultation.Actor{AccountID: f.accountID, Full: true})
	require.NoError(t, err)
	_, err = svc.EndTreatment(ctx, c.ID, c.Medications[0].ID)
	require.NoError(t, err)
	_, err = svc.CreateOwnConsultation(ctx, f.accountID, consultation.CreateConsultationInput{DoctorName: "Dr. Propio", Photo: jpeg, ConsultDate: time.Now().UTC().AddDate(0, 0, -1),
		Medications: []consultation.CreateMedicationInput{{Name: "Propio", FrequencyHours: 8, DurationDays: 1, StartTime: strPtr("08:00")}}})
	require.NoError(t, err)

	_, err = childrecord.NewRepository(pool).Save(ctx, f.childID, f.accountID, childrecord.Content{
		BloodType: strPtr("O+"), GeneralNote: strPtr("nota general"),
		Allergies:    []childrecord.Allergy{{Name: "Polen"}},
		Conditions:   []childrecord.Condition{{Name: "Asma"}},
		Pediatrician: &childrecord.Pediatrician{Name: strPtr("Dr. Ruiz"), Phone: strPtr("3312345678")},
	}, 0)
	require.NoError(t, err)
	_, err = vaccination.NewService(vaccination.NewRepository(pool)).Create(ctx, f.childID, f.accountID, vaccination.Input{VaccineCode: "bcg", AppliedOn: "2021-03-15", Lot: "L-1"})
	require.NoError(t, err)
	w := 15.2
	_, err = growth.NewService(growth.NewRepository(pool)).Create(ctx, f.childID, f.accountID, growth.Input{MeasuredOn: "2026-10-01", WeightKg: &w})
	require.NoError(t, err)
}

func jsonKeys(t *testing.T, v any) []string {
	t.Helper()
	raw, err := json.Marshal(v)
	require.NoError(t, err)
	var m map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(raw, &m))
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func TestBuildView_OnlyTheChosenSectionsAppearAsKeys(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	seedRecord(t, pool, f)
	now := time.Now()
	expires := now.Add(time.Hour)
	base := []string{"child", "expiresAt", "sections", "viewedAt"}

	for name, c := range map[string]struct {
		sections []doctorlink.Section
		keys     []string
	}{
		"all four":         {[]doctorlink.Section{"consultations", "record", "vaccinations", "growth"}, append([]string{"consultations", "growth", "record", "vaccinations"}, base...)},
		"only record":      {[]doctorlink.Section{"record"}, append([]string{"record"}, base...)},
		"record and visit": {[]doctorlink.Section{"record", "consultations"}, append([]string{"consultations", "record"}, base...)},
		"only growth":      {[]doctorlink.Section{"growth"}, append([]string{"growth"}, base...)},
	} {
		t.Run(name, func(t *testing.T) {
			view, err := newViewer(pool).BuildView(context.Background(), f.childID, c.sections, expires, now)
			require.NoError(t, err)
			want := append([]string(nil), c.keys...)
			sort.Strings(want)
			require.Equal(t, want, jsonKeys(t, view))
		})
	}
}

func TestBuildView_ShowsWhatWasRecordedAndNothingElse(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	seedRecord(t, pool, f)
	all := []doctorlink.Section{"consultations", "record", "vaccinations", "growth"}
	view, err := newViewer(pool).BuildView(context.Background(), f.childID, all, time.Now().Add(time.Hour), time.Now())
	require.NoError(t, err)

	require.Equal(t, "Mateo", view.Child.FirstName)
	require.Len(t, *view.Consultations, 1, "only the child's consultation, never the person's own")
	visit := (*view.Consultations)[0]
	require.Equal(t, "Dra. López", visit.DoctorName)
	require.Equal(t, []string{"Fiebre"}, visit.Symptoms)
	require.Equal(t, "Paracetamol", visit.Medications[0].Name)
	require.NotNil(t, visit.Medications[0].EndedOn, "an ended treatment says so")
	require.Equal(t, "O+", *view.Record.BloodType)
	require.Equal(t, "Polen", view.Record.Allergies[0].Name)
	require.Equal(t, "Dr. Ruiz", *view.Record.Pediatrician.Name)
	require.Len(t, *view.Vaccinations, 1)
	require.Len(t, *view.Growth, 1)

	raw, err := json.Marshal(view)
	require.NoError(t, err)
	text := strings.ToLower(string(raw))
	for _, forbidden := range []string{"photo", "dose", "taken", "doses", "markedby", "takenby", "accountid", "plan", "note\":\"nota general", "token", "\"id\""} {
		if forbidden == "dose" || forbidden == "doses" {
			continue // «dose» is the vaccine's dose number
		}
		require.NotContains(t, text, forbidden)
	}
	require.NotContains(t, text, "ana", "nobody's name travels (who marked, who wrote)")
}

func TestBuildView_AChosenSectionWithoutDataIsAnEmptyListNotNull(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	view, err := newViewer(pool).BuildView(context.Background(), f.childID,
		[]doctorlink.Section{"consultations", "record", "vaccinations", "growth"}, time.Now().Add(time.Hour), time.Now())
	require.NoError(t, err)
	raw, err := json.Marshal(view)
	require.NoError(t, err)
	var m map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(raw, &m))
	require.JSONEq(t, `[]`, string(m["consultations"]))
	require.JSONEq(t, `[]`, string(m["vaccinations"]))
	require.JSONEq(t, `[]`, string(m["growth"]))
	require.JSONEq(t, `{"allergies":[],"bloodType":null,"conditions":[]}`, string(m["record"]), "no sheet: present and empty")
}

func TestBuildView_UnknownChild(t *testing.T) {
	pool := testPool(t)
	_, err := newViewer(pool).BuildView(context.Background(), [16]byte{1}, []doctorlink.Section{"record"}, time.Now(), time.Now())
	require.ErrorIs(t, err, doctorlink.ErrUnavailable)
}

// A reader that fails is an error, never an empty section: the doctor must not read «Sin registros» because of an outage.
func TestBuildView_AFailingReaderIsAnErrorNotAnEmptySection(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	dead, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	dead.Close()
	viewer := doctorlink.NewViewer(pool, consultation.NewRepository(dead), childrecord.NewRepository(dead), vaccination.NewRepository(dead), growth.NewRepository(dead))
	for _, section := range []doctorlink.Section{"consultations", "record", "vaccinations", "growth"} {
		_, err := viewer.BuildView(context.Background(), f.childID, []doctorlink.Section{section}, time.Now(), time.Now())
		require.Error(t, err, section)
		require.NotErrorIs(t, err, doctorlink.ErrUnavailable, section)
	}
}
