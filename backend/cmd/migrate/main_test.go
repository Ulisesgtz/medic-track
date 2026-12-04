package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/migrate"
	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

// newDB creates a database of its own on the server of DATABASE_URL and returns its connection string; skips without one.
func newDB(t *testing.T) string {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	buf := make([]byte, 6)
	_, err = rand.Read(buf)
	require.NoError(t, err)
	name := "migratecmd_test_" + hex.EncodeToString(buf)
	_, err = admin.Exec(ctx, "CREATE DATABASE "+name)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = admin.Exec(context.Background(), "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
		admin.Close()
	})
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	u.Path = "/" + name
	return u.String()
}

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func runWith(t *testing.T, fsys fs.FS, e map[string]string, args ...string) (int, string, string) {
	t.Helper()
	var out, errOut bytes.Buffer
	code := runFS(context.Background(), fsys, args, env(e), &out, &errOut)
	return code, out.String(), errOut.String()
}

func TestRun_UsageErrors(t *testing.T) {
	for _, args := range [][]string{{}, {"nope"}, {"apply", "--nope"}, {"apply", "extra"}, {"status", "extra"}, {"status", "--include-manual"}} {
		code, _, stderr := runWith(t, fstest.MapFS{}, map[string]string{"DATABASE_URL": "postgres://u:secret@127.0.0.1:1/x"}, args...)
		require.Equal(t, 2, code, args)
		require.Contains(t, stderr, "uso:", args)
		require.NotContains(t, stderr, "secret")
	}
}

func TestRun_NeedsDatabaseURL(t *testing.T) {
	code, _, stderr := runWith(t, fstest.MapFS{}, map[string]string{}, "apply")
	require.Equal(t, 2, code)
	require.Contains(t, stderr, "DATABASE_URL")
}

func TestRun_BadLockTimeout(t *testing.T) {
	code, _, stderr := runWith(t, fstest.MapFS{}, map[string]string{"DATABASE_URL": "postgres://u:p@127.0.0.1:1/x", "MIGRATE_LOCK_TIMEOUT": "abc"}, "apply")
	require.Equal(t, 2, code)
	require.Contains(t, stderr, "MIGRATE_LOCK_TIMEOUT")
}

func TestRun_ConnectionFailureNeverShowsTheURL(t *testing.T) {
	const dsn = "postgres://someuser:sup3rsecret@127.0.0.1:1/somedb?sslmode=disable&connect_timeout=1"
	code, stdout, stderr := runWith(t, fstest.MapFS{}, map[string]string{"DATABASE_URL": dsn}, "apply")
	require.Equal(t, 2, code)
	for _, s := range []string{"sup3rsecret", "someuser", "somedb", "127.0.0.1"} {
		require.NotContains(t, stdout+stderr, s)
	}
	require.Contains(t, stderr, "no se pudo conectar")
}

func TestRun_UnparsableURLNeverShowsIt(t *testing.T) {
	code, stdout, stderr := runWith(t, fstest.MapFS{}, map[string]string{"DATABASE_URL": "postgres://u:sup3rsecret@[bad/x"}, "apply")
	require.Equal(t, 2, code)
	require.NotContains(t, stdout+stderr, "sup3rsecret")
}

func TestRun_Apply(t *testing.T) {
	dsn := newDB(t)
	fsys := fstest.MapFS{
		"0001_a.sql": {Data: []byte("CREATE TABLE a (id int);")},
		"0002_b.sql": {Data: []byte("CREATE TABLE b (id int);")},
	}
	e := map[string]string{"DATABASE_URL": dsn}

	code, stdout, stderr := runWith(t, fsys, e, "apply")
	require.Equal(t, 0, code, stderr)
	require.Contains(t, stdout, "aplicada 0001_a")
	require.Contains(t, stdout, "aplicada 0002_b")
	require.Contains(t, stdout, "al día (2)")
	require.NotContains(t, stdout+stderr, dsn)

	code, stdout, _ = runWith(t, fsys, e, "apply")
	require.Equal(t, 0, code)
	require.NotContains(t, stdout, "aplicada")
	require.Contains(t, stdout, "al día (2)")
}

func TestRun_FailingMigrationIsExit1WithoutTheValues(t *testing.T) {
	dsn := newDB(t)
	fsys := fstest.MapFS{"0001_a.sql": {Data: []byte("CREATE TABLE a (id int); SELECT * FROM missing_table;")}}
	code, _, stderr := runWith(t, fsys, map[string]string{"DATABASE_URL": dsn}, "apply")
	require.Equal(t, 1, code)
	require.Contains(t, stderr, "0001_a")
	require.False(t, strings.Contains(stderr, dsn))
}

// --include-manual is accepted (what it does is Up's, specs/091 T033).
func TestRun_IncludeManualIsAccepted(t *testing.T) {
	dsn := newDB(t)
	fsys := fstest.MapFS{"0001_a.sql": {Data: []byte("CREATE TABLE a (id int);")}}
	code, stdout, stderr := runWith(t, fsys, map[string]string{"DATABASE_URL": dsn}, "apply", "--include-manual")
	require.Equal(t, 0, code, stderr)
	require.Contains(t, stdout, "al día (1)")
}

func TestRun_UsesTheEmbeddedMigrations(t *testing.T) {
	var out, errOut bytes.Buffer
	require.Equal(t, 2, run(context.Background(), nil, env(nil), &out, &errOut))
	require.Contains(t, errOut.String(), "uso:")
}

func manualFS() fstest.MapFS {
	return fstest.MapFS{
		"0001_a.sql": {Data: []byte("CREATE TABLE a (id int);")},
		"0002_b.sql": {Data: []byte("-- peditrack:manual\nCREATE TABLE b (id int);")},
		"0003_c.sql": {Data: []byte("CREATE TABLE c (id int);")},
	}
}

func TestRun_ApplyStopsBeforeAManualMigrationAndSaysWhich(t *testing.T) {
	dsn := newDB(t)
	e := map[string]string{"DATABASE_URL": dsn}
	code, stdout, stderr := runWith(t, manualFS(), e, "apply")
	require.Equal(t, 1, code)
	require.Contains(t, stdout, "aplicada 0001_a")
	require.NotContains(t, stdout, "0003_c")
	require.Contains(t, stderr, "0002_b")
	require.Contains(t, stderr, "--include-manual")
	require.NotContains(t, stdout+stderr, dsn)
}

func TestRun_ApplyIncludeManualAppliesIt(t *testing.T) {
	dsn := newDB(t)
	code, stdout, stderr := runWith(t, manualFS(), map[string]string{"DATABASE_URL": dsn}, "apply", "--include-manual")
	require.Equal(t, 0, code, stderr)
	require.Contains(t, stdout, "aplicada 0002_b")
	require.Contains(t, stdout, "aplicada 0003_c")
	require.Contains(t, stdout, "al día (3)")
}

func TestRun_StatusListsEachMigrationAndChangesNothing(t *testing.T) {
	dsn := newDB(t)
	e := map[string]string{"DATABASE_URL": dsn}

	code, stdout, stderr := runWith(t, manualFS(), e, "status")
	require.Equal(t, 0, code, stderr)
	require.Contains(t, stdout, "0001_a")
	require.Contains(t, stdout, "pendiente · MANUAL")
	require.Contains(t, stdout, "3 de 3 pendientes")
	require.NotContains(t, stdout+stderr, dsn)
	require.False(t, hasRegistry(t, dsn), "status does not create schema_migrations")

	code, _, _ = runWith(t, manualFS(), e, "apply", "--include-manual")
	require.Equal(t, 0, code)
	code, stdout, _ = runWith(t, manualFS(), e, "status")
	require.Equal(t, 0, code)
	require.Contains(t, stdout, "aplicada")
	require.Contains(t, stdout, "0 de 3 pendientes")
	require.NotContains(t, stdout, "pendiente ·")
}

func TestRun_StatusMarksAChangedMigrationAndExits1(t *testing.T) {
	dsn := newDB(t)
	e := map[string]string{"DATABASE_URL": dsn}
	one := fstest.MapFS{"0001_a.sql": {Data: []byte("CREATE TABLE a (id int);")}}
	code, _, _ := runWith(t, one, e, "apply")
	require.Equal(t, 0, code)

	edited := fstest.MapFS{"0001_a.sql": {Data: []byte("CREATE TABLE a (id int, x int);")}}
	code, stdout, _ := runWith(t, edited, e, "status")
	require.Equal(t, 1, code)
	require.Contains(t, stdout, "CAMBIÓ (huella distinta)")
}

func TestRun_StatusMarksANewerVersion(t *testing.T) {
	dsn := newDB(t)
	e := map[string]string{"DATABASE_URL": dsn}
	two := fstest.MapFS{"0001_a.sql": {Data: []byte("SELECT 1;")}, "0002_b.sql": {Data: []byte("SELECT 1;")}}
	code, _, _ := runWith(t, two, e, "apply")
	require.Equal(t, 0, code)

	one := fstest.MapFS{"0001_a.sql": {Data: []byte("SELECT 1;")}}
	code, stdout, _ := runWith(t, one, e, "status")
	require.Equal(t, 0, code)
	require.Contains(t, stdout, "0002_b")
	require.Contains(t, stdout, "más nueva que este código")
}

// devFS is what DEV had when the applier was introduced (the migrations up to BaselineVersion): a newer migration is applied
// on top of the baseline, so this test starts from DEV's state and not from every migration.
func devFS() fstest.MapFS {
	out := fstest.MapFS{}
	entries, _ := migrations.FS.ReadDir(".")
	for _, e := range entries {
		var version int
		if _, err := fmt.Sscanf(e.Name(), "%04d_", &version); err != nil || version > migrate.BaselineVersion {
			continue
		}
		data, _ := migrations.FS.ReadFile(e.Name())
		out[e.Name()] = &fstest.MapFile{Data: data}
	}
	return out
}

func TestRun_StatusOfDevWithoutRegistrySaysWhatTheApiWouldDo(t *testing.T) {
	dsn := newDB(t)
	e := map[string]string{"DATABASE_URL": dsn}
	dev := devFS()
	code, _, stderr := runWith(t, dev, e, "apply")
	require.Equal(t, 0, code, stderr)
	execSQL(t, dsn, "DROP TABLE schema_migrations")

	code, stdout, _ := runWith(t, dev, e, "status")
	require.Equal(t, 0, code)
	require.Contains(t, stdout, "Al arrancar, el API reconocerá la 0001–0043 sin ejecutarlas y aplicará 0")
	require.Contains(t, stdout, "se reconocerá")
	require.False(t, hasRegistry(t, dsn))

	execSQL(t, dsn, "DROP TABLE child_device_links CASCADE")
	code, stdout, _ = runWith(t, dev, e, "status")
	require.Equal(t, 1, code)
	require.Contains(t, stdout, "No se reconocería: falta lo de la 0029 (tabla child_device_links)")
}

func TestRun_StatusWithABrokenSourceIsExit2(t *testing.T) {
	dsn := newDB(t)
	code, _, stderr := runWith(t, fstest.MapFS{"bad.sql": {Data: []byte("x")}}, map[string]string{"DATABASE_URL": dsn}, "status")
	require.Equal(t, 2, code)
	require.NotEmpty(t, stderr)
}

func execSQL(t *testing.T, dsn, sql string) {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), dsn)
	require.NoError(t, err)
	defer pool.Close()
	_, err = pool.Exec(context.Background(), sql)
	require.NoError(t, err)
}

func hasRegistry(t *testing.T, dsn string) bool {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), dsn)
	require.NoError(t, err)
	defer pool.Close()
	var has bool
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT to_regclass('public.schema_migrations') IS NOT NULL`).Scan(&has))
	return has
}
