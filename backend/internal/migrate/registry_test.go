package migrate

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEnsureRegistry_CreatesTableAndIsIdempotent(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, ensureRegistry(ctx, pool))
	require.NoError(t, ensureRegistry(ctx, pool))

	var cols int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM information_schema.columns
		WHERE table_name = 'schema_migrations' AND column_name IN ('version','name','checksum','applied_at','how')`).Scan(&cols))
	require.Equal(t, 5, cols)

	_, err := pool.Exec(ctx, `INSERT INTO schema_migrations (version, name, checksum, how) VALUES (1, 'a', 'c', 'other')`)
	require.Error(t, err, "how is limited to executed/baseline")
}

func TestReadRegistry_WithoutTableIsEmptyAndDoesNotCreateIt(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	got, err := readRegistry(ctx, pool)
	require.NoError(t, err)
	require.Empty(t, got)

	var exists bool
	require.NoError(t, pool.QueryRow(ctx, `SELECT to_regclass('public.schema_migrations') IS NOT NULL`).Scan(&exists))
	require.False(t, exists)
}

func TestInsertRow_WritesEveryColumnAndReadRegistryReturnsThem(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, ensureRegistry(ctx, pool))
	m := Migration{Version: 7, Name: "seven", Checksum: "abc"}
	require.NoError(t, insertRow(ctx, pool, m, howExecuted))
	require.NoError(t, insertRow(ctx, pool, Migration{Version: 8, Name: "eight", Checksum: "def"}, howBaseline))

	got, err := readRegistry(ctx, pool)
	require.NoError(t, err)
	require.Len(t, got, 2)
	require.Equal(t, "seven", got[7].Name)
	require.Equal(t, "abc", got[7].Checksum)
	require.Equal(t, howExecuted, got[7].How)
	require.Equal(t, howBaseline, got[8].How)
	require.False(t, got[7].AppliedAt.IsZero())

	require.Error(t, insertRow(ctx, pool, m, howExecuted), "a version is written once")
}
