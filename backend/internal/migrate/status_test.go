package migrate

import (
	"context"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

func stateOf(t *testing.T, r Report, version int) string {
	t.Helper()
	for _, l := range r.Lines {
		if l.Version == version {
			return l.State
		}
	}
	t.Fatalf("no line for version %d", version)
	return ""
}

func realPlus(extra map[string]string) fstest.MapFS {
	out := fstest.MapFS{}
	entries, _ := migrations.FS.ReadDir(".")
	for _, e := range entries {
		data, _ := migrations.FS.ReadFile(e.Name())
		out[e.Name()] = &fstest.MapFile{Data: data}
	}
	for n, c := range extra {
		out[n] = &fstest.MapFile{Data: []byte(c)}
	}
	return out
}

func TestStatus_ReportsEachState(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	two := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int);", "0002_b.sql": "CREATE TABLE b (id int);"})
	require.NoError(t, Up(ctx, pool, two, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `UPDATE schema_migrations SET how = 'baseline' WHERE version = 1`)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO schema_migrations (version, name, checksum, how) VALUES (9, 'future', 'x', 'executed')`)
	require.NoError(t, err)

	now := files(map[string]string{
		"0001_a.sql": "CREATE TABLE a (id int);",
		"0002_b.sql": "CREATE TABLE b (id int, edited int);",
		"0003_c.sql": "-- peditrack:manual\nDROP TABLE a;",
		"0004_d.sql": "CREATE TABLE d (id int);",
	})
	r, err := Status(ctx, pool, now)
	require.NoError(t, err)
	require.Equal(t, StateBaseline, stateOf(t, r, 1))
	require.Equal(t, StateChanged, stateOf(t, r, 2))
	require.Equal(t, StatePendingManual, stateOf(t, r, 3))
	require.Equal(t, StatePending, stateOf(t, r, 4))
	require.Equal(t, StateNewer, stateOf(t, r, 9))
	require.Equal(t, 2, r.Pending)
	require.True(t, r.HasProblem())
	require.False(t, r.Lines[0].AppliedAt.IsZero())
	var versions []int
	for _, l := range r.Lines {
		versions = append(versions, l.Version)
	}
	require.Equal(t, []int{1, 2, 3, 4, 9}, versions, "sorted, the newer one in its place")
	require.Equal(t, "future", r.Lines[4].Name)
}

func TestStatus_ExecutedAndNoProblem(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	one := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int);"})
	require.NoError(t, Up(ctx, pool, one, upOptions(&logRecorder{})))
	r, err := Status(ctx, pool, one)
	require.NoError(t, err)
	require.Equal(t, StateExecuted, stateOf(t, r, 1))
	require.Zero(t, r.Pending)
	require.False(t, r.HasProblem())
}

func TestStatus_NeverCreatesTheRegistry(t *testing.T) {
	pool, _ := newTestDB(t)
	r, err := Status(context.Background(), pool, files(map[string]string{"0001_a.sql": "SELECT 1;"}))
	require.NoError(t, err)
	require.Equal(t, StatePending, stateOf(t, r, 1))
	require.False(t, r.WouldBaseline)
	require.False(t, tableExists(t, pool, "schema_migrations"))
}

func TestStatus_DevWithoutRegistryWouldBeRecognized(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, devFS(), upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations`)
	require.NoError(t, err)

	withProbe := devFS()
	withProbe["0044_probe.sql"] = &fstest.MapFile{Data: []byte("CREATE TABLE probe (id int);")}
	r, err := Status(ctx, pool, withProbe)
	require.NoError(t, err)
	require.True(t, r.WouldBaseline)
	require.Empty(t, r.BaselineMissing)
	require.Equal(t, StateBaseline, stateOf(t, r, 29))
	require.Equal(t, StatePending, stateOf(t, r, 44))
	require.Equal(t, 1, r.Pending)
	require.False(t, r.HasProblem())
	require.False(t, tableExists(t, pool, "schema_migrations"), "status writes nothing")
}

func TestStatus_DevWithAnIncompleteBaselineListsWhatIsMissing(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations; DROP TABLE child_device_links CASCADE`)
	require.NoError(t, err)

	r, err := Status(ctx, pool, migrations.FS)
	require.NoError(t, err)
	require.False(t, r.WouldBaseline)
	require.Len(t, r.BaselineMissing, 1)
	require.Contains(t, r.BaselineMissing[0], "0029")
	require.Contains(t, r.BaselineMissing[0], "child_device_links")
	require.True(t, r.HasProblem())
}

func TestStatus_InvalidSourceIsAnError(t *testing.T) {
	pool, _ := newTestDB(t)
	_, err := Status(context.Background(), pool, files(map[string]string{"bad.sql": "x"}))
	require.Error(t, err)
}

func TestStatus_DevWithoutRegistryNeedsTheFilesOfTheBaseline(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations`)
	require.NoError(t, err)

	_, err = Status(ctx, pool, files(map[string]string{"0001_a.sql": "SELECT 1;"}))
	require.ErrorContains(t, err, "0001 to 0043")
}
