package illnesslog_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
)

func TestRange_ByTheLocalDayOfEachEntry(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := illnesslog.NewService(illnesslog.NewRepository(pool))
	repo := illnesslog.NewRepository(pool)
	fam := newFamily(t, pool, account.PlanFree)
	s := illnesslog.ChildSubject(fam.childID)

	// 02:00 UTC of the 10th written from UTC-6 is still the 9th for who wrote it
	at := time.Date(2026, 11, 10, 2, 0, 0, 0, time.UTC)
	_, err := svc.Create(ctx, s, owner(fam.accountID), illnesslog.Input{RecordedAt: at.Format(time.RFC3339), UTCOffsetMinutes: -360, Note: "uno", SymptomCodes: []string{"cough"}})
	require.NoError(t, err)
	_, err = svc.Create(ctx, s, owner(fam.accountID), illnesslog.Input{RecordedAt: at.AddDate(0, 0, 3).Format(time.RFC3339), Note: "dos"})
	require.NoError(t, err)

	day := func(d int) *time.Time { v := time.Date(2026, 11, d, 0, 0, 0, 0, time.UTC); return &v }
	all, err := repo.Range(ctx, s, nil, nil)
	require.NoError(t, err)
	require.Len(t, all, 2)
	require.Equal(t, "dos", *all[0].Note, "newest first")
	require.Equal(t, "Tos", all[1].Symptoms[0].Name)
	require.False(t, all[0].CanEdit)

	got, err := repo.Range(ctx, s, day(9), day(9))
	require.NoError(t, err)
	require.Len(t, got, 1)
	require.Equal(t, "uno", *got[0].Note)
	got, err = repo.Range(ctx, s, day(10), day(12))
	require.NoError(t, err)
	require.Empty(t, got, "the 10th in UTC is the 9th for its writer")
	got, err = repo.Range(ctx, s, day(10), day(13))
	require.NoError(t, err)
	require.Len(t, got, 1)

	_, err = illnesslog.NewRepository(closedPool(t)).Range(ctx, s, nil, nil)
	require.Error(t, err)
}
