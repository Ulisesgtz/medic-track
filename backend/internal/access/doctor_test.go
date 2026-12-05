package access_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
)

// specs/099-directorio-doctores: a doctor of the family's directory is reached through the family's owner account.
func TestOnDoctor_ByRoleAndPlan(t *testing.T) {
	pool := testPool(t)
	repo := access.NewRepository(pool)
	ctx := context.Background()
	owner, acc := newAccount(t, pool, account.PlanPaid, 1)
	tutor, _ := newAccount(t, pool, account.PlanFree, 0)
	join(t, pool, owner, tutor, "tutor", nil)
	caregiver, _ := newAccount(t, pool, account.PlanFree, 0)
	join(t, pool, owner, caregiver, "caregiver", nil)
	kid, _ := newAccount(t, pool, account.PlanFree, 0)
	join(t, pool, owner, kid, "child", &acc.Children[0].ID)
	left, _ := newAccount(t, pool, account.PlanFree, 0)
	end(t, pool, join(t, pool, owner, left, "tutor", nil), "left")
	stranger, _ := newAccount(t, pool, account.PlanPaid, 0)

	var doctorID uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO family_doctors (account_id, name) VALUES ($1, 'Dra. Prueba') RETURNING id`, owner.accountID).Scan(&doctorID))
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM family_doctors WHERE id = $1`, doctorID) })

	level := func(who person) access.Level {
		got, err := repo.OnDoctor(ctx, who.clerkID, doctorID)
		require.NoError(t, err)
		return got.Level
	}
	require.Equal(t, access.Full, level(owner))
	require.Equal(t, access.Full, level(tutor))
	require.Equal(t, access.Mark, level(caregiver))
	require.Equal(t, access.None, level(kid), "a Child-role member does not see the directory")
	require.Equal(t, access.None, level(left), "who left the family loses it at once")
	require.Equal(t, access.None, level(stranger))

	setPlan(t, pool, owner, "free")
	require.Equal(t, access.Mark, level(tutor), "a Tutor of a lapsed family only sees")
	require.Equal(t, access.Full, level(owner))

	none, err := repo.OnDoctor(ctx, owner.clerkID, uuid.New())
	require.NoError(t, err)
	require.Equal(t, access.None, none.Level, "a doctor that does not exist is None")
	empty, err := repo.OnDoctor(ctx, "", doctorID)
	require.NoError(t, err)
	require.Equal(t, access.None, empty.Level)
}

// The exported level expressions are the very ones of the access queries: used as a SELECT they answer what OnConsultation and
// OnAppointment answer.
func TestLevelSQL_IsTheRuleOfTheAccessQueries(t *testing.T) {
	pool := testPool(t)
	repo := access.NewRepository(pool)
	ctx := context.Background()
	owner, acc := newAccount(t, pool, account.PlanPaid, 1)
	caregiver, _ := newAccount(t, pool, account.PlanFree, 0)
	join(t, pool, owner, caregiver, "caregiver", nil)
	consultationID := consultationOf(t, pool, acc.Children[0].ID)

	for _, who := range []person{owner, caregiver} {
		var level int
		require.NoError(t, pool.QueryRow(ctx, `
			SELECT `+access.ConsultationLevelSQL()+`
			FROM accounts a
			JOIN consultations k ON k.id = $2
			LEFT JOIN children ch ON ch.id = k.child_id
			JOIN accounts owner ON owner.id = k.account_id
			LEFT JOIN family_members m ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
			WHERE a.id = $1`, who.accountID, consultationID).Scan(&level))
		want, err := repo.OnConsultation(ctx, who.clerkID, consultationID)
		require.NoError(t, err)
		require.Equal(t, int(want.Level), level)
	}
	require.NotEmpty(t, access.AppointmentLevelSQL())
}
