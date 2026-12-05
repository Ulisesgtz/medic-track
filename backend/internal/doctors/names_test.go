package doctors_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
)

// specs/099 T033 (research R8): the names written in consultations that do not link to a doctor yet.

func nameOf(t *testing.T, names []doctors.UnlinkedName, name string) *doctors.UnlinkedName {
	t.Helper()
	for i := range names {
		if names[i].Name == name {
			return &names[i]
		}
	}
	return nil
}

func TestUnlinkedNames_GroupsByExactNameAndRespectsWhatTheActorSees(t *testing.T) {
	pool := testPool(t)
	repo := doctors.NewRepository(pool)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	tutor := newAccount(t, pool, account.PlanFree)
	join(t, pool, owner, tutor, "tutor")
	stranger := newAccount(t, pool, account.PlanPaid)

	rename := func(id uuid.UUID, name string) {
		_, err := pool.Exec(ctx, `UPDATE consultations SET doctor_name = $2 WHERE id = $1`, id, name)
		require.NoError(t, err)
	}
	a, b, c, d, e, f := consultationOf(t, pool, owner), consultationOf(t, pool, owner), consultationOf(t, pool, owner),
		consultationOf(t, pool, owner), consultationOf(t, pool, owner), consultationOf(t, pool, owner)
	rename(a, "Dr Pérez")
	rename(b, "  Dr Pérez ")
	rename(c, "Dr. Perez")
	rename(d, "   ")
	rename(e, "Dra. Prueba") // already a doctor of the directory with exactly this name
	rename(f, "Dr. Ya Ligado")
	_, _, err := repo.Create(ctx, owner.id, owner.id, doctors.Input{Name: "Dra. Prueba"}, nil, nil)
	require.NoError(t, err)
	linked, _, err := repo.Create(ctx, owner.id, owner.id, doctors.Input{Name: "Dr. Ya Ligado"}, []uuid.UUID{f}, nil)
	require.NoError(t, err)
	require.NotEqual(t, uuid.Nil, linked.ID)
	_, err = pool.Exec(ctx, `UPDATE consultations SET consult_date = current_date - 5 WHERE id = $1`, a)
	require.NoError(t, err)
	// The owner's own consultation (no child) is private from the Tutor; another family's is nobody's business.
	var own uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `
		INSERT INTO consultations (account_id, child_id, doctor_name, consult_date, photo, notes)
		VALUES ($1, NULL, 'Dr. Privado', current_date, '\x00'::bytea, '') RETURNING id`, owner.id).Scan(&own))
	other := consultationOf(t, pool, stranger)
	rename(other, "Dr. Ajeno")

	names, err := repo.UnlinkedNames(ctx, owner.id, owner.id)
	require.NoError(t, err)
	require.NotNil(t, nameOf(t, names, "Dr Pérez"))
	require.Equal(t, 2, nameOf(t, names, "Dr Pérez").Count, "the trimmed text is the same name")
	require.ElementsMatch(t, []uuid.UUID{a, b}, nameOf(t, names, "Dr Pérez").ConsultationIDs)
	require.NotNil(t, nameOf(t, names, "Dr. Perez"), "an accent or a dot makes it another name")
	require.Nil(t, nameOf(t, names, ""), "no empty names")
	require.Nil(t, nameOf(t, names, "Dra. Prueba"), "already in the directory")
	require.Nil(t, nameOf(t, names, "Dr. Ya Ligado"), "already linked")
	require.NotNil(t, nameOf(t, names, "Dr. Privado"), "the owner sees her own")
	require.Nil(t, nameOf(t, names, "Dr. Ajeno"))

	names, err = repo.UnlinkedNames(ctx, owner.id, tutor.id)
	require.NoError(t, err)
	require.Nil(t, nameOf(t, names, "Dr. Privado"), "SC-006: an own consultation the owner did not share is not the Tutor's")
	require.NotNil(t, nameOf(t, names, "Dr Pérez"))
}

func TestUnlinkedNames_OrderedByLastDateDescending(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	old, recent := consultationOf(t, pool, owner), consultationOf(t, pool, owner)
	_, err := pool.Exec(ctx, `UPDATE consultations SET doctor_name = 'Dr. Viejo', consult_date = current_date - 30 WHERE id = $1`, old)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `UPDATE consultations SET doctor_name = 'Dr. Reciente' WHERE id = $1`, recent)
	require.NoError(t, err)

	names, err := doctors.NewRepository(pool).UnlinkedNames(ctx, owner.id, owner.id)
	require.NoError(t, err)
	require.Len(t, names, 2)
	require.Equal(t, "Dr. Reciente", names[0].Name)
	require.Equal(t, "Dr. Viejo", names[1].Name)
}

func TestHandler_UnlinkedNamesAreInTheBodyNeverTheAddress(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanFree)
	id := consultationOf(t, pool, owner)
	_, err := pool.Exec(context.Background(), `UPDATE consultations SET doctor_name = 'Dr. Secreto' WHERE id = $1`, id)
	require.NoError(t, err)
	rec := &capture{}

	code, body := call(t, router(pool, rec, access.Full, owner.id), http.MethodGet, "/accounts/"+owner.id.String()+"/doctors/unlinked-names", "")

	require.Equal(t, http.StatusOK, code)
	names := body["names"].([]any)
	require.Len(t, names, 1)
	first := names[0].(map[string]any)
	require.Equal(t, "Dr. Secreto", first["name"])
	require.EqualValues(t, 1, first["count"])
	require.Equal(t, []any{id.String()}, first["consultationIds"])
	require.Regexp(t, `^\d{4}-\d{2}-\d{2}$`, first["lastDate"])

	code, _ = call(t, router(pool, rec, access.Full, owner.id), http.MethodGet, "/accounts/not-a-uuid/doctors/unlinked-names", "")
	require.Equal(t, http.StatusNotFound, code)
}
