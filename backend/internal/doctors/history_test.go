package doctors_test

import (
	"net/http"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
)

// specs/099 T029 and SC-006: what the doctor's detail lists is only what the actor could open, and only while the link is valid.

func TestLinked_ListsOnlyWhatTheActorMayOpenAndSortsIt(t *testing.T) {
	pool := testPool(t)
	repo := doctors.NewRepository(pool)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	tutor := newAccount(t, pool, account.PlanFree)
	join(t, pool, owner, tutor, "tutor")
	caregiver := newAccount(t, pool, account.PlanFree)
	join(t, pool, owner, caregiver, "caregiver")
	stranger := newAccount(t, pool, account.PlanPaid)

	c1 := consultationOf(t, pool, owner)
	c2 := consultationOf(t, pool, owner)
	_, err := pool.Exec(ctx, `UPDATE consultations SET consult_date = current_date - 10 WHERE id = $1`, c1)
	require.NoError(t, err)
	soon := appointmentOf(t, pool, owner, c1)
	later := appointmentOf(t, pool, owner, c2)
	_, err = pool.Exec(ctx, `UPDATE consultation_appointments SET starts_at = now() + interval '9 days' WHERE id = $1`, later)
	require.NoError(t, err)
	// A canceled and a past appointment are not «próximas» (one scheduled per consultation: the canceled one goes first).
	c3 := consultationOf(t, pool, owner)
	canceled := appointmentOf(t, pool, owner, c3)
	_, err = pool.Exec(ctx, `UPDATE consultation_appointments SET status = 'canceled', status_at = now() WHERE id = $1`, canceled)
	require.NoError(t, err)
	past := appointmentOf(t, pool, owner, c3)
	_, err = pool.Exec(ctx, `UPDATE consultation_appointments SET starts_at = now() - interval '2 days' WHERE id = $1`, past)
	require.NoError(t, err)

	// The Tutor's own consultation: private to them.
	var tutorOwn uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `
		INSERT INTO consultations (account_id, child_id, doctor_name, consult_date, photo, notes)
		VALUES ($1, NULL, 'Dr. Privado', current_date, '\x00'::bytea, '') RETURNING id`, tutor.id).Scan(&tutorOwn))

	d, _, err := repo.Create(ctx, owner.id, owner.id, doctors.Input{Name: "Dr. Pérez"},
		[]uuid.UUID{c1, c2, c3, tutorOwn}, []uuid.UUID{soon, later, past, canceled})
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `UPDATE consultations SET doctor_id = $2 WHERE id = $1`, tutorOwn, d.ID) // the Tutor's own, linked
	require.NoError(t, err)

	now := time.Now()
	appts, cons, err := repo.Linked(ctx, d.ID, owner.id, now)
	require.NoError(t, err)
	require.Len(t, appts, 2, "past and canceled are left out")
	require.Equal(t, soon, appts[0].ID, "soonest first")
	require.Equal(t, later, appts[1].ID)
	require.Equal(t, &owner.child, appts[0].Subject.ChildID)
	require.Equal(t, "Hijo", appts[0].Subject.Name)
	require.Len(t, cons, 3, "SC-006: the owner does not see the Tutor's private consultation")
	require.Equal(t, c1, cons[2].ID, "most recent first: the one ten days ago is the last")

	// The Tutor sees their own (marked as theirs) and the family's.
	_, cons, err = repo.Linked(ctx, d.ID, tutor.id, now)
	require.NoError(t, err)
	require.Len(t, cons, 4)
	var own *doctors.LinkedConsultation
	for i := range cons {
		if cons[i].ID == tutorOwn {
			own = &cons[i]
		}
	}
	require.NotNil(t, own)
	require.True(t, own.Subject.Own)
	require.True(t, own.Subject.Mine)
	require.Nil(t, own.Subject.ChildID)

	// A Caregiver sees the family's children but not the Tutor's own.
	_, cons, err = repo.Linked(ctx, d.ID, caregiver.id, now)
	require.NoError(t, err)
	require.Len(t, cons, 3)

	// A stranger sees nothing.
	appts, cons, err = repo.Linked(ctx, d.ID, stranger.id, now)
	require.NoError(t, err)
	require.Empty(t, appts)
	require.Empty(t, cons)
}

func TestLinked_ALinkThatIsNotValidAnyMoreIsNotListed(t *testing.T) {
	pool := testPool(t)
	repo := doctors.NewRepository(pool)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	other := newAccount(t, pool, account.PlanPaid)
	mine := consultationOf(t, pool, owner)
	d := mustDoctor(t, pool, other)
	_, err := pool.Exec(ctx, `UPDATE consultations SET doctor_id = $2 WHERE id = $1`, mine, d)
	require.NoError(t, err)

	_, cons, err := repo.Linked(ctx, d, owner.id, time.Now())
	require.NoError(t, err)
	require.Empty(t, cons, "the doctor is of another family's directory")
}

func TestHandler_TheDetailListsWhatIsLinked(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanPaid)
	mine := consultationOf(t, pool, owner)
	appt := appointmentOf(t, pool, owner, mine)
	d, _, err := doctors.NewRepository(pool).Create(context.Background(), owner.id, owner.id, doctors.Input{Name: "Dr. Pérez"},
		[]uuid.UUID{mine}, []uuid.UUID{appt})
	require.NoError(t, err)

	code, body := call(t, router(pool, &capture{}, access.Full, owner.id), http.MethodGet, "/doctors/"+d.ID.String(), "")

	require.Equal(t, http.StatusOK, code)
	cons := body["consultations"].([]any)
	require.Len(t, cons, 1)
	first := cons[0].(map[string]any)
	require.Equal(t, mine.String(), first["id"])
	require.Equal(t, "Hijo", first["subject"].(map[string]any)["name"])
	require.Equal(t, owner.child.String(), first["subject"].(map[string]any)["childId"])
	require.Equal(t, []any{}, first["symptoms"])
	up := body["upcomingAppointments"].([]any)
	require.Len(t, up, 1)
	require.Equal(t, appt.String(), up[0].(map[string]any)["id"])
}
