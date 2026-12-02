package migrate

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

func TestRequireCurrent_UpToDateIsFine(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	require.NoError(t, RequireCurrent(ctx, pool, migrations.FS))
}

func TestRequireCurrent_NamesTheFirstPending(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	one := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int);"})
	require.NoError(t, Up(ctx, pool, one, upOptions(&logRecorder{})))

	three := files(map[string]string{"0001_a.sql": "CREATE TABLE a (id int);", "0002_b.sql": "SELECT 1;", "0003_c.sql": "SELECT 1;"})
	err := RequireCurrent(ctx, pool, three)
	require.ErrorIs(t, err, ErrNotCurrent)
	require.EqualError(t, err, "a la base le falta la 0002: despliega el API o corre go run ./cmd/migrate apply")
}

func TestRequireCurrent_AManualPendingCountsAndSaysSo(t *testing.T) {
	pool, _ := newTestDB(t)
	err := RequireCurrent(context.Background(), pool, files(map[string]string{"0001_a.sql": "-- peditrack:manual\nSELECT 1;"}))
	require.ErrorIs(t, err, ErrNotCurrent)
	require.Contains(t, err.Error(), "0001")
	require.Contains(t, err.Error(), "--include-manual")
}

func TestRequireCurrent_IncompleteBaselineIsMismatch(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations; DROP TABLE child_device_links CASCADE`)
	require.NoError(t, err)
	require.ErrorIs(t, RequireCurrent(ctx, pool, migrations.FS), ErrBaselineMismatch)
}

func TestRequireCurrent_DevWithoutTheRegistryIsFineAndNothingIsCreated(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, migrations.FS, upOptions(&logRecorder{})))
	_, err := pool.Exec(ctx, `DROP TABLE schema_migrations`)
	require.NoError(t, err)
	require.NoError(t, RequireCurrent(ctx, pool, migrations.FS), "the baseline would be recognized: nothing is missing")
	require.False(t, tableExists(t, pool, "schema_migrations"))
}

func TestRequireCurrent_InvalidSourceIsAnError(t *testing.T) {
	pool, _ := newTestDB(t)
	require.Error(t, RequireCurrent(context.Background(), pool, files(map[string]string{"bad.sql": "x"})))
}
