package consultation_test

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
)

// specs/095, the «en caso de» block of a child and of a person: what is in use, most recently given first.

type listWorld struct {
	givenWorld
	childID uuid.UUID
}

func newListWorld(t *testing.T) listWorld {
	t.Helper()
	pool := testPool(t)
	repo := consultation.NewRepository(pool)
	svc := consultation.NewService(repo)
	childID := createTestChild(t, pool)
	w := givenWorld{pool: pool, repo: repo, svc: svc}
	w.owner = accountOfChild(t, pool, childID)
	return listWorld{givenWorld: w, childID: childID}
}

func (l listWorld) createFor(t *testing.T, childID *uuid.UUID, in consultation.CreateConsultationInput) *consultation.Consultation {
	t.Helper()
	var c *consultation.Consultation
	var err error
	if childID != nil {
		c, err = l.svc.CreateConsultation(context.Background(), *childID, in)
	} else {
		c, err = l.svc.CreateOwnConsultation(context.Background(), l.owner, in)
	}
	require.NoError(t, err)
	return c
}

func (l listWorld) give(t *testing.T, c *consultation.Consultation, at time.Time) {
	t.Helper()
	_, err := l.svc.RecordGiven(context.Background(), c.ID, c.Medications[0].ID, consultation.GivenInput{GivenAt: at}, consultation.Actor{AccountID: l.owner})
	require.NoError(t, err)
}

func TestAsNeededForChild_OnlyWhatIsInUseMostRecentlyGivenFirst(t *testing.T) {
	l := newListWorld(t)
	ctx := context.Background()
	never := l.createFor(t, &l.childID, asNeededInput(asNeeded("Sin tomas", "si hay dolor")))
	older := l.createFor(t, &l.childID, asNeededInput(asNeeded("Antigua", "en caso de tos")))
	newer := l.createFor(t, &l.childID, asNeededInput(asNeeded("Reciente", "en caso de fiebre")))
	ended := l.createFor(t, &l.childID, asNeededInput(asNeeded("Terminada", "en caso de fiebre")))
	recordOnly := asNeededInput(asNeeded("Solo registro", "en caso de fiebre"))
	recordOnly.RecordOnly = true
	l.createFor(t, &l.childID, recordOnly)
	l.createFor(t, &l.childID, activeInput())
	own := l.createFor(t, nil, asNeededInput(asNeeded("Propia", "en caso de fiebre")))
	l.give(t, older, ago(5*time.Hour))
	l.give(t, newer, ago(time.Hour))
	l.give(t, newer, ago(2*time.Hour))
	l.give(t, own, ago(time.Hour))
	_, err := l.pool.Exec(ctx, `UPDATE medications SET ended_at = now() WHERE id = $1`, ended.Medications[0].ID)
	require.NoError(t, err)

	items, err := l.svc.AsNeededForChild(ctx, l.childID)

	require.NoError(t, err)
	names := make([]string, len(items))
	for i, it := range items {
		names[i] = it.Name
	}
	require.Equal(t, []string{"Reciente", "Antigua", "Sin tomas"}, names, "the ended, the record-only, the scheduled and the person's own are out")
	require.Equal(t, 2, items[0].Count)
	require.Equal(t, newer.ID, items[0].ConsultationID)
	require.Equal(t, newer.Medications[0].ID, items[0].MedicationID)
	require.Equal(t, "en caso de fiebre", items[0].Indication)
	require.Equal(t, "Dra. López", items[0].DoctorName)
	require.NotNil(t, items[0].Last)
	require.Nil(t, items[2].Last)
	require.Zero(t, items[2].Count)
	require.Equal(t, never.ID, items[2].ConsultationID)
}

func TestAsNeededForPerson_OnlyTheirOwnNeverAChilds(t *testing.T) {
	l := newListWorld(t)
	ctx := context.Background()
	l.createFor(t, &l.childID, asNeededInput(asNeeded("Del hijo", "en caso de fiebre")))
	own := l.createFor(t, nil, asNeededInput(asNeeded("Propia", "en caso de fiebre")))
	l.give(t, own, ago(time.Hour))

	items, err := l.svc.AsNeededForPerson(ctx, l.owner)

	require.NoError(t, err)
	require.Len(t, items, 1)
	require.Equal(t, "Propia", items[0].Name)
	require.Equal(t, 1, items[0].Count)
	stranger, err := l.svc.AsNeededForPerson(ctx, uuid.New())
	require.NoError(t, err)
	require.Empty(t, stranger)
}

func TestAsNeededBlock_Routes(t *testing.T) {
	router, pool := routerAs(t, access.Access{Level: access.Mark, ActorAccountID: uuid.New()})
	childID := createTestChild(t, pool)
	owner := accountOfChild(t, pool, childID)
	svc := consultation.NewService(consultation.NewRepository(pool))
	c, err := svc.CreateConsultation(context.Background(), childID, asNeededInput(asNeeded("Motrin 5 ml", "en caso de fiebre")))
	require.NoError(t, err)
	_, err = svc.RecordGiven(context.Background(), c.ID, c.Medications[0].ID, consultation.GivenInput{GivenAt: ago(time.Hour)}, consultation.Actor{AccountID: owner})
	require.NoError(t, err)

	for _, path := range []string{"/children/" + childID.String() + "/as-needed"} {
		rec := doGet(t, router, path)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Items []struct {
				MedicationID     string  `json:"medicationId"`
				ConsultationID   string  `json:"consultationId"`
				DoctorName       string  `json:"doctorName"`
				ConsultationDate string  `json:"consultationDate"`
				Name             string  `json:"name"`
				Indication       string  `json:"indication"`
				Count            int     `json:"count"`
				Last             *struct {
					Mine    bool `json:"mine"`
					CanEdit bool `json:"canEdit"`
				} `json:"last"`
			} `json:"items"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Items, 1)
		it := body.Items[0]
		require.Equal(t, c.Medications[0].ID.String(), it.MedicationID)
		require.Equal(t, c.ID.String(), it.ConsultationID)
		require.Equal(t, "Motrin 5 ml", it.Name)
		require.Equal(t, c.ConsultDate.Format(time.DateOnly), it.ConsultationDate)
		require.Equal(t, 1, it.Count)
		require.NotNil(t, it.Last)
		require.False(t, it.Last.Mine)
		require.False(t, it.Last.CanEdit)
	}

	empty := doGet(t, router, "/accounts/"+owner.String()+"/as-needed")
	require.Equal(t, http.StatusOK, empty.Code)
	require.JSONEq(t, `{"items":[]}`, empty.Body.String())
	require.Equal(t, http.StatusNotFound, doGet(t, router, "/children/nope/as-needed").Code)
	require.Equal(t, http.StatusNotFound, doGet(t, router, "/accounts/nope/as-needed").Code)
}

func TestAsNeededBlock_BrokenDatabaseIsAnInternalError(t *testing.T) {
	router := newBrokenRouter(t)
	require.Equal(t, http.StatusInternalServerError, doGet(t, router, "/children/"+uuid.NewString()+"/as-needed").Code)
	require.Equal(t, http.StatusInternalServerError, doGet(t, router, "/accounts/"+uuid.NewString()+"/as-needed").Code)
}

// specs/095, «Ya no se usa»: an as-needed medication always ends (even with no registered dose), once, and what was registered stays.

func TestEndTreatment_AnAsNeededMedicationAlwaysEndsAndIsIdempotent(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()

	first, err := w.svc.EndTreatment(ctx, w.consultationID, w.medicationID)
	require.NoError(t, err)
	require.NotNil(t, first.EndedAt)
	again, err := w.svc.EndTreatment(ctx, w.consultationID, w.medicationID)
	require.NoError(t, err)
	require.True(t, first.EndedAt.Equal(*again.EndedAt), "the first moment is kept")

	_, err = w.record(t, ago(time.Minute), nil, ownerActor(w))
	require.ErrorIs(t, err, consultation.ErrMedicationEnded)
	items, err := w.svc.AsNeededForChild(ctx, childOf(t, w))
	require.NoError(t, err)
	require.Empty(t, items)
}

func TestEndTreatment_RegisteredDosesCanStillBeCorrectedAndDeletedAfterwards(t *testing.T) {
	w := newGivenWorld(t)
	ctx := context.Background()
	given, err := w.record(t, ago(2*time.Hour), nil, ownerActor(w))
	require.NoError(t, err)
	_, err = w.svc.EndTreatment(ctx, w.consultationID, w.medicationID)
	require.NoError(t, err)

	_, err = w.svc.UpdateGiven(ctx, w.consultationID, w.medicationID, given.ID, consultation.GivenInput{GivenAt: ago(time.Hour), Note: strPtr("corregida")}, ownerActor(w))
	require.NoError(t, err)
	require.NoError(t, w.svc.DeleteGiven(ctx, w.consultationID, w.medicationID, given.ID, ownerActor(w)))
}

func childOf(t *testing.T, w givenWorld) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT child_id FROM consultations WHERE id = $1`, w.consultationID).Scan(&id))
	return id
}
