package photos_test

import (
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"testing"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// Every test here is limited to the account it made: the database is shared and a run of the mover over all of it, with a
// store in memory, would take real photos out of it.

type moveWorld struct {
	pool                        *pgxpool.Pool
	f                           fixture
	store                       *objectstore.MemoryStore
	svc                         *photos.Service
	mover                       *photos.Mover
	consultation, card, cabinet uuid.UUID
	imgs                        map[string][]byte
}

func newMoveWorld(t *testing.T) *moveWorld {
	t.Helper()
	pool := testPool(t)
	f := newFixture(t, pool)
	store := objectstore.NewMemoryStore()
	svc := photos.NewService(store, pool, []*age.X25519Identity{newKey(t)})
	w := &moveWorld{pool: pool, f: f, store: store, svc: svc, imgs: map[string][]byte{
		"consultations": jpeg(1), "vaccine_card_photos": jpeg(2), "medicine_cabinet_items": jpeg(3),
	}}
	w.consultation = f.consultation(t, pool, w.imgs["consultations"])
	w.card = f.cardPhoto(t, pool, w.imgs["vaccine_card_photos"])
	w.cabinet = f.cabinetItem(t, pool, w.imgs["medicine_cabinet_items"])
	w.mover = &photos.Mover{Pool: pool, Svc: svc, Account: f.accountID}
	t.Cleanup(func() {
		keys, _ := store.List(context.Background(), "")
		for _, o := range keys {
			_, _ = pool.Exec(context.Background(), `DELETE FROM photo_object_deletions WHERE object_key = $1`, o.Key)
		}
	})
	return w
}

func (w *moveWorld) row(t *testing.T, table string, id uuid.UUID) (object *string, bytes *int) {
	t.Helper()
	require.NoError(t, w.pool.QueryRow(context.Background(),
		`SELECT photo_object, octet_length(photo) FROM `+table+` WHERE id = $1`, id).Scan(&object, &bytes))
	return
}

func TestMover_WithoutApplyingOnlyCounts(t *testing.T) {
	w := newMoveWorld(t)
	reps, err := w.mover.Count(context.Background())
	require.NoError(t, err)
	require.Equal(t, []photos.TableReport{
		{Table: "consultations", Pending: 1}, {Table: "vaccine_card_photos", Pending: 1}, {Table: "medicine_cabinet_items", Pending: 1},
	}, reps)
	obj, _ := w.row(t, "consultations", w.consultation)
	require.Nil(t, obj, "nothing moved")
}

func TestMover_MovesEveryPhotoVerifiedAndIsRepeatable(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()

	reps, err := w.mover.Migrate(ctx, 1)
	require.NoError(t, err)
	require.True(t, photos.Done(reps))
	for _, r := range reps {
		require.Equal(t, 1, r.Migrated, r.Table)
		require.Equal(t, 0, r.Pending, r.Table)
	}

	for table, id := range map[string]uuid.UUID{"consultations": w.consultation, "vaccine_card_photos": w.card, "medicine_cabinet_items": w.cabinet} {
		obj, bytes := w.row(t, table, id)
		require.NotNil(t, obj, table)
		if table == "medicine_cabinet_items" {
			require.Nil(t, bytes, "the cabinet's empty is NULL")
		} else {
			require.Equal(t, 0, *bytes, table)
		}
		plain, err := w.svc.Load(ctx, photos.Ref{Object: *obj, Size: len(w.imgs[table]), Type: "jpeg"})
		require.NoError(t, err)
		require.Equal(t, w.imgs[table], plain, table+": what is in the bucket is what was in the database")
	}

	again, err := w.mover.Migrate(ctx, 50)
	require.NoError(t, err)
	for _, r := range again {
		require.Equal(t, photos.TableReport{Table: r.Table}, r, "running it again finds nothing")
	}
}

// failingGet makes the check download fail: the photo must stay in the database.
type failingGet struct {
	*objectstore.MemoryStore
}

func (failingGet) Get(context.Context, string) (io.ReadCloser, error) { return nil, errors.New("blip") }

func TestMover_NeverEmptiesTheDatabaseWithoutAVerifiedCopy(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()
	broken := photos.NewService(failingGet{w.store}, w.pool, []*age.X25519Identity{newKey(t)})
	mover := &photos.Mover{Pool: w.pool, Svc: broken, Account: w.f.accountID}

	reps, err := mover.Migrate(ctx, 10)
	require.NoError(t, err)
	require.False(t, photos.Done(reps))
	for _, r := range reps {
		require.Equal(t, 1, r.Failed, r.Table)
		require.Equal(t, 1, r.Pending, r.Table)
	}
	obj, bytes := w.row(t, "consultations", w.consultation)
	require.Nil(t, obj)
	require.Equal(t, len(w.imgs["consultations"]), *bytes, "the bytes are untouched")
	// What was uploaded and not recorded is queued, not left behind.
	var queued int
	require.NoError(t, w.pool.QueryRow(ctx, `SELECT count(*) FROM photo_object_deletions WHERE created_at > now() - interval '1 minute'`).Scan(&queued))
	require.GreaterOrEqual(t, queued, 3)
}

func TestMover_StorageDownMovesNothing(t *testing.T) {
	w := newMoveWorld(t)
	w.store.SetDown(true)
	reps, err := w.mover.Migrate(context.Background(), 10)
	require.NoError(t, err)
	for _, r := range reps {
		require.Equal(t, 1, r.Failed, r.Table)
		require.Equal(t, 1, r.Pending, r.Table)
	}
}

func TestMover_BytesThatAreNoImageStayAndAreCounted(t *testing.T) {
	pool := testPool(t)
	f := newFixture(t, pool)
	f.consultation(t, pool, []byte("fake-jpeg-bytes"))
	store := objectstore.NewMemoryStore()
	svc := photos.NewService(store, pool, []*age.X25519Identity{newKey(t)})
	reps, err := (&photos.Mover{Pool: pool, Svc: svc, Account: f.accountID}).Migrate(context.Background(), 10)
	require.NoError(t, err)
	require.Equal(t, photos.TableReport{Table: "consultations", Failed: 1, Pending: 1}, reps[0])
	list, _ := store.List(context.Background(), "")
	require.Empty(t, list, "nothing was uploaded")
}

func TestMover_ARowEditedWhileItMovedIsLeftAndItsObjectQueued(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()
	// Another photo takes the place of the bytes between the upload and the update: the hash no longer matches.
	racing := &racingStore{MemoryStore: w.store, pool: w.pool, id: w.consultation}
	svc := photos.NewService(racing, w.pool, []*age.X25519Identity{newKey(t)})
	mover := &photos.Mover{Pool: w.pool, Svc: svc, Account: w.f.accountID}

	reps, err := mover.Migrate(ctx, 10)
	require.NoError(t, err)
	require.Equal(t, 1, reps[0].Changed)
	require.Equal(t, 1, reps[0].Pending, "the edited row is still in the database, to be seen by the next run")
	obj, _ := w.row(t, "consultations", w.consultation)
	require.Nil(t, obj)

	again, err := w.mover.Migrate(ctx, 10)
	require.NoError(t, err)
	require.Equal(t, 1, again[0].Migrated)
}

// racingStore edits the row the first time something is downloaded (the verification), as another request would.
type racingStore struct {
	*objectstore.MemoryStore
	pool *pgxpool.Pool
	id   uuid.UUID
	done bool
}

func (r *racingStore) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	if !r.done {
		r.done = true
		_, _ = r.pool.Exec(ctx, `UPDATE consultations SET photo = $2 WHERE id = $1`, r.id, jpeg(9))
	}
	return r.MemoryStore.Get(ctx, key)
}

func TestMover_AnInterruptedRunResumes(t *testing.T) {
	w := newMoveWorld(t)
	ctx, cancel := context.WithCancel(context.Background())
	interrupting := &cancelAfter{MemoryStore: w.store, cancel: cancel, after: 2}
	svc := photos.NewService(interrupting, w.pool, []*age.X25519Identity{newKey(t)})
	mover := &photos.Mover{Pool: w.pool, Svc: svc, Account: w.f.accountID}

	reps, err := mover.Migrate(ctx, 1)
	require.ErrorIs(t, err, context.Canceled)
	moved := 0
	for _, r := range reps {
		moved += r.Migrated
	}
	require.Less(t, moved, 3, "it stopped halfway")

	// Every photo is in one place or the other, never lost: the next run finishes.
	rest, err := w.mover.Migrate(context.Background(), 10)
	require.NoError(t, err)
	require.True(t, photos.Done(rest))
	for table, id := range map[string]uuid.UUID{"consultations": w.consultation, "vaccine_card_photos": w.card, "medicine_cabinet_items": w.cabinet} {
		obj, _ := w.row(t, table, id)
		require.NotNil(t, obj, table)
	}
}

// cancelAfter cancels the run after n uploads.
type cancelAfter struct {
	*objectstore.MemoryStore
	cancel func()
	after  int
	n      int
}

func (c *cancelAfter) Put(ctx context.Context, key string, r io.Reader, size int64, opts ...objectstore.PutOption) error {
	err := c.MemoryStore.Put(context.Background(), key, r, size, opts...)
	c.n++
	if c.n >= c.after {
		c.cancel()
	}
	return err
}

func TestMover_TheHashItChecksIsSHA256OfTheBytes(t *testing.T) {
	// A guard for the statement the mover relies on: the database's sha256 agrees with Go's.
	pool := testPool(t)
	img := jpeg(5)
	want := sha256.Sum256(img)
	var got []byte
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT sha256($1::bytea)`, img).Scan(&got))
	require.Equal(t, want[:], got)
}

func TestMover_ClosedDatabaseFailsWithAFixedMessage(t *testing.T) {
	pool := testPool(t)
	svc := photos.NewService(objectstore.NewMemoryStore(), pool, []*age.X25519Identity{newKey(t)})
	pool.Close()
	m := &photos.Mover{Pool: pool, Svc: svc}
	_, err := m.Count(context.Background())
	require.Error(t, err)
	_, err = m.Migrate(context.Background(), 5)
	require.Error(t, err)
	require.NotContains(t, err.Error(), "SELECT")
}

func TestRekeyer_BringsEveryObjectToTheFirstIdentity(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()
	old := newKey(t)
	// Move the photos under an old key, then add a new identity at the start.
	oldSvc := photos.NewService(w.store, w.pool, []*age.X25519Identity{old})
	_, err := (&photos.Mover{Pool: w.pool, Svc: oldSvc, Account: w.f.accountID}).Migrate(ctx, 10)
	require.NoError(t, err)

	fresh := newKey(t)
	rotated := photos.NewService(w.store, w.pool, []*age.X25519Identity{fresh, old})
	rk := &photos.Rekeyer{Pool: w.pool, Svc: rotated, Account: w.f.accountID}

	dry, err := rk.Run(ctx, false)
	require.NoError(t, err)
	for _, r := range dry[:3] {
		require.Equal(t, photos.RekeyReport{Table: r.Table, Total: 1, Rekeyed: 1}, r, "without applying it only counts")
	}
	onlyNew := photos.NewService(w.store, w.pool, []*age.X25519Identity{fresh})
	obj, _ := w.row(t, "consultations", w.consultation)
	_, err = onlyNew.Load(ctx, photos.Ref{Object: *obj, Size: len(w.imgs["consultations"]), Type: "jpeg"})
	require.Error(t, err, "nothing was re-encrypted yet")

	done, err := rk.Run(ctx, true)
	require.NoError(t, err)
	for _, r := range done[:3] {
		require.Equal(t, photos.RekeyReport{Table: r.Table, Total: 1, Rekeyed: 1}, r)
	}
	for table, id := range map[string]uuid.UUID{"consultations": w.consultation, "vaccine_card_photos": w.card, "medicine_cabinet_items": w.cabinet} {
		o, _ := w.row(t, table, id)
		plain, err := onlyNew.Load(ctx, photos.Ref{Object: *o, Size: len(w.imgs[table]), Type: "jpeg"})
		require.NoError(t, err, "the old identity can now be retired: "+table)
		require.Equal(t, w.imgs[table], plain)
	}

	again, err := rk.Run(ctx, true)
	require.NoError(t, err)
	for _, r := range again[:3] {
		require.Equal(t, photos.RekeyReport{Table: r.Table, Total: 1, Current: 1}, r, "running it again does nothing")
	}
}

func TestRekeyer_AnObjectNoIdentityOpensIsFailedNotTouched(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()
	_, err := w.mover.Migrate(ctx, 10)
	require.NoError(t, err)
	obj, _ := w.row(t, "consultations", w.consultation)
	before, _ := w.store.Bytes(*obj)

	stranger := photos.NewService(w.store, w.pool, []*age.X25519Identity{newKey(t)})
	reps, err := (&photos.Rekeyer{Pool: w.pool, Svc: stranger, Account: w.f.accountID}).Run(ctx, true)
	require.NoError(t, err)
	require.Equal(t, 1, reps[0].Failed)
	after, _ := w.store.Bytes(*obj)
	require.Equal(t, before, after, "an object that cannot be read is left exactly as it is")

	w.store.SetDown(true)
	reps, err = (&photos.Rekeyer{Pool: w.pool, Svc: stranger, Account: w.f.accountID}).Run(ctx, true)
	require.NoError(t, err)
	require.Equal(t, 1, reps[0].Failed)
}

func TestRekeyer_AWriteThatFailsKeepsTheOldObject(t *testing.T) {
	w := newMoveWorld(t)
	ctx := context.Background()
	old := newKey(t)
	_, err := (&photos.Mover{Pool: w.pool, Svc: photos.NewService(w.store, w.pool, []*age.X25519Identity{old}), Account: w.f.accountID}).Migrate(ctx, 10)
	require.NoError(t, err)
	obj, _ := w.row(t, "consultations", w.consultation)
	before, _ := w.store.Bytes(*obj)

	w.store.FailPut = errors.New("boom")
	rotated := photos.NewService(w.store, w.pool, []*age.X25519Identity{newKey(t), old})
	reps, err := (&photos.Rekeyer{Pool: w.pool, Svc: rotated, Account: w.f.accountID}).Run(ctx, true)
	require.NoError(t, err)
	require.Equal(t, 1, reps[0].Failed)
	after, _ := w.store.Bytes(*obj)
	require.Equal(t, before, after)
	w.store.FailPut = nil
	got, err := photos.NewService(w.store, w.pool, []*age.X25519Identity{old}).Load(ctx, photos.Ref{Object: *obj, Size: len(w.imgs["consultations"]), Type: "jpeg"})
	require.NoError(t, err)
	require.Equal(t, w.imgs["consultations"], got)
}
