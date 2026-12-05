package consultation_test

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
)

// specs/099: a consultation links to a doctor of its family's directory. The link is kept only when it is valid when written
// (otherwise NULL, with no error) and read only while it is valid.

func newDoctor(t *testing.T, pool *pgxpool.Pool, owner uuid.UUID, name string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(),
		`INSERT INTO family_doctors (account_id, name, specialty, phone1) VALUES ($1, $2, 'Pediatra', '33 1234 5678') RETURNING id`,
		owner, name).Scan(&id))
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `UPDATE consultations SET doctor_id = NULL WHERE doctor_id = $1`, id)
	})
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM family_doctors WHERE id = $1`, id) })
	return id
}

func (w *editWorld) createWithDoctor(t *testing.T, doctorID *uuid.UUID) *consultation.Consultation {
	t.Helper()
	c, err := w.svc.CreateConsultation(context.Background(), w.childID, consultation.CreateConsultationInput{
		DoctorName: "Dra. Laura Cazares", DoctorID: doctorID, ConsultDate: w.day, Photo: samplePhoto(), Notes: "x",
		Medications: []consultation.CreateMedicationInput{{Name: "Amoxicilina", FrequencyHours: 6, DurationDays: 7, StartTime: strPtr("08:00")}},
	})
	require.NoError(t, err)
	return c
}

func TestCreate_KeepsAValidDoctorAndShowsItEverywhere(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	doc := newDoctor(t, w.pool, w.editor, "Dra. Laura Cazares")

	created := w.createWithDoctor(t, &doc)
	require.NotNil(t, created.Doctor)
	require.Equal(t, doc, created.Doctor.ID)

	detail := w.get(t, created.ID)
	require.NotNil(t, detail.Doctor)
	require.Equal(t, "Pediatra", detail.Doctor.Specialty)
	require.Equal(t, "33 1234 5678", detail.Doctor.Phone)
	require.Equal(t, "Dra. Laura Cazares", detail.DoctorName, "the name written is always kept")

	list, err := w.repo.GetByChild(context.Background(), w.childID)
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.NotNil(t, list[0].Doctor)
	require.Equal(t, doc, list[0].Doctor.ID)
}

func TestCreate_ADoctorOfAnotherFamilyIsDroppedWithoutError(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	other := createChildren(t, w.pool, account.PlanPaid, 1)[0]
	var otherOwner uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, other).Scan(&otherOwner))
	foreign := newDoctor(t, w.pool, otherOwner, "Dr. Ajeno")

	created := w.createWithDoctor(t, &foreign)

	require.Nil(t, created.Doctor)
	require.Nil(t, w.get(t, created.ID).Doctor)
	require.Equal(t, "Dra. Laura Cazares", w.get(t, created.ID).DoctorName)
}

func TestRead_ALinkThatStoppedBeingValidReadsAsNoDoctor(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	other := createChildren(t, w.pool, account.PlanPaid, 1)[0]
	var otherOwner uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, other).Scan(&otherOwner))
	foreign := newDoctor(t, w.pool, otherOwner, "Dr. Ajeno")
	created := w.createWithDoctor(t, nil)
	_, err := w.pool.Exec(context.Background(), `UPDATE consultations SET doctor_id = $2 WHERE id = $1`, created.ID, foreign)
	require.NoError(t, err)

	require.Nil(t, w.get(t, created.ID).Doctor)
	list, err := w.repo.GetByChild(context.Background(), w.childID)
	require.NoError(t, err)
	require.Nil(t, list[0].Doctor)
}

func TestUpdate_TheDoctorIsTheOneSentAndAbsentRemovesIt(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	doc := newDoctor(t, w.pool, w.editor, "Dra. Laura Cazares")
	c := w.get(t, w.createWithDoctor(t, nil).ID)

	in := inputOf(c)
	in.DoctorID = &doc
	c2, err := w.edit(c, in)
	require.NoError(t, err)
	require.NotNil(t, c2.Doctor)
	require.Equal(t, doc, c2.Doctor.ID)

	again := inputOf(c2) // does not carry the doctor: absent = NULL
	c3, err := w.edit(c2, again)
	require.NoError(t, err)
	require.Nil(t, c3.Doctor)
}

func TestUpdate_ADoctorOfAnotherFamilyIsDropped(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	other := createChildren(t, w.pool, account.PlanPaid, 1)[0]
	var otherOwner uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, other).Scan(&otherOwner))
	foreign := newDoctor(t, w.pool, otherOwner, "Dr. Ajeno")
	c := w.get(t, w.createWithDoctor(t, nil).ID)

	in := inputOf(c)
	in.DoctorID = &foreign
	c2, err := w.edit(c, in)
	require.NoError(t, err)
	require.Nil(t, c2.Doctor)
}

func TestCreateOwn_ADoctorOfTheOwnDirectory(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	doc := newDoctor(t, w.pool, w.editor, "Dra. Laura Cazares")

	c, err := w.svc.CreateOwnConsultation(context.Background(), w.editor, consultation.CreateConsultationInput{
		DoctorName: "Dra. Laura Cazares", DoctorID: &doc, ConsultDate: w.day, Photo: samplePhoto(),
		Medications: []consultation.CreateMedicationInput{{Name: "Amoxicilina", FrequencyHours: 6, DurationDays: 7, StartTime: strPtr("08:00")}},
	})
	require.NoError(t, err)
	require.NotNil(t, c.Doctor)

	list, err := w.repo.ListOwn(context.Background(), w.editor)
	require.NoError(t, err)
	require.NotNil(t, list[0].Doctor)
	require.Equal(t, doc, list[0].Doctor.ID)
}

func TestHandler_PutAcceptsDoctorIdAndAnswersTheDoctor(t *testing.T) {
	w := newEditWorld(t, account.PlanPaid)
	doc := newDoctor(t, w.pool, w.editor, "Dra. Laura Cazares")
	c := w.get(t, w.createWithDoctor(t, nil).ID)
	router := editRouter(w, &logCapture{}, true)

	body := bodyOf(c)
	body["doctorId"] = doc.String()
	rec := put(router, c.ID.String(), body)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var got struct {
		DoctorName string `json:"doctorName"`
		Doctor     *struct {
			ID        string  `json:"id"`
			Specialty *string `json:"specialty"`
			Phone     *string `json:"phone"`
		} `json:"doctor"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &got))
	require.NotNil(t, got.Doctor)
	require.Equal(t, doc.String(), got.Doctor.ID)
	require.Equal(t, "Pediatra", *got.Doctor.Specialty)

	// A doctorId that is not a UUID is no link, not an error.
	body = bodyOf(w.get(t, c.ID))
	body["doctorId"] = "no-es-un-uuid"
	rec = put(router, c.ID.String(), body)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"doctor":null`)
}
