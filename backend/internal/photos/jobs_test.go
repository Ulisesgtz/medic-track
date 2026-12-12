package photos_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

type reports struct {
	mu        sync.Mutex
	failures  []string
	recovered []string
}

func (r *reports) Report(kind, message string, _ *uuid.UUID) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.failures = append(r.failures, kind+": "+message)
}

func (r *reports) Recovered(kind string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.recovered = append(r.recovered, kind)
}

func (r *reports) snapshot() (failures, recovered []string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string{}, r.failures...), append([]string{}, r.recovered...)
}

func cleanQueue(t *testing.T, keys ...string) {
	t.Helper()
	pool := testPool(t)
	t.Cleanup(func() {
		for _, k := range keys {
			_, _ = pool.Exec(context.Background(), `DELETE FROM photo_object_deletions WHERE object_key = $1`, k)
		}
	})
}

// holdOthers locks, on a connection of its own, every due row of the queue that is not in keys until the test ends, so the
// Deleter (which works the whole queue) skips what other packages queued at the same time and leaves it as it was.
func holdOthers(t *testing.T, pool *pgxpool.Pool, keys ...string) {
	t.Helper()
	ctx := context.Background()
	conn, err := pgx.ConnectConfig(ctx, pool.Config().ConnConfig.Copy())
	require.NoError(t, err)
	tx, err := conn.Begin(ctx)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `SELECT 1 FROM photo_object_deletions WHERE due_at <= now() AND object_key <> ALL($1) FOR UPDATE SKIP LOCKED`, keys)
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = tx.Rollback(ctx)
		_ = conn.Close(ctx)
	})
}

func TestDeleter_RemovesTheObjectAndTheRow(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	store := objectstore.NewMemoryStore()
	key := "p/" + uuid.NewString()
	store.SetObject(key, []byte("sealed"))
	cleanQueue(t, key)
	require.NoError(t, photos.Enqueue(ctx, pool, key))
	holdOthers(t, pool, key)

	d := &photos.Deleter{Pool: pool, Store: store, Reporter: &reports{}}
	deleted, failed, err := d.Tick(ctx)
	require.NoError(t, err)
	require.GreaterOrEqual(t, deleted, 1)
	require.Equal(t, 0, failed)
	_, still := store.Bytes(key)
	require.False(t, still, "the object is gone from the bucket")
	_, queuedStill := queued(t, pool, key)
	require.False(t, queuedStill, "and from the queue")
}

func TestDeleter_AFailureStaysQueuedWithAGrowingWait(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	store := objectstore.NewMemoryStore()
	key := "p/" + uuid.NewString()
	store.SetObject(key, []byte("sealed"))
	cleanQueue(t, key)
	require.NoError(t, photos.Enqueue(ctx, pool, key))
	holdOthers(t, pool, key)

	store.FailDelete = errors.New("boom")
	d := &photos.Deleter{Pool: pool, Store: store, Reporter: &reports{}}
	_, failed, err := d.Tick(ctx)
	require.NoError(t, err)
	require.GreaterOrEqual(t, failed, 1)

	attempts, ok := queued(t, pool, key)
	require.True(t, ok, "it stays queued")
	require.Equal(t, 1, attempts)
	var wait time.Duration
	var due time.Time
	require.NoError(t, pool.QueryRow(ctx, `SELECT due_at FROM photo_object_deletions WHERE object_key = $1`, key).Scan(&due))
	wait = time.Until(due)
	require.Greater(t, wait, 5*time.Second, "it waits before the next try")

	// Not due yet: the next pass leaves it alone, and the object is still there.
	store.FailDelete = nil
	_, _, err = d.Tick(ctx)
	require.NoError(t, err)
	_, still := store.Bytes(key)
	require.True(t, still)

	// Due again: it goes.
	_, err = pool.Exec(ctx, `UPDATE photo_object_deletions SET due_at = now() WHERE object_key = $1`, key)
	require.NoError(t, err)
	_, _, err = d.Tick(ctx)
	require.NoError(t, err)
	_, still = store.Bytes(key)
	require.False(t, still)
}

func TestDeleter_RunReportsAFixedMessageAndRecovers(t *testing.T) {
	pool := testPool(t)
	ctx, cancel := context.WithCancel(context.Background())
	store := objectstore.NewMemoryStore()
	key := "p/" + uuid.NewString()
	store.SetObject(key, []byte("sealed"))
	cleanQueue(t, key)
	require.NoError(t, photos.Enqueue(ctx, pool, key))
	holdOthers(t, pool, key)
	store.FailDelete = errors.New("secret-name " + key)
	rep := &reports{}
	d := &photos.Deleter{Pool: pool, Store: store, Reporter: rep}

	done := make(chan struct{})
	go func() { d.Run(ctx, 10*time.Millisecond); close(done) }()
	require.Eventually(t, func() bool { f, _ := rep.snapshot(); return len(f) > 0 }, 5*time.Second, 10*time.Millisecond)
	cancel()
	<-done

	failures, _ := rep.snapshot()
	require.Contains(t, failures[0], "delete: photo delete failed")
	for _, f := range failures {
		require.NotContains(t, f, key, "the name of an object never reaches error_logs")
		require.NotContains(t, f, "secret-name")
	}
}

func TestDeleter_RunRecoversOnACleanPass(t *testing.T) {
	pool := testPool(t)
	ctx, cancel := context.WithCancel(context.Background())
	holdOthers(t, pool)
	rep := &reports{}
	d := &photos.Deleter{Pool: pool, Store: objectstore.NewMemoryStore(), Reporter: rep}
	done := make(chan struct{})
	go func() { d.Run(ctx, 10*time.Millisecond); close(done) }()
	require.Eventually(t, func() bool { _, r := rep.snapshot(); return len(r) > 0 }, 5*time.Second, 10*time.Millisecond)
	cancel()
	<-done
}

func TestDeleter_ClosedDatabaseIsAnErrorWithAFixedMessage(t *testing.T) {
	pool := testPool(t)
	pool.Close()
	d := &photos.Deleter{Pool: pool, Store: objectstore.NewMemoryStore(), Reporter: &reports{}}
	_, _, err := d.Tick(context.Background())
	require.Error(t, err)
}

func TestSweeper_QueuesOnlyOldObjectsNobodyNames(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	f := newFixture(t, pool)
	store := objectstore.NewMemoryStore()
	svc := photos.NewService(store, pool, []*age.X25519Identity{newKey(t)})

	// An object a consultation names (old) must stay; an unnamed old one goes; an unnamed young one waits.
	named, err := svc.Save(ctx, jpeg(1))
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `
		INSERT INTO consultations (child_id, account_id, doctor_name, consult_date, photo, photo_object, photo_size, photo_type)
		VALUES ($1, $2, 'Dra. Prueba', CURRENT_DATE, ''::bytea, $3, $4, $5)`, f.childID, f.accountID, named.Object, named.Size, named.Type)
	require.NoError(t, err)
	orphan, err := svc.Save(ctx, jpeg(2))
	require.NoError(t, err)
	young, err := svc.Save(ctx, jpeg(3))
	require.NoError(t, err)
	store.SetObject("other/not-a-photo", []byte("x"))
	old := time.Now().Add(-48 * time.Hour)
	store.SetModified(named.Object, old)
	store.SetModified(orphan.Object, old)
	store.SetModified("other/not-a-photo", old)
	cleanQueue(t, named.Object, orphan.Object, young.Object)

	s := &photos.Sweeper{Pool: pool, Store: store, Reporter: &reports{}}
	queuedNow, err := s.Sweep(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, queuedNow)

	_, ok := queued(t, pool, orphan.Object)
	require.True(t, ok, "the old unnamed object is queued")
	_, ok = queued(t, pool, named.Object)
	require.False(t, ok, "what a row names is never queued")
	_, ok = queued(t, pool, young.Object)
	require.False(t, ok, "an object younger than 24 h may belong to a running transaction")

	again, err := s.Sweep(ctx)
	require.NoError(t, err)
	require.Equal(t, 0, again, "running it twice queues nothing new")
}

func TestSweeper_ListFailureIsAnErrorAndRunReportsIt(t *testing.T) {
	pool := testPool(t)
	store := objectstore.NewMemoryStore()
	store.FailList = errors.New("boom")
	rep := &reports{}
	s := &photos.Sweeper{Pool: pool, Store: store, Reporter: rep}
	_, err := s.Sweep(context.Background())
	require.Error(t, err)

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { s.Run(ctx, time.Hour); close(done) }()
	require.Eventually(t, func() bool { f, _ := rep.snapshot(); return len(f) > 0 }, 5*time.Second, 10*time.Millisecond)
	cancel()
	<-done
	failures, _ := rep.snapshot()
	require.Equal(t, "sweep: photo sweep failed: listing the photo objects", failures[0])
}

func TestSweeper_RunRecovers(t *testing.T) {
	pool := testPool(t)
	rep := &reports{}
	s := &photos.Sweeper{Pool: pool, Store: objectstore.NewMemoryStore(), Reporter: rep}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { s.Run(ctx, time.Hour); close(done) }()
	require.Eventually(t, func() bool { _, r := rep.snapshot(); return len(r) > 0 }, 5*time.Second, 10*time.Millisecond)
	cancel()
	<-done
}

// Spec 103: the file of a document, waiting or attached, is named by a row, so the sweep never queues it.
func TestSweeper_NeverQueuesTheFileOfADocument(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	f := newFixture(t, pool)
	store := objectstore.NewMemoryStore()
	svc := photos.NewService(store, pool, []*age.X25519Identity{newKey(t)})

	waiting, err := svc.SaveFile(ctx, []byte("%PDF-1.7 a"), "pdf")
	require.NoError(t, err)
	attached, err := svc.SaveFile(ctx, []byte("%PDF-1.7 b"), "pdf")
	require.NoError(t, err)
	orphan, err := svc.SaveFile(ctx, []byte("%PDF-1.7 c"), "pdf")
	require.NoError(t, err)

	var docID uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `
		INSERT INTO documents (account_id, child_id, title, doc_type, study_date, created_by_account_id)
		VALUES ($1, $2, 'Estudio', 'other', CURRENT_DATE, $1) RETURNING id`, f.accountID, f.childID).Scan(&docID))
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM document_files WHERE account_id = $1`, f.accountID)
		_, _ = pool.Exec(ctx, `DELETE FROM documents WHERE account_id = $1`, f.accountID)
	})
	_, err = pool.Exec(ctx, `
		INSERT INTO document_files (document_id, account_id, child_id, uploaded_by_account_id, file_kind, original_name, photo_object, photo_size, sort_order)
		VALUES (NULL, $1, $2, $1, 'pdf', 'a.pdf', $3, $4, NULL), ($5, $1, $2, $1, 'pdf', 'b.pdf', $6, $7, 0)`,
		f.accountID, f.childID, waiting.Object, waiting.Size, docID, attached.Object, attached.Size)
	require.NoError(t, err)

	old := time.Now().Add(-48 * time.Hour)
	for _, r := range []photos.Ref{waiting, attached, orphan} {
		store.SetModified(r.Object, old)
	}
	cleanQueue(t, waiting.Object, attached.Object, orphan.Object)

	_, err = (&photos.Sweeper{Pool: pool, Store: store, Reporter: &reports{}}).Sweep(ctx)
	require.NoError(t, err)
	_, ok := queued(t, pool, waiting.Object)
	require.False(t, ok, "a file waiting for its document is not an orphan")
	_, ok = queued(t, pool, attached.Object)
	require.False(t, ok, "an attached file is not an orphan")
	_, ok = queued(t, pool, orphan.Object)
	require.True(t, ok, "an old object no row names is queued")
}
