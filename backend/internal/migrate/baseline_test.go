package migrate

import (
	"context"
	"fmt"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

// devFS is what DEV had when the applier was introduced: the migrations up to BaselineVersion, as they were then. Newer ones are
// applied on top of the baseline, so the tests that rebuild DEV's state start from this and not from every migration.
func devFS() fstest.MapFS {
	out := fstest.MapFS{}
	entries, _ := migrations.FS.ReadDir(".")
	for _, e := range entries {
		var version int
		if _, err := fmt.Sscanf(e.Name(), "%04d_", &version); err != nil || version > BaselineVersion {
			continue
		}
		data, _ := migrations.FS.ReadFile(e.Name())
		out[e.Name()] = &fstest.MapFile{Data: data}
	}
	return out
}

func TestBaselineObjects_HaveExactlyVersions1To43(t *testing.T) {
	require.Equal(t, 43, BaselineVersion)
	require.Len(t, baselineObjects, BaselineVersion)
	for i, o := range baselineObjects {
		require.Equal(t, i+1, o.Version, "one entry per version, in order")
		require.NotEmpty(t, o.Table)
		if o.Kind == kindColumn || o.Kind == kindIndex || o.Kind == kindConstraint {
			require.NotEmpty(t, o.Name, "version %d", o.Version)
		}
	}
}

func TestBaselineObjects_AllExistAfterApplyingThe43(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))

	conn, err := pool.Acquire(ctx)
	require.NoError(t, err)
	defer conn.Release()
	missing, err := missingBaselineObjects(ctx, conn.Conn())
	require.NoError(t, err)
	require.Empty(t, missing)
}

func TestBaselineObjects_ThePre0023ConstraintShapeDoesNotCountAsThe0023(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	migs, err := Load(migrations.FS)
	require.NoError(t, err)
	conn, err := pool.Acquire(ctx)
	require.NoError(t, err)
	defer conn.Release()
	for _, m := range migs[:22] { // up to 0022: its period_shape still mentions kind = 'supplement'
		_, err := conn.Conn().PgConn().Exec(ctx, executableSQL(m.SQL)).ReadAll()
		require.NoError(t, err, m.Label())
	}
	missing, err := missingBaselineObjects(ctx, conn.Conn())
	require.NoError(t, err)
	require.NotEmpty(t, missing)
	require.Equal(t, 23, missing[0].Version)
}

func TestUp_RecognizesTheBaselineWithoutRunningAnySQL(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, devFS(), upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations`)
	require.NoError(t, err)

	rec := &logRecorder{}
	require.NoError(t, Up(ctx, pool, devFS(), upOptions(rec)))
	require.Equal(t, 43, countRows(t, pool, `WHERE how = 'baseline'`))
	require.Equal(t, 43, countRows(t, pool, ``))
	require.Contains(t, rec.text(), "reconocidas 0001–0043")
	require.NotContains(t, rec.text(), "aplicada")

	migs, err := Load(devFS())
	require.NoError(t, err)
	for _, m := range migs {
		var sum, name string
		require.NoError(t, pool.QueryRow(ctx, `SELECT checksum, name FROM schema_migrations WHERE version = $1`, m.Version).Scan(&sum, &name))
		require.Equal(t, m.Checksum, sum, m.Label())
		require.Equal(t, m.Name, name)
	}
}

func TestUp_AfterTheBaselineAppliesWhatIsNew(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, devFS(), upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations`)
	require.NoError(t, err)

	extended := devFS()
	extended["0044_probe.sql"] = &fstest.MapFile{Data: []byte("CREATE TABLE probe (id int);")}

	rec := &logRecorder{}
	require.NoError(t, Up(ctx, pool, extended, upOptions(rec)))
	require.Contains(t, rec.text(), "reconocidas 0001–0043")
	require.Contains(t, rec.text(), "aplicada 0044_probe")
	require.True(t, tableExists(t, pool, "probe"))
	require.Equal(t, 43, countRows(t, pool, `WHERE how = 'baseline'`))
	require.Equal(t, 1, countRows(t, pool, `WHERE how = 'executed'`))
}

func TestUp_AMissingBaselineObjectStopsEverythingAndRecordsNothing(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations; DROP TABLE child_device_links CASCADE`)
	require.NoError(t, err)

	err = Up(ctx, pool, migrations.FS, upOptions(&logRecorder{}))
	require.ErrorIs(t, err, ErrBaselineMismatch)
	msg := SafeMessage(err)
	require.Contains(t, msg, "0029")
	require.Contains(t, msg, "child_device_links")
	require.Equal(t, 0, countRows(t, pool, ``))
}

func TestUp_ADatabaseWithoutAccountsAppliesEverythingFrom0001(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	rec := &logRecorder{}
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(rec)))
	require.Equal(t, realCount(t), countRows(t, pool, `WHERE how = 'executed'`))
	require.Equal(t, 0, countRows(t, pool, `WHERE how = 'baseline'`))
	require.NotContains(t, rec.text(), "reconocidas")
}

func TestUp_ANonEmptyRegistryDoesNotEvaluateTheBaselineAgain(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE child_device_links CASCADE`)
	require.NoError(t, err)

	rec := &logRecorder{}
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(rec)))
	require.Contains(t, rec.text(), fmt.Sprintf("al día (%d)", realCount(t)))
}

func TestUp_ARegisteredVersionWithAnotherChecksumStopsWithoutApplyingAnything(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	one := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int);"})
	require.NoError(t, Up(ctx, pool, one, upOptions(&logRecorder{})))

	edited := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int, extra int);", "0002_b.sql": "CREATE TABLE b (id int);"})
	err := Up(ctx, pool, edited, upOptions(&logRecorder{}))
	require.ErrorIs(t, err, ErrChecksumMismatch)
	var cm *ChecksumMismatchError
	require.ErrorAs(t, err, &cm)
	require.Equal(t, 1, cm.Version)
	require.False(t, tableExists(t, pool, "b"))
	require.Equal(t, 1, countRows(t, pool, ``))
}

func TestUp_ABaselineNeedsTheFilesOfAll43Migrations(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations`)
	require.NoError(t, err)

	err = Up(ctx, pool, files(map[string]string{"0001_a.sql": "SELECT 1;"}), upOptions(&logRecorder{}))
	require.ErrorContains(t, err, "0001 to 0043")
	require.False(t, tableExists(t, pool, "schema_migrations") && countRows(t, pool, ``) > 0)
}

func TestBaselineObject_DescribesEachKindInSpanish(t *testing.T) {
	require.Equal(t, "lo de la 0015 (índice idx_x)", baselineObject{Version: 15, Kind: kindIndex, Table: "t", Name: "idx_x"}.describe())
	require.Equal(t, "lo de la 0004 (restricción c de accounts)", baselineObject{Version: 4, Kind: kindConstraint, Table: "accounts", Name: "c"}.describe())
}
