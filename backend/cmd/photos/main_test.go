package main

import (
	"bytes"
	"context"
	"encoding/hex"
	"fmt"
	"net/url"
	"os"
	"testing"
	"time"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

func runCmd(args ...string) (code int, out, errOut string) {
	var o, e bytes.Buffer
	code = run(args, &o, &e)
	return code, o.String(), e.String()
}

func TestKeygen_PrintsAUsableKeyPair(t *testing.T) {
	code, out, _ := runCmd("keygen")
	require.Equal(t, 0, code)
	var private, public string
	for _, line := range bytes.Split([]byte(out), []byte("\n")) {
		switch {
		case bytes.HasPrefix(line, []byte("AGE-SECRET-KEY-1")):
			private = string(line)
		case bytes.HasPrefix(line, []byte("age1")):
			public = string(line)
		}
	}
	id, err := age.ParseX25519Identity(private)
	require.NoError(t, err)
	require.Equal(t, public, id.Recipient().String())
}

func TestUsage(t *testing.T) {
	for _, args := range [][]string{nil, {"nope"}, {"migrate", "--bad"}, {"rekey", "--bad"}, {"migrate", "--account", "x"}, {"rekey", "--account", "x"}} {
		code, _, errOut := runCmd(args...)
		require.Equal(t, 2, code, args)
		require.NotEmpty(t, errOut)
	}
}

func TestOpen_RefusesWhatIsNotReady(t *testing.T) {
	realDSN := os.Getenv("DATABASE_URL")
	t.Setenv("DATABASE_URL", "")
	_, _, err := openFromEnv(context.Background())
	require.ErrorContains(t, err, "DATABASE_URL")

	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("PHOTOS_DRIVER", "memory")
	_, _, err = openFromEnv(context.Background())
	require.ErrorContains(t, err, "PHOTOS_DRIVER", "what is kept in memory would be lost")

	t.Setenv("PHOTOS_DRIVER", "")
	t.Setenv("PHOTO_AGE_IDENTITIES", "AGE-SECRET-KEY-1nope")
	t.Setenv("PHOTOS_R2_BUCKET", "b")
	t.Setenv("PHOTOS_R2_ACCESS_KEY_ID", "a")
	t.Setenv("PHOTOS_R2_SECRET_ACCESS_KEY", "s")
	t.Setenv("R2_ACCOUNT_ID", "acc")
	_, _, err = openFromEnv(context.Background())
	require.ErrorContains(t, err, "inválida")
	require.NotContains(t, err.Error(), "nope")

	t.Setenv("PHOTO_AGE_IDENTITIES", "")
	_, _, err = openFromEnv(context.Background())
	require.ErrorContains(t, err, "PHOTO_AGE_IDENTITIES", "it says what is missing")

	id, _ := age.GenerateX25519Identity()
	t.Setenv("PHOTO_AGE_IDENTITIES", id.String())
	if realDSN == "" {
		return // the last step opens the database for real
	}
	t.Setenv("DATABASE_URL", realDSN)
	s, closeFn, err := openFromEnv(context.Background())
	require.NoError(t, err)
	require.NotNil(t, s.svc)
	closeFn()
}

// withMemory points the command at a store in memory and one account of the shared database.
func withMemory(t *testing.T) (uuid.UUID, *objectstore.MemoryStore) {
	t.Helper()
	pool := testPool(t)
	suffix := fmt.Sprintf("%d.%s", time.Now().UnixNano(), uuid.NewString()[:6])
	acc := &account.Account{FirstName: "Ana", LastName: "Prueba", Email: "photoscmd." + suffix + "@example.com", Plan: account.PlanPaid}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	jpeg := append([]byte{0xFF, 0xD8, 0xFF, 0xE0}, bytes.Repeat([]byte{4}, 32)...)
	_, err := pool.Exec(context.Background(), `INSERT INTO medicine_cabinet_items (account_id, name, quantity, unit, expires_year, expires_month, photo)
		VALUES ($1, 'Paracetamol', 1, 'box', 2027, 3, $2)`, acc.ID, jpeg)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM medicine_cabinet_items WHERE account_id = $1`, acc.ID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM accounts WHERE id = $1`, acc.ID)
	})

	store := objectstore.NewMemoryStore()
	key, _ := age.GenerateX25519Identity()
	svc := photos.NewService(store, pool, []*age.X25519Identity{key})
	open = func(context.Context) (*session, func(), error) { return &session{pool: pool, svc: svc}, func() {}, nil }
	t.Cleanup(func() { open = openFromEnv })
	return acc.ID, store
}

func TestMigrate_CountsThenMovesAndSaysDone(t *testing.T) {
	id, store := withMemory(t)

	code, out, _ := runCmd("migrate", "--account", id.String())
	require.Equal(t, 0, code)
	require.Contains(t, out, "medicine_cabinet_items: 1 fotos siguen en la base")
	require.Contains(t, out, "modo de prueba")
	list, _ := store.List(context.Background(), "")
	require.Empty(t, list, "without --apply nothing moves")

	code, out, errOut := runCmd("migrate", "--apply", "--batch", "1", "--account", id.String())
	require.Equal(t, 0, code, errOut)
	require.Contains(t, out, "medicine_cabinet_items: 1 movidas, 0 siguen en la base")
	require.Contains(t, out, "listo")
	list, _ = store.List(context.Background(), "")
	require.Len(t, list, 1)
	require.NotContains(t, out, list[0].Key, "the output has no names of objects")
}

func TestRekey_CountsAndAppliesWithoutPrintingNames(t *testing.T) {
	id, store := withMemory(t)
	_, _, _ = runCmd("migrate", "--apply", "--account", id.String())

	code, out, _ := runCmd("rekey", "--account", id.String())
	require.Equal(t, 0, code)
	require.Contains(t, out, "medicine_cabinet_items: 1 fotos, 1 ya con la llave nueva, 0 por cifrar de nuevo, 0 fallaron")
	require.Contains(t, out, "modo de prueba")

	code, _, _ = runCmd("rekey", "--apply", "--account", id.String())
	require.Equal(t, 0, code)

	// With the storage down the photos cannot be read: it says so and tells not to retire the old key.
	store.SetDown(true)
	code, _, errOut := runCmd("rekey", "--apply", "--account", id.String())
	require.Equal(t, 1, code)
	require.Contains(t, errOut, "NO retires la llave vieja")
	code, _, errOut = runCmd("migrate", "--apply", "--account", id.String())
	require.Equal(t, 0, code, "nothing is left to move: the earlier run moved it all (%s)", errOut)
}

func TestMigrate_WithPhotosThatFailLeavesAnExitCodeAndAMessage(t *testing.T) {
	id, store := withMemory(t)
	store.SetDown(true)
	code, out, errOut := runCmd("migrate", "--apply", "--account", id.String())
	require.Equal(t, 1, code)
	require.Contains(t, out, "1 fallaron")
	require.Contains(t, errOut, "quedaron fotos sin mover")
}

// newEmptyDB makes a database of its own with no migrations on the server of DATABASE_URL and returns its address.
func newEmptyDB(t *testing.T) string {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	name := "photoscmd_test_" + hex.EncodeToString(uuid.New().NodeID())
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

// A database that lacks a migration is refused before anything is read or written (spec 091).
func TestOpen_RefusesADatabaseThatLacksMigrations(t *testing.T) {
	t.Setenv("DATABASE_URL", newEmptyDB(t))
	t.Setenv("PHOTOS_DRIVER", "")
	id, _ := age.GenerateX25519Identity()
	t.Setenv("PHOTO_AGE_IDENTITIES", id.String())
	t.Setenv("PHOTOS_R2_BUCKET", "b")
	t.Setenv("PHOTOS_R2_ACCESS_KEY_ID", "a")
	t.Setenv("PHOTOS_R2_SECRET_ACCESS_KEY", "s")
	t.Setenv("R2_ACCOUNT_ID", "acc")

	_, _, err := openFromEnv(context.Background())
	require.ErrorContains(t, err, "a la base le falta la 0001")
	require.ErrorContains(t, err, "cmd/migrate apply")
}
