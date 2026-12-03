package migrate

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

// logRecorder collects what Up says, safe for concurrent use.
type logRecorder struct {
	mu    sync.Mutex
	lines []string
}

func (l *logRecorder) Printf(format string, args ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.lines = append(l.lines, fmt.Sprintf(format, args...))
}

func (l *logRecorder) text() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return strings.Join(l.lines, "\n")
}

func upOptions(rec *logRecorder) Options {
	return Options{LockTimeout: time.Minute, Log: rec.Printf, lockPoll: 20 * time.Millisecond}
}

func countRows(t *testing.T, pool *pgxpool.Pool, where string) int {
	t.Helper()
	var n int
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT count(*) FROM schema_migrations `+where).Scan(&n))
	return n
}

// realCount is how many migrations the binary carries: a new migration must not break these tests.
func realCount(t *testing.T) int {
	t.Helper()
	got, err := Load(migrations.FS)
	require.NoError(t, err)
	return len(got)
}

func TestUp_EmptyDatabaseAppliesAllAndASecondRunAppliesNothing(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	rec := &logRecorder{}

	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(rec)))
	require.Equal(t, realCount(t), countRows(t, pool, `WHERE how = 'executed'`))
	require.True(t, tableExists(t, pool, "accounts"))
	require.Contains(t, rec.text(), "aplicada 0001_create_catalog_tables")
	require.Contains(t, rec.text(), fmt.Sprintf("al día (%d)", realCount(t)))

	second := &logRecorder{}
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(second)))
	require.NotContains(t, second.text(), "aplicada")
	require.Contains(t, second.text(), fmt.Sprintf("al día (%d)", realCount(t)))
}

func TestUp_AppliesOnlyWhatIsNew(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	two := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int);", "0002_b.sql": "CREATE TABLE b (id int);"})
	require.NoError(t, Up(ctx, pool, two, upOptions(&logRecorder{})))

	three := files(map[string]string{
		"0001_a.sql": "CREATE TABLE a (id int);", "0002_b.sql": "CREATE TABLE b (id int);", "0003_c.sql": "CREATE TABLE c (id int);",
	})
	rec := &logRecorder{}
	require.NoError(t, Up(ctx, pool, three, upOptions(rec)))
	require.Contains(t, rec.text(), "aplicada 0003_c")
	require.NotContains(t, rec.text(), "0001_a")
	require.NotContains(t, rec.text(), "0002_b")
	require.True(t, tableExists(t, pool, "c"))
	require.Equal(t, 3, countRows(t, pool, ""))
}

func TestUp_TwentyConcurrentCopiesApplyEachVersionOnce(t *testing.T) {
	_, dsn := newTestDB(t)
	ctx := context.Background()

	const copies = 20
	errs := make(chan error, copies)
	var wg sync.WaitGroup
	for i := 0; i < copies; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			pool, err := pgxpool.New(ctx, dsn)
			if err != nil {
				errs <- err
				return
			}
			defer pool.Close()
			errs <- Up(ctx, pool, migrations.FS, upOptions(&logRecorder{}))
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		require.NoError(t, err)
	}

	pool, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	defer pool.Close()
	require.Equal(t, realCount(t), countRows(t, pool, `WHERE how = 'executed'`))
	var distinct int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(DISTINCT version) FROM schema_migrations`).Scan(&distinct))
	require.Equal(t, realCount(t), distinct)
}

func TestUp_ARegisteredVersionTheCodeDoesNotKnowOnlyGetsLogged(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	one := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int);"})
	require.NoError(t, Up(ctx, pool, one, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `INSERT INTO schema_migrations (version, name, checksum, how) VALUES (45, 'future', 'x', 'executed')`)
	require.NoError(t, err)

	rec := &logRecorder{}
	require.NoError(t, Up(ctx, pool, one, upOptions(rec)))
	require.Contains(t, rec.text(), "0045")
	require.Contains(t, rec.text(), "no conoce")
}

func TestUp_WithTheDatabaseUpToDateTakesUnderASecond(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))

	start := time.Now()
	require.NoError(t, Up(ctx, pool, migrations.FS, Options{LockTimeout: time.Minute}))
	require.Less(t, time.Since(start), time.Second)
}

func TestUp_InvalidSourceIsAnError(t *testing.T) {
	pool, _ := newTestDB(t)
	err := Up(context.Background(), pool, files(map[string]string{"bad.sql": "x"}), Options{LockTimeout: time.Second})
	require.Error(t, err)
}

// schemaSignature lists what the schema is made of, without the registry: columns, constraints, indexes, functions
// and triggers, in a fixed order.
func schemaSignature(t *testing.T, pool *pgxpool.Pool) []string {
	t.Helper()
	queries := []string{
		`SELECT 'col ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '')
		   FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> 'schema_migrations'`,
		`SELECT 'con ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
		   FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND conrelid::regclass::text <> 'schema_migrations'`,
		`SELECT 'idx ' || indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
		`SELECT 'fn ' || proname || ' ' || prosrc FROM pg_proc WHERE pronamespace = 'public'::regnamespace`,
		`SELECT 'trg ' || pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE NOT tgisinternal`,
	}
	var out []string
	for _, q := range queries {
		rows, err := pool.Query(context.Background(), q)
		require.NoError(t, err)
		for rows.Next() {
			var s string
			require.NoError(t, rows.Scan(&s))
			out = append(out, s)
		}
		require.NoError(t, rows.Err())
		rows.Close()
	}
	sort.Strings(out)
	return out
}

// TestUp_BuildsTheSameSchemaAsRunningEveryFileWholeLikePsql pins migration 0032 (the only one with BEGIN/COMMIT and a $$
// body): removing its transaction lines must not change what it builds.
func TestUp_BuildsTheSameSchemaAsRunningEveryFileWholeLikePsql(t *testing.T) {
	ctx := context.Background()
	viaUp, _ := newTestDB(t)
	require.NoError(t, Up(ctx, viaUp, migrations.FS, upOptions(&logRecorder{})))

	viaFiles, _ := newTestDB(t)
	migs, err := Load(migrations.FS)
	require.NoError(t, err)
	conn, err := viaFiles.Acquire(ctx)
	require.NoError(t, err)
	defer conn.Release()
	for _, m := range migs {
		_, err := conn.Conn().PgConn().Exec(ctx, m.SQL).ReadAll()
		require.NoError(t, err, m.Label())
	}

	want, got := schemaSignature(t, viaFiles), schemaSignature(t, viaUp)
	require.NotEmpty(t, want)
	require.Equal(t, want, got)
}

func TestUp_ABrokenMigrationKeepsTheEarlierOnesAndCanBeFixed(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	good := "CREATE TABLE a (id int);"
	broken := files(map[string]string{"0001_a.sql": good, "0002_b.sql": "CREATE TABLE b (id int);\nSELECT * FROM missing;"})

	err := Up(ctx, pool, broken, upOptions(&logRecorder{}))
	var me *MigrationError
	require.ErrorAs(t, err, &me)
	require.Equal(t, 2, me.Version)
	require.Equal(t, 1, countRows(t, pool, ""))
	require.True(t, tableExists(t, pool, "a"))
	require.False(t, tableExists(t, pool, "b"))

	fixed := files(map[string]string{"0001_a.sql": good, "0002_b.sql": "CREATE TABLE b (id int);"})
	require.NoError(t, Up(ctx, pool, fixed, upOptions(&logRecorder{})))
	require.True(t, tableExists(t, pool, "b"))
}

func TestUp_GivesUpWithErrLockTimeoutWhenAnotherCopyKeepsTheLock(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	holder, err := pool.Acquire(ctx)
	require.NoError(t, err)
	defer holder.Release()
	release, err := acquireLock(ctx, holder.Conn(), time.Second, 10*time.Millisecond)
	require.NoError(t, err)
	defer release()

	err = Up(ctx, pool, files(map[string]string{"0001_a.sql": "SELECT 1;"}), Options{LockTimeout: 150 * time.Millisecond, lockPoll: 10 * time.Millisecond})
	require.ErrorIs(t, err, ErrLockTimeout)
}

func TestUp_AManualMigrationStopsTheRunBeforeIt(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	fsys := manualFS()
	err := Up(ctx, pool, fsys, upOptions(&logRecorder{}))
	require.ErrorIs(t, err, ErrManualPending)
	var me *ManualPendingError
	require.ErrorAs(t, err, &me)
	require.Equal(t, 2, me.Version)
	require.Equal(t, "b", me.Name)
	require.True(t, tableExists(t, pool, "a"))
	require.False(t, tableExists(t, pool, "b"))
	require.False(t, tableExists(t, pool, "c"), "nothing after the manual one is applied")
	require.Equal(t, 1, countRows(t, pool, ""))
}

func TestUp_IncludeManualAppliesItAndTheRest(t *testing.T) {
	pool, _ := newTestDB(t)
	opts := upOptions(&logRecorder{})
	opts.IncludeManual = true
	require.NoError(t, Up(context.Background(), pool, manualFS(), opts))
	require.True(t, tableExists(t, pool, "b"))
	require.True(t, tableExists(t, pool, "c"))
	require.Equal(t, 3, countRows(t, pool, ""))
}

func manualFS() fstest.MapFS {
	return files(map[string]string{
		"0001_a.sql": "CREATE TABLE a (id int);",
		"0002_b.sql": "-- peditrack:manual\nCREATE TABLE b (id int);",
		"0003_c.sql": "CREATE TABLE c (id int);",
	})
}
