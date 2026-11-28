package historyexport_test

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/historyexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
)

func temp(v float64) *float64 { return &v }

func writeDown(t *testing.T, svc *illnesslog.Service, s illnesslog.Subject, actor illnesslog.Actor, in illnesslog.Input) {
	t.Helper()
	_, err := svc.Create(context.Background(), s, actor, in)
	require.NoError(t, err)
}

// specs/082: the PDF carries the log of the period, the child's own and never somebody else's.
func TestBuild_TheIllnessLogOfThePeriod(t *testing.T) {
	pool := testPool(t)
	svc := newService(pool)
	log := illnesslog.NewService(illnesslog.NewRepository(pool))
	f := newFamily(t, pool, account.PlanPaid)
	consult(t, pool, f, today(), "Dra. Pérez")
	actor := illnesslog.Actor{AccountID: f.accountID, Full: true}
	child, person := illnesslog.ChildSubject(f.childID), illnesslog.PersonSubject(f.accountID)

	at := func(d time.Duration) string { return time.Now().Add(d).UTC().Format(time.RFC3339) }
	writeDown(t, log, child, actor, illnesslog.Input{RecordedAt: at(-time.Hour), Temperature: temp(38.5), MeasureSite: "axillary", SymptomCodes: []string{"cough"}, Note: "vomitó"})
	writeDown(t, log, child, actor, illnesslog.Input{RecordedAt: at(-20 * 24 * time.Hour), Temperature: temp(37.1)})
	writeDown(t, log, person, actor, illnesslog.Input{RecordedAt: at(-time.Hour), Note: "de la persona"})

	doc, err := svc.Build(context.Background(), f.childID, historyexport.Request{PeriodKind: historyexport.PeriodAll, Consultations: true, IllnessLog: true})
	require.NoError(t, err)
	require.Len(t, doc.IllnessLog, 2, "the child's, newest first, and nothing of the person")
	require.Equal(t, 38.5, *doc.IllnessLog[0].Temperature())
	require.Equal(t, "Tos", doc.IllnessLog[0].Symptoms[0].Name)

	// not asked: nil, which the document answers as null
	doc, err = svc.Build(context.Background(), f.childID, historyexport.Request{PeriodKind: historyexport.PeriodAll, Consultations: true})
	require.NoError(t, err)
	require.Nil(t, doc.IllnessLog)

	// a range narrows it by the day of each entry, both ends included
	from, to := today().AddDate(0, 0, -2), today().AddDate(0, 0, 1)
	doc, err = svc.Build(context.Background(), f.childID, historyexport.Request{PeriodKind: historyexport.PeriodRange, From: &from, To: &to, Consultations: true, IllnessLog: true})
	require.NoError(t, err)
	require.Len(t, doc.IllnessLog, 1)

	// the history's filters only lend their dates
	doc, err = svc.Build(context.Background(), f.childID, historyexport.Request{PeriodKind: historyexport.PeriodFilters, Consultations: true, IllnessLog: true,
		Filters: historyexport.Filters{Kind: "all", From: &from, To: &to, Doctor: "nadie"}})
	require.NoError(t, err)
	require.Len(t, doc.IllnessLog, 1)

	own, err := svc.BuildOwn(context.Background(), f.accountID, historyexport.Request{PeriodKind: historyexport.PeriodAll, Consultations: true, IllnessLog: true})
	require.NoError(t, err)
	require.Len(t, own.IllnessLog, 1)
	require.Equal(t, "de la persona", *own.IllnessLog[0].Note)
}

func TestExport_TheIllnessLogInTheDocument(t *testing.T) {
	pool := testPool(t)
	log := illnesslog.NewService(illnesslog.NewRepository(pool))
	f := newFamily(t, pool, account.PlanPaid)
	actor := illnesslog.Actor{AccountID: f.accountID, Full: true}
	cons := consult(t, pool, f, today(), "Dra. Pérez")
	writeDown(t, log, illnesslog.ChildSubject(f.childID), actor, illnesslog.Input{RecordedAt: time.Now().Add(-time.Hour).UTC().Format(time.RFC3339),
		UTCOffsetMinutes: -360, Temperature: temp(38.5), MeasureSite: "ear", SymptomCodes: []string{"cough"}, Note: "nota", ConsultationID: cons.ID.String()})

	h := handler(t, &capture{})
	rec := post(t, h, f.childID.String(), `{"period":{"kind":"all"},"sections":{"consultations":true}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		IllnessLog []struct {
			Temperature      float64
			MeasureSite      string
			UTCOffsetMinutes int
			Note             string
			CreatedByName    string
			Symptoms         []struct{ Name string }
			Consultation     struct{ DoctorName string }
		}
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.IllnessLog, 1, "on by default, like the record sheet")
	require.Equal(t, 38.5, body.IllnessLog[0].Temperature)
	require.Equal(t, "ear", body.IllnessLog[0].MeasureSite)
	require.Equal(t, "Tos", body.IllnessLog[0].Symptoms[0].Name)
	require.Equal(t, "Dra. Pérez", body.IllnessLog[0].Consultation.DoctorName)
	require.NotContains(t, rec.Body.String(), "canEdit")

	off := post(t, h, f.childID.String(), `{"period":{"kind":"all"},"sections":{"consultations":true,"illnessLog":false}}`)
	require.Equal(t, http.StatusOK, off.Code)
	require.Contains(t, off.Body.String(), `"illnessLog":null`)

	empty := newFamily(t, pool, account.PlanPaid)
	none := post(t, h, empty.childID.String(), `{"period":{"kind":"all"},"sections":{"consultations":true}}`)
	require.Contains(t, none.Body.String(), `"illnessLog":[]`)
}
