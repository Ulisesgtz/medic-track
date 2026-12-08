package backup

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

// specs/084: the copy of the photos bucket to the backups bucket and its restoration.

type fakeCopies struct {
	known  map[string]PhotoCopy
	inUse  []string
	failOn string // an operation name that fails: known, copied, missing, forget, inuse
}

func newFakeCopies() *fakeCopies { return &fakeCopies{known: map[string]PhotoCopy{}} }

var errFake = errors.New("fake failure")

func (f *fakeCopies) Known(context.Context) (map[string]PhotoCopy, error) {
	if f.failOn == "known" {
		return nil, errFake
	}
	out := map[string]PhotoCopy{}
	for k, v := range f.known {
		out[k] = v
	}
	return out, nil
}

func (f *fakeCopies) MarkCopied(_ context.Context, key string, at time.Time) error {
	if f.failOn == "copied" {
		return errFake
	}
	f.known[key] = PhotoCopy{CopiedAt: at}
	return nil
}

func (f *fakeCopies) MarkRecopied(_ context.Context, key string, at time.Time) error {
	if f.failOn == "recopied" {
		return errFake
	}
	c := f.known[key]
	c.CopiedAt = at
	f.known[key] = c
	return nil
}

func (f *fakeCopies) MarkMissing(_ context.Context, key string, at time.Time) error {
	if f.failOn == "missing" {
		return errFake
	}
	c := f.known[key]
	c.MissingSince = &at
	f.known[key] = c
	return nil
}

func (f *fakeCopies) Forget(_ context.Context, key string) error {
	if f.failOn == "forget" {
		return errFake
	}
	delete(f.known, key)
	return nil
}

func (f *fakeCopies) InUse(context.Context) ([]string, error) {
	if f.failOn == "inuse" {
		return nil, errFake
	}
	return f.inUse, nil
}

type photoWorld struct {
	source, dest *objectstore.MemoryStore
	copies       *fakeCopies
	rec          *recorder
	c            *PhotoCopier
	now          time.Time
}

func newPhotoWorld() *photoWorld {
	w := &photoWorld{
		source: objectstore.NewMemoryStore(), dest: objectstore.NewMemoryStore(), copies: newFakeCopies(), rec: &recorder{},
		now: time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC),
	}
	w.c = &PhotoCopier{Env: "dev", Source: w.source, Dest: w.dest, Copies: w.copies, Reporter: NewReporter(w.rec), Now: func() time.Time { return w.now }}
	return w
}

func TestCopyPhotos_CopiesWhatIsNewAsItIsAndOnlyOnce(t *testing.T) {
	w := newPhotoWorld()
	ctx := context.Background()
	w.source.SetObject("p/aaa", []byte("age-encrypted-a"))
	w.source.SetObject("p/bbb", []byte("age-encrypted-b"))
	w.source.SetObject("other/ignored", []byte("x"))

	res, err := w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{Copied: 2}, res)
	got, ok := w.dest.Bytes("photos/dev/p/aaa")
	require.True(t, ok)
	require.Equal(t, "age-encrypted-a", string(got), "copied as it is: no decrypting")
	_, ok = w.dest.Bytes("photos/dev/other/ignored")
	require.False(t, ok, "only what is under p/")
	require.Contains(t, w.copies.known, "p/aaa")

	res, err = w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{}, res, "running it again copies nothing")
}

func TestCopyPhotos_ADeletedPhotoKeepsItsCopyFor183Days(t *testing.T) {
	w := newPhotoWorld()
	ctx := context.Background()
	w.source.SetObject("p/aaa", []byte("a"))
	_, err := w.c.CopyPhotos(ctx)
	require.NoError(t, err)

	require.NoError(t, w.source.Delete(ctx, "p/aaa"))
	res, err := w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{Missing: 1}, res)
	require.NotNil(t, w.copies.known["p/aaa"].MissingSince)
	_, ok := w.dest.Bytes("photos/dev/p/aaa")
	require.True(t, ok, "the copy stays")

	w.now = w.now.Add(183 * 24 * time.Hour)
	res, err = w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{}, res, "on the 183rd day it is still kept")
	_, ok = w.dest.Bytes("photos/dev/p/aaa")
	require.True(t, ok)

	w.now = w.now.Add(25 * time.Hour)
	res, err = w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{Deleted: 1}, res)
	_, ok = w.dest.Bytes("photos/dev/p/aaa")
	require.False(t, ok, "past 183 days the copy goes")
	require.NotContains(t, w.copies.known, "p/aaa")
}

func TestCopyPhotos_APhotoThatComesBackIsNotMissingAnymore(t *testing.T) {
	w := newPhotoWorld()
	ctx := context.Background()
	w.source.SetObject("p/aaa", []byte("a"))
	_, _ = w.c.CopyPhotos(ctx)
	_ = w.source.Delete(ctx, "p/aaa")
	_, _ = w.c.CopyPhotos(ctx)
	w.source.SetObject("p/aaa", []byte("a"))

	res, err := w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{}, res)
	require.Nil(t, w.copies.known["p/aaa"].MissingSince)
}

func TestCopyPhotos_AFailedListingMarksNothingAsMissing(t *testing.T) {
	w := newPhotoWorld()
	ctx := context.Background()
	w.source.SetObject("p/aaa", []byte("a"))
	_, _ = w.c.CopyPhotos(ctx)

	w.source.FailList = errors.New("boom")
	_, err := w.c.CopyPhotos(ctx)
	require.Error(t, err)
	require.Nil(t, w.copies.known["p/aaa"].MissingSince, "a failed listing is not an empty bucket")
	require.Equal(t, []string{FailPhotos.Message()}, w.rec.messages(), "one fixed message, never the storage's own text")
}

func TestCopyPhotos_OneFailureDoesNotStopTheRestAndIsRetried(t *testing.T) {
	w := newPhotoWorld()
	ctx := context.Background()
	w.source.SetObject("p/aaa", []byte("a"))
	w.source.SetObject("p/bbb", []byte("b"))
	w.dest.FailPut = errors.New("boom")

	res, err := w.c.CopyPhotos(ctx)
	require.Error(t, err)
	require.Equal(t, PhotoResult{Failed: 2}, res)
	require.Empty(t, w.copies.known, "nothing is recorded as copied that was not")

	w.dest.FailPut = nil
	res, err = w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{Copied: 2}, res, "the next day it tries again")
}

func TestCopyPhotos_EveryStepThatFailsIsOneFixedReport(t *testing.T) {
	for _, step := range []string{"known", "copied", "missing", "forget"} {
		t.Run(step, func(t *testing.T) {
			w := newPhotoWorld()
			ctx := context.Background()
			old := w.now.Add(-200 * 24 * time.Hour)
			w.source.SetObject("p/new", []byte("n"))
			w.copies.known["p/gone"] = PhotoCopy{CopiedAt: old, MissingSince: &old}
			w.copies.known["p/lost"] = PhotoCopy{CopiedAt: old}
			w.dest.SetObject("photos/dev/p/gone", []byte("g"))
			w.copies.failOn = step

			_, err := w.c.CopyPhotos(ctx)
			require.Error(t, err)
			require.Equal(t, []string{FailPhotos.Message()}, w.rec.messages())
		})
	}
}

func TestCopyPhotos_ADeleteThatFailsKeepsTheRow(t *testing.T) {
	w := newPhotoWorld()
	old := w.now.Add(-200 * 24 * time.Hour)
	w.copies.known["p/gone"] = PhotoCopy{CopiedAt: old, MissingSince: &old}
	w.dest.SetObject("photos/dev/p/gone", []byte("g"))
	w.dest.FailDelete = errors.New("boom")
	res, err := w.c.CopyPhotos(context.Background())
	require.Error(t, err)
	require.Equal(t, 1, res.Failed)
	require.Contains(t, w.copies.known, "p/gone", "the row stays while the copy does")
}

func TestApplyRetention_NeverTouchesThePhotoCopies(t *testing.T) {
	for _, env := range []string{"dev", "photos"} {
		h := newHarness(t)
		h.svc.Env = env
		ctx := context.Background()
		for i := 0; i < 20; i++ {
			key := ObjectKey(env, time.Date(2026, 11, 16, 9, 0, 0, 0, time.UTC).AddDate(0, 0, -i))
			h.store.SetObject(key, []byte("x"))
			h.runs.record(env, key)
		}
		h.store.SetObject("photos/dev/p/aaa", []byte("sealed"))
		h.store.SetObject("photos/photos/p/bbb", []byte("sealed"))

		removed, err := h.svc.ApplyRetention(ctx)
		require.NoError(t, err)
		require.Greater(t, removed, 0, env)
		_, ok := h.store.Bytes("photos/dev/p/aaa")
		require.True(t, ok, env+": a photo copy is never a candidate of the retention of the dumps")
		_, ok = h.store.Bytes("photos/photos/p/bbb")
		require.True(t, ok, env)
	}
}

func TestRestorePhotos_PutsBackWhatTheDatabaseNamesAndTheBucketLacks(t *testing.T) {
	ctx := context.Background()
	photosBucket, backups := objectstore.NewMemoryStore(), objectstore.NewMemoryStore()
	copies := newFakeCopies()
	copies.inUse = []string{"p/here", "p/lost", "p/nocopy"}
	photosBucket.SetObject("p/here", []byte("sealed-here"))
	backups.SetObject("photos/dev/p/lost", []byte("sealed-lost"))
	r := &PhotoRestorer{Env: "dev", Photos: photosBucket, Backup: backups, Copies: copies}

	dry, err := r.Restore(ctx, false)
	require.NoError(t, err)
	require.Equal(t, RestoreResult{InUse: 3, Present: 1, Restored: 1, NoCopy: 1}, dry)
	_, ok := photosBucket.Bytes("p/lost")
	require.False(t, ok, "without applying nothing is copied")

	done, err := r.Restore(ctx, true)
	require.NoError(t, err)
	require.Equal(t, RestoreResult{InUse: 3, Present: 1, Restored: 1, NoCopy: 1}, done)
	got, ok := photosBucket.Bytes("p/lost")
	require.True(t, ok)
	require.Equal(t, "sealed-lost", string(got))

	again, err := r.Restore(ctx, true)
	require.NoError(t, err)
	require.Equal(t, RestoreResult{InUse: 3, Present: 2, NoCopy: 1}, again, "running it again changes nothing")
}

func TestRestorePhotos_FailuresAreCounted(t *testing.T) {
	ctx := context.Background()
	copies := newFakeCopies()
	copies.failOn = "inuse"
	r := &PhotoRestorer{Env: "dev", Photos: objectstore.NewMemoryStore(), Backup: objectstore.NewMemoryStore(), Copies: copies}
	_, err := r.Restore(ctx, true)
	require.Error(t, err)

	copies.failOn = ""
	copies.inUse = []string{"p/a"}
	photosBucket, backups := objectstore.NewMemoryStore(), objectstore.NewMemoryStore()
	backups.SetObject("photos/dev/p/a", []byte("s"))
	photosBucket.FailStat = errors.New("boom")
	res, err := (&PhotoRestorer{Env: "dev", Photos: photosBucket, Backup: backups, Copies: copies}).Restore(ctx, true)
	require.NoError(t, err)
	require.Equal(t, 1, res.Failed)

	photosBucket.FailStat = nil
	backups.FailStat = errors.New("boom")
	res, _ = (&PhotoRestorer{Env: "dev", Photos: photosBucket, Backup: backups, Copies: copies}).Restore(ctx, true)
	require.Equal(t, 1, res.Failed)

	backups.FailStat = nil
	photosBucket.FailPut = errors.New("boom")
	res, _ = (&PhotoRestorer{Env: "dev", Photos: photosBucket, Backup: backups, Copies: copies}).Restore(ctx, true)
	require.Equal(t, 1, res.Failed)

	cctx, cancel := context.WithCancel(ctx)
	cancel()
	_, err = (&PhotoRestorer{Env: "dev", Photos: objectstore.NewMemoryStore(), Backup: backups, Copies: copies}).Restore(cctx, true)
	require.ErrorIs(t, err, context.Canceled)
}

func TestLoadPhotosConfig(t *testing.T) {
	env := func(m map[string]string) func(string) string { return func(k string) string { return m[k] } }
	cfg, note := LoadPhotosConfig(env(map[string]string{
		"PHOTOS_SOURCE_BUCKET": "peditrack-photos-dev", "PHOTOS_READ_ACCESS_KEY_ID": "AK", "PHOTOS_READ_SECRET_ACCESS_KEY": "SK",
	}))
	require.True(t, cfg.Available())
	require.Empty(t, note)

	cfg, note = LoadPhotosConfig(env(map[string]string{"PHOTOS_SOURCE_BUCKET": "b", "PHOTOS_READ_ACCESS_KEY_ID": "AK"}))
	require.False(t, cfg.Available())
	require.Contains(t, note, "PHOTOS_READ_SECRET_ACCESS_KEY")
	require.NotContains(t, note, "AK")

	_, note = LoadPhotosConfig(env(nil))
	require.Contains(t, note, "fotos sin copia: falta")
}

func TestPhotoRepository_RemembersCopiesAndMissingOnes(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	repo := NewPhotoRepository(pool)
	key := "p/test-backup-" + t.Name()
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM photo_backup_copies WHERE object_key = $1`, key)
	})
	at := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)

	require.NoError(t, repo.MarkCopied(ctx, key, at))
	known, err := repo.Known(ctx)
	require.NoError(t, err)
	require.True(t, known[key].CopiedAt.Equal(at))
	require.Nil(t, known[key].MissingSince)

	require.NoError(t, repo.MarkMissing(ctx, key, at.Add(time.Hour)))
	require.NoError(t, repo.MarkMissing(ctx, key, at.Add(48*time.Hour)), "the first time it was missing is kept")
	known, _ = repo.Known(ctx)
	require.True(t, known[key].MissingSince.Equal(at.Add(time.Hour)))

	require.NoError(t, repo.MarkCopied(ctx, key, at.Add(72*time.Hour)))
	known, _ = repo.Known(ctx)
	require.Nil(t, known[key].MissingSince, "it came back")
	require.True(t, known[key].CopiedAt.Equal(at), "and the copy date stays")

	require.NoError(t, repo.Forget(ctx, key))
	known, _ = repo.Known(ctx)
	require.NotContains(t, known, key)
}

func TestPhotoRepository_InUseListsTheObjectsTheDatabaseNames(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	f := newPhotoFixture(t, pool)
	names := []string{"p/test-use-" + t.Name() + "-1", "p/test-use-" + t.Name() + "-2", "p/test-use-" + t.Name() + "-3", "p/test-use-" + t.Name() + "-4"}
	_, err := pool.Exec(ctx, `INSERT INTO consultations (child_id, account_id, doctor_name, consult_date, photo, photo_object, photo_size, photo_type)
		VALUES ($1, $2, 'Dra.', CURRENT_DATE, ''::bytea, $3, 1, 'jpeg')`, f.child, f.account, names[0])
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO vaccine_card_photos (child_id, account_id, photo, photo_object, photo_size, photo_type)
		VALUES ($1, $2, ''::bytea, $3, 1, 'jpeg')`, f.child, f.account, names[1])
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO medicine_cabinet_items (account_id, name, quantity, unit, expires_year, expires_month, photo_object, photo_size, photo_type)
		VALUES ($1, 'Paracetamol', 1, 'box', 2027, 3, $2, 1, 'jpeg')`, f.account, names[2])
	require.NoError(t, err)

	// a file of a document (specs/103), here one still waiting for its document: its object is in the bucket too
	_, err = pool.Exec(ctx, `INSERT INTO document_files (account_id, child_id, uploaded_by_account_id, file_kind, original_name, photo_object, photo_size)
		VALUES ($1, $2, $1, 'pdf', 'a.pdf', $3, 1)`, f.account, f.child, names[3])
	require.NoError(t, err)

	inUse, err := NewPhotoRepository(pool).InUse(ctx)
	require.NoError(t, err)
	for _, n := range names {
		require.Contains(t, inUse, n)
	}
}

type photoFixture struct{ account, child uuid.UUID }

func newPhotoFixture(t *testing.T, pool *pgxpool.Pool) photoFixture {
	t.Helper()
	acc := &account.Account{
		FirstName: "Ana", LastName: "Respaldo", Plan: account.PlanPaid,
		Email:    "backupphotos." + uuid.NewString() + "@example.com",
		Children: []account.Child{{FirstName: "Hijo", LastName: "Respaldo", BirthDate: time.Now().AddDate(-3, 0, 0)}},
	}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM document_files WHERE account_id = $1`, `DELETE FROM consultations WHERE account_id = $1`, `DELETE FROM vaccine_card_photos WHERE account_id = $1`,
			`DELETE FROM medicine_cabinet_items WHERE account_id = $1`, `DELETE FROM children WHERE account_id = $1`, `DELETE FROM accounts WHERE id = $1`,
		} {
			_, _ = pool.Exec(context.Background(), q, acc.ID)
		}
	})
	return photoFixture{account: acc.ID, child: acc.Children[0].ID}
}

func TestCopyPhotos_RecopyOverwritesLiveCopiesKeepingTheirRows(t *testing.T) {
	w := newPhotoWorld()
	ctx := context.Background()
	w.source.SetObject("p/aaa", []byte("old-key"))
	w.source.SetObject("p/bbb", []byte("old-key-b"))
	_, err := w.c.CopyPhotos(ctx)
	require.NoError(t, err)

	// p/aaa is re-encrypted with the new key; p/bbb is deleted before the recopy runs.
	w.source.SetObject("p/aaa", []byte("new-key"))
	require.NoError(t, w.source.Delete(ctx, "p/bbb"))
	w.now = w.now.Add(24 * time.Hour)
	w.c.RecopyBefore = w.now

	res, err := w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{Recopied: 1, Missing: 1}, res)
	got, _ := w.dest.Bytes("photos/dev/p/aaa")
	require.Equal(t, "new-key", string(got))
	require.True(t, w.copies.known["p/aaa"].CopiedAt.Equal(w.now))
	require.Contains(t, w.copies.known, "p/bbb", "its row is kept: its copy still expires")
	require.NotNil(t, w.copies.known["p/bbb"].MissingSince)

	res, err = w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, PhotoResult{}, res, "what was recopied is not recopied again")
}

func TestCopyPhotos_RecopyFailureKeepsTheRowAndIsRetried(t *testing.T) {
	w := newPhotoWorld()
	ctx := context.Background()
	w.source.SetObject("p/aaa", []byte("old"))
	_, err := w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	w.now = w.now.Add(time.Hour)
	w.c.RecopyBefore = w.now
	w.copies.failOn = "recopied"
	res, err := w.c.CopyPhotos(ctx)
	require.Error(t, err)
	require.Equal(t, 1, res.Failed)
	require.Contains(t, w.copies.known, "p/aaa")
	w.copies.failOn = ""
	res, err = w.c.CopyPhotos(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, res.Recopied)
}

func TestPhotoRepository_MarkRecopiedMovesTheCopyDate(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	repo := NewPhotoRepository(pool)
	key := "p/test-backup-" + t.Name()
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM photo_backup_copies WHERE object_key = $1`, key)
	})
	at := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	require.NoError(t, repo.MarkCopied(ctx, key, at))
	require.NoError(t, repo.MarkRecopied(ctx, key, at.Add(time.Hour)))
	known, err := repo.Known(ctx)
	require.NoError(t, err)
	require.True(t, known[key].CopiedAt.Equal(at.Add(time.Hour)))
}
