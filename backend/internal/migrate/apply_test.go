package migrate

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
)

func tableExists(t *testing.T, q execQuerier, name string) bool {
	t.Helper()
	var ok bool
	require.NoError(t, q.QueryRow(context.Background(), `SELECT to_regclass($1) IS NOT NULL`, "public."+name).Scan(&ok))
	return ok
}

func TestApplyOne_RunsTheSQLAndRecordsTheRowTogether(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, ensureRegistry(ctx, pool))
	conn, err := pool.Acquire(ctx)
	require.NoError(t, err)
	defer conn.Release()

	m := Migration{Version: 1, Name: "widgets", Checksum: "x", SQL: "CREATE TABLE widgets (id int);"}
	require.NoError(t, applyOne(ctx, conn.Conn(), m))

	require.True(t, tableExists(t, pool, "widgets"))
	rows, err := readRegistry(ctx, pool)
	require.NoError(t, err)
	require.Equal(t, howExecuted, rows[1].How)
	require.Equal(t, "x", rows[1].Checksum)
}

func TestApplyOne_FailureHalfwayLeavesNeitherTheFirstStatementNorTheRow(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, ensureRegistry(ctx, pool))
	conn, err := pool.Acquire(ctx)
	require.NoError(t, err)
	defer conn.Release()

	m := Migration{Version: 2, Name: "broken", Checksum: "x", SQL: "CREATE TABLE half (id int);\nALTER TABLE nope ADD COLUMN x int;"}
	err = applyOne(ctx, conn.Conn(), m)

	var me *MigrationError
	require.True(t, errors.As(err, &me))
	require.Equal(t, 2, me.Version)
	require.Equal(t, "broken", me.Name)
	require.False(t, tableExists(t, pool, "half"))
	rows, err := readRegistry(ctx, pool)
	require.NoError(t, err)
	require.Empty(t, rows)

	// the connection is usable again after the rollback
	var one int
	require.NoError(t, conn.Conn().QueryRow(ctx, `SELECT 1`).Scan(&one))
}

func TestApplyOne_AcceptsSeveralStatementsAndADollarQuotedBody(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, ensureRegistry(ctx, pool))
	conn, err := pool.Acquire(ctx)
	require.NoError(t, err)
	defer conn.Release()

	sql := `-- a comment; with a semicolon
CREATE TABLE a (id int);
CREATE FUNCTION fill() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.id := 1;
    RETURN NEW;
END;
$$;
CREATE TRIGGER a_fill BEFORE INSERT ON a FOR EACH ROW EXECUTE FUNCTION fill();
INSERT INTO a VALUES (5);`
	require.NoError(t, applyOne(ctx, conn.Conn(), Migration{Version: 3, Name: "multi", Checksum: "x", SQL: sql}))

	var id int
	require.NoError(t, pool.QueryRow(ctx, `SELECT id FROM a`).Scan(&id))
	require.Equal(t, 1, id, "the trigger ran, so the whole file was executed")
}

func TestApplyOne_DropsTheBeginAndCommitLinesOfTheFile(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, ensureRegistry(ctx, pool))
	conn, err := pool.Acquire(ctx)
	require.NoError(t, err)
	defer conn.Release()

	sql := "BEGIN;\nCREATE TABLE tx_a (id int);\nCOMMIT;\n"
	require.NoError(t, applyOne(ctx, conn.Conn(), Migration{Version: 4, Name: "own_tx", Checksum: "x", SQL: sql}))
	var n int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM schema_migrations`).Scan(&n))
	require.Equal(t, 1, n)

	// and a failure after the file's own COMMIT would still roll everything back
	bad := "BEGIN;\nCREATE TABLE tx_b (id int);\nCOMMIT;\nSELECT 1/0;"
	require.Error(t, applyOne(ctx, conn.Conn(), Migration{Version: 5, Name: "bad", Checksum: "x", SQL: bad}))
	require.False(t, tableExists(t, pool, "tx_b"))
}

func TestMigrationError_MessageNamesTheMigrationAndUnwraps(t *testing.T) {
	inner := errors.New("boom")
	err := &MigrationError{Version: 44, Name: "x", Err: inner}
	require.Contains(t, err.Error(), "0044_x")
	require.ErrorIs(t, err, inner)
}
