package cabinet_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
)

// specs/114: what would be refused is refused before the box's photo goes to the bucket.
func TestBucket_NothingIsUploadedForWhatIsRefused(t *testing.T) {
	svc, store, owner := bucketService(t)
	pool := testPool(t)
	ctx := context.Background()
	uploads := func() int {
		list, err := store.List(ctx, "p/")
		require.NoError(t, err)
		return len(list)
	}
	photo := b64(jpeg)

	free := newAccount(t, pool, account.PlanFree)
	_, err := svc.Create(ctx, free, free, med("Loratadina"), photo)
	require.ErrorIs(t, err, cabinet.ErrPlanRequired)

	_, err = svc.Update(ctx, owner, uuid.New(), owner, med("Loratadina"), &photo)
	require.ErrorIs(t, err, cabinet.ErrItemNotFound)

	_, err = pool.Exec(ctx, `INSERT INTO medicine_cabinet_items (account_id, name, created_by_account_id)
		SELECT $1, 'Lleno', $1 FROM generate_series(1, $2)`, owner, cabinet.MaxItems)
	require.NoError(t, err)
	_, err = svc.Create(ctx, owner, owner, med("Uno más"), photo)
	require.ErrorIs(t, err, cabinet.ErrLimit)
	require.Zero(t, uploads())
}
