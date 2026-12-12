package cabinet_test

import (
	"context"
	"encoding/base64"
	"testing"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// specs/084: the photo of a medicine's box lives encrypted in the bucket when it is configured.

func bucketService(t *testing.T) (*cabinet.Service, *objectstore.MemoryStore, uuid.UUID) {
	t.Helper()
	pool := testPool(t)
	store := objectstore.NewMemoryStore()
	key, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	repo := cabinet.NewRepository(pool).WithPhotos(photos.NewService(store, pool, []*age.X25519Identity{key}))
	t.Cleanup(func() {
		// Only the objects this test's own store holds: a global filter would erase what other packages just queued.
		list, _ := store.List(context.Background(), "p/")
		keys := make([]string, len(list))
		for i, o := range list {
			keys[i] = o.Key
		}
		_, _ = pool.Exec(context.Background(), `DELETE FROM photo_object_deletions WHERE object_key = ANY($1)`, keys)
	})
	return cabinet.NewService(repo), store, newAccount(t, pool, account.PlanPaid)
}

func b64(b []byte) string { return base64.StdEncoding.EncodeToString(b) }

func rowOf(t *testing.T, id uuid.UUID) (object *string, bytes *int) {
	t.Helper()
	require.NoError(t, testPool(t).QueryRow(context.Background(),
		`SELECT photo_object, octet_length(photo) FROM medicine_cabinet_items WHERE id = $1`, id).Scan(&object, &bytes))
	return
}

func isQueued(t *testing.T, key string) bool {
	t.Helper()
	var n int
	require.NoError(t, testPool(t).QueryRow(context.Background(), `SELECT count(*) FROM photo_object_deletions WHERE object_key = $1`, key).Scan(&n))
	return n == 1
}

func TestBucket_CreateKeepsTheBoxPhotoEncryptedAndReadsItBack(t *testing.T) {
	svc, store, owner := bucketService(t)
	ctx := context.Background()

	it, err := svc.Create(ctx, owner, owner, med("Loratadina"), b64(jpeg))
	require.NoError(t, err)
	require.True(t, it.HasPhoto)

	object, bytes := rowOf(t, it.ID)
	require.NotNil(t, object)
	require.Nil(t, bytes, "the database keeps no bytes")
	sealed, ok := store.Bytes(*object)
	require.True(t, ok)
	require.NotContains(t, string(sealed), string(jpeg[4:20]))
	got, err := svc.Photo(ctx, owner, it.ID)
	require.NoError(t, err)
	require.Equal(t, jpeg, got)

	nophoto, err := svc.Create(ctx, owner, owner, med("Sin foto"), "")
	require.NoError(t, err)
	require.False(t, nophoto.HasPhoto)
	_, err = svc.Photo(ctx, owner, nophoto.ID)
	require.ErrorIs(t, err, cabinet.ErrItemNotFound)
}

func TestBucket_StorageDownSavesNothingOnCreateAndEdit(t *testing.T) {
	svc, store, owner := bucketService(t)
	ctx := context.Background()
	it, err := svc.Create(ctx, owner, owner, med("Loratadina"), b64(jpeg))
	require.NoError(t, err)

	store.SetDown(true)
	_, err = svc.Create(ctx, owner, owner, med("Otra"), b64(jpeg))
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	other := b64(append(jpeg, 9))
	_, err = svc.Update(ctx, owner, it.ID, owner, med("Cambiada"), &other)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	_, err = svc.Photo(ctx, owner, it.ID)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	store.SetDown(false)

	items, _, err := svc.List(ctx, owner)
	require.NoError(t, err)
	require.Len(t, items, 1, "nothing else was saved")
	require.Equal(t, "Loratadina", items[0].Name, "and the edit changed nothing")
}

func TestBucket_ReplacingRemovingAndKeepingThePhoto(t *testing.T) {
	svc, store, owner := bucketService(t)
	ctx := context.Background()
	it, err := svc.Create(ctx, owner, owner, med("Loratadina"), b64(jpeg))
	require.NoError(t, err)
	first, _ := rowOf(t, it.ID)

	// Editing without touching the photo keeps the object.
	it, err = svc.Update(ctx, owner, it.ID, owner, med("Loratadina"), nil)
	require.NoError(t, err)
	kept, _ := rowOf(t, it.ID)
	require.Equal(t, *first, *kept)
	require.False(t, isQueued(t, *first))

	// Replacing queues the old object and points to the new one.
	other := b64(append(jpeg, 9))
	it, err = svc.Update(ctx, owner, it.ID, owner, med("Loratadina"), &other)
	require.NoError(t, err)
	second, _ := rowOf(t, it.ID)
	require.NotEqual(t, *first, *second)
	require.True(t, isQueued(t, *first), "the replaced object is queued in the same transaction")
	got, err := svc.Photo(ctx, owner, it.ID)
	require.NoError(t, err)
	require.Equal(t, append(jpeg, 9), got)

	// Removing queues the current one and the item has no photo.
	empty := ""
	it, err = svc.Update(ctx, owner, it.ID, owner, med("Loratadina"), &empty)
	require.NoError(t, err)
	require.False(t, it.HasPhoto)
	require.True(t, isQueued(t, *second))
	none, bytes := rowOf(t, it.ID)
	require.Nil(t, none)
	require.Nil(t, bytes)
	_ = store
}

func TestBucket_DeletingAnItemQueuesItsObject(t *testing.T) {
	svc, _, owner := bucketService(t)
	ctx := context.Background()
	it, err := svc.Create(ctx, owner, owner, med("Loratadina"), b64(jpeg))
	require.NoError(t, err)
	object, _ := rowOf(t, it.ID)

	require.NoError(t, svc.Delete(ctx, owner, it.ID))
	require.True(t, isQueued(t, *object))
	require.ErrorIs(t, svc.Delete(ctx, owner, it.ID), cabinet.ErrItemNotFound)
	require.ErrorIs(t, svc.Delete(ctx, owner, uuid.New()), cabinet.ErrItemNotFound)
}

func TestBucket_APhotoThatStayedInTheDatabaseIsStillServedAndCanBeReplaced(t *testing.T) {
	svc, _, owner := bucketService(t)
	pool := testPool(t)
	ctx := context.Background()
	legacy := cabinet.NewService(cabinet.NewRepository(pool))
	it, err := legacy.Create(ctx, owner, owner, med("Vieja"), b64(jpeg))
	require.NoError(t, err)

	got, err := svc.Photo(ctx, owner, it.ID)
	require.NoError(t, err)
	require.Equal(t, jpeg, got, "read from the bytea while the move is pending")

	other := b64(append(jpeg, 7))
	_, err = svc.Update(ctx, owner, it.ID, owner, med("Vieja"), &other)
	require.NoError(t, err)
	object, bytes := rowOf(t, it.ID)
	require.NotNil(t, object, "the replacement goes to the bucket")
	require.Nil(t, bytes)
}
