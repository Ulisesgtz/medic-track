package doctors_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
)

func TestParseID_OnlyAUUIDIsALink(t *testing.T) {
	id := uuid.New()
	s, bad := id.String(), "x"
	require.Nil(t, doctors.ParseID(nil))
	require.Nil(t, doctors.ParseID(&bad))
	require.Equal(t, &id, doctors.ParseID(&s))
}

func TestRefResponse_NullWhenThereIsNoDoctorAndEmptyTextsAreNull(t *testing.T) {
	require.Nil(t, doctors.NewRefResponse(nil))
	id := uuid.New()
	empty := doctors.NewRefResponse(&doctors.Ref{ID: id})
	require.Equal(t, id.String(), empty.ID)
	require.Nil(t, empty.Specialty)
	require.Nil(t, empty.Phone)
	full := doctors.NewRefResponse(&doctors.Ref{ID: id, Specialty: "Pediatra", Phone: "33"})
	require.Equal(t, "Pediatra", *full.Specialty)
	require.Equal(t, "33", *full.Phone)
}

func TestLoadRefs_OneQueryForSeveralDoctorsAndNothingForNone(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanPaid)
	a, b := mustDoctor(t, pool, owner), mustDoctor(t, pool, owner)
	ctx := context.Background()

	none, err := doctors.LoadRefs(ctx, pool, nil)
	require.NoError(t, err)
	require.Empty(t, none)
	got, err := doctors.LoadRefs(ctx, pool, []uuid.UUID{a, b, uuid.New()})
	require.NoError(t, err)
	require.Len(t, got, 2)
	require.Equal(t, a, got[a].ID)

	_, err = doctors.LoadRefs(ctx, closedPool(t), []uuid.UUID{a})
	require.Error(t, err)
}

func TestValidOrNil_KeepsOnlyADoctorOfTheDirectoryAndReportsADatabaseError(t *testing.T) {
	pool := testPool(t)
	owner, other := newAccount(t, pool, account.PlanPaid), newAccount(t, pool, account.PlanPaid)
	mine, theirs := mustDoctor(t, pool, owner), mustDoctor(t, pool, other)
	ctx := context.Background()

	got, err := doctors.ValidOrNil(ctx, pool, nil, owner.id)
	require.NoError(t, err)
	require.Nil(t, got)
	got, err = doctors.ValidOrNil(ctx, pool, &mine, owner.id)
	require.NoError(t, err)
	require.Equal(t, &mine, got)
	got, err = doctors.ValidOrNil(ctx, pool, &theirs, owner.id)
	require.NoError(t, err)
	require.Nil(t, got)
	_, err = doctors.ValidOrNil(ctx, closedPool(t), &mine, owner.id)
	require.Error(t, err)
}

func TestLinked_ADatabaseErrorIsReported(t *testing.T) {
	_, _, err := doctors.NewRepository(closedPool(t)).Linked(context.Background(), uuid.New(), uuid.New(), time.Now())
	require.Error(t, err)
}

func closedPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), testPool(t).Config().ConnString())
	require.NoError(t, err)
	pool.Close()
	return pool
}
