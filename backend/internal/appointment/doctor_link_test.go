package appointment_test

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/appointment"
)

// specs/099: an appointment links to a doctor of its family's directory. Writing: kept only if valid, otherwise NULL with no
// error; editing: absent keeps, null removes, an id changes.

func newDoctor(t *testing.T, pool *pgxpool.Pool, owner uuid.UUID, name string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(),
		`INSERT INTO family_doctors (account_id, name, specialty, phone1) VALUES ($1, $2, 'Pediatra', '33 1234 5678') RETURNING id`,
		owner, name).Scan(&id))
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `UPDATE consultation_appointments SET doctor_id = NULL WHERE doctor_id = $1`, id)
		_, _ = pool.Exec(context.Background(), `DELETE FROM family_doctors WHERE id = $1`, id)
	})
	return id
}

func withDoctor(in appointment.Input, id *uuid.UUID) appointment.Input {
	in.DoctorID = appointment.OptionalID{Set: true, ID: id}
	return in
}

func TestDoctorLink_TheThreeCreatesKeepAValidDoctorAndAnswerIt(t *testing.T) {
	pool := testPool(t)
	svc := newService(newRepo(pool))
	f := newFamily(t, pool, account.PlanPaid)
	doc := newDoctor(t, pool, f.accountID, "Dra. Pérez")
	ctx := context.Background()

	byConsultation, err := svc.Create(ctx, f.consultationID, withDoctor(onFriday(""), &doc), f.accountID)
	require.NoError(t, err)
	require.NotNil(t, byConsultation.Doctor)
	require.Equal(t, doc, byConsultation.Doctor.ID)
	require.Equal(t, "Pediatra", byConsultation.Doctor.Specialty)
	require.Equal(t, "33 1234 5678", byConsultation.Doctor.Phone)

	byChild, err := svc.CreateForChild(ctx, f.childID, withDoctor(standalone(""), &doc), f.accountID)
	require.NoError(t, err)
	require.NotNil(t, byChild.Doctor)
	require.Equal(t, "Dra. Pérez", byChild.DoctorName, "the name written is always kept")

	own, err := svc.CreateOwn(ctx, f.accountID, withDoctor(standalone(""), &doc), f.accountID)
	require.NoError(t, err)
	require.NotNil(t, own.Doctor)
}

func TestDoctorLink_ADoctorOfAnotherFamilyIsDroppedWithoutError(t *testing.T) {
	pool := testPool(t)
	svc := newService(newRepo(pool))
	f := newFamily(t, pool, account.PlanPaid)
	other := newFamily(t, pool, account.PlanPaid)
	foreign := newDoctor(t, pool, other.accountID, "Dr. Ajeno")

	a, err := svc.CreateForChild(context.Background(), f.childID, withDoctor(standalone(""), &foreign), f.accountID)
	require.NoError(t, err)
	require.Nil(t, a.Doctor)
}

func TestDoctorLink_EditingAbsentKeepsNullRemovesAnIdChanges(t *testing.T) {
	pool := testPool(t)
	svc := newService(newRepo(pool))
	f := newFamily(t, pool, account.PlanPaid)
	first := newDoctor(t, pool, f.accountID, "Dra. Pérez")
	second := newDoctor(t, pool, f.accountID, "Dr. Ruiz")
	ctx := context.Background()
	a, err := svc.CreateForChild(ctx, f.childID, withDoctor(standalone(""), &first), f.accountID)
	require.NoError(t, err)

	kept, err := svc.Update(ctx, a.ID, standalone("otra nota"), f.accountID) // no doctorId at all
	require.NoError(t, err)
	require.NotNil(t, kept.Doctor)
	require.Equal(t, first, kept.Doctor.ID)

	changed, err := svc.Update(ctx, a.ID, withDoctor(standalone(""), &second), f.accountID)
	require.NoError(t, err)
	require.Equal(t, second, changed.Doctor.ID)

	removed, err := svc.Update(ctx, a.ID, withDoctor(standalone(""), nil), f.accountID)
	require.NoError(t, err)
	require.Nil(t, removed.Doctor)
	require.Equal(t, "Dra. Pérez", removed.DoctorName)
}

func TestDoctorLink_ALinkThatStoppedBeingValidReadsAsNoDoctor(t *testing.T) {
	pool := testPool(t)
	repo := newRepo(pool)
	svc := newService(repo)
	f := newFamily(t, pool, account.PlanPaid)
	other := newFamily(t, pool, account.PlanPaid)
	foreign := newDoctor(t, pool, other.accountID, "Dr. Ajeno")
	a, err := svc.CreateForChild(context.Background(), f.childID, standalone(""), f.accountID)
	require.NoError(t, err)
	_, err = pool.Exec(context.Background(), `UPDATE consultation_appointments SET doctor_id = $2 WHERE id = $1`, a.ID, foreign)
	require.NoError(t, err)

	got, err := repo.Get(context.Background(), a.ID)
	require.NoError(t, err)
	require.Nil(t, got.Doctor)
	next, _, _, err := repo.ForChild(context.Background(), f.childID)
	require.NoError(t, err)
	require.Nil(t, next.Doctor)
}

func TestOptionalID_TellsAbsentFromNullFromAnId(t *testing.T) {
	var absent, null, bad, good struct {
		D appointment.OptionalID `json:"doctorId"`
	}
	id := uuid.New()
	require.NoError(t, json.Unmarshal([]byte(`{}`), &absent))
	require.NoError(t, json.Unmarshal([]byte(`{"doctorId":null}`), &null))
	require.NoError(t, json.Unmarshal([]byte(`{"doctorId":"x"}`), &bad))
	require.NoError(t, json.Unmarshal([]byte(`{"doctorId":"`+id.String()+`"}`), &good))
	require.False(t, absent.D.Set)
	require.True(t, null.D.Set)
	require.Nil(t, null.D.ID)
	require.True(t, bad.D.Set)
	require.Nil(t, bad.D.ID)
	require.Equal(t, &id, good.D.ID)
}
