package migrate

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

func TestSafeMessage_OfAPostgresErrorKeepsOnlyCodeAndMessage(t *testing.T) {
	pg := &pgconn.PgError{
		Code: "23505", Message: "duplicate key value violates unique constraint", Detail: "Key (email)=(a@b.c) already exists.",
		Where: "SQL statement INSERT ... a@b.c", Hint: "usa 123456", ConstraintName: "accounts_email_key",
	}
	got := SafeMessage(&MigrationError{Version: 44, Name: "x", Err: pg})
	require.Equal(t, "falló la 0044_x: 23505 duplicate key value violates unique constraint", got)
	for _, leak := range []string{"a@b.c", "SQL statement", "123456", "accounts_email_key"} {
		require.NotContains(t, got, leak)
	}
}

func TestSafeMessage_NeverCarriesAConnectionString(t *testing.T) {
	for _, scheme := range []string{"postgres", "postgresql"} {
		err := fmt.Errorf("could not use %s://user:pass@db.internal:5432/app?sslmode=require for now", scheme)
		got := SafeMessage(err)
		require.NotContains(t, got, "user:pass")
		require.NotContains(t, got, "db.internal")
		require.NotContains(t, got, scheme+"://")
		require.Contains(t, got, "for now")
	}
	pg := &pgconn.PgError{Code: "XX000", Message: "bad postgres://u:p@h/d here"}
	require.NotContains(t, SafeMessage(&MigrationError{Version: 1, Name: "a", Err: pg}), "u:p@h")
}

func TestSafeMessage_ConnectionFailuresNameNoHost(t *testing.T) {
	err := fmt.Errorf("opening a connection to migrate: %w", &pgconn.ConnectError{Config: &pgconn.Config{Host: "secret.host", User: "bob"}})
	got := SafeMessage(err)
	require.NotContains(t, got, "secret.host")
	require.NotContains(t, got, "bob")
	require.Contains(t, got, "conectar")
}

func TestSafeMessage_TheKnownErrorsReadAsInTheContract(t *testing.T) {
	cases := []struct {
		err  error
		want string
	}{
		{&BaselineMismatchError{Missing: []baselineObject{{Version: 29, Kind: kindTable, Table: "child_device_links"}}},
			"la base no coincide con la línea base: falta lo de la 0029 (tabla child_device_links)"},
		{&BaselineMismatchError{Missing: []baselineObject{
			{Version: 29, Kind: kindTable, Table: "child_device_links"},
			{Version: 31, Kind: kindColumn, Table: "consultations", Name: "utc_offset_minutes"}}},
			"la base no coincide con la línea base: falta lo de la 0029 (tabla child_device_links), lo de la 0031 (columna consultations.utc_offset_minutes)"},
		{&LockTimeoutError{After: 2 * time.Minute}, "otra copia está migrando desde hace más de 2m0s"},
		{&ManualPendingError{Version: 46, Name: "y"},
			"la 0046_y es manual; aplícala con go run ./cmd/migrate apply --include-manual"},
		{&ChecksumMismatchError{Version: 12, Name: "z"},
			"la 0012_z cambió después de aplicarse (huella distinta); agrega una migración nueva en vez de editarla"},
	}
	for _, c := range cases {
		require.Equal(t, c.want, SafeMessage(c.err))
		require.Equal(t, c.want, SafeMessage(fmt.Errorf("wrapped: %w", c.err)))
	}
	require.ErrorIs(t, &BaselineMismatchError{}, ErrBaselineMismatch)
	require.ErrorIs(t, &LockTimeoutError{}, ErrLockTimeout)
	require.ErrorIs(t, &ChecksumMismatchError{}, ErrChecksumMismatch)
	require.ErrorIs(t, &ManualPendingError{}, ErrManualPending)
}

func TestStartupMessage_IsFixedPerKindOfFailure(t *testing.T) {
	cases := []struct {
		err  error
		want string
	}{
		{&MigrationError{Version: 44, Name: "nombre", Err: errors.New("secret detail")}, "no se aplicó la migración 0044_nombre"},
		{&BaselineMismatchError{Missing: []baselineObject{{Version: 29}, {Version: 31}}}, "la base no coincide con la línea base (0029)"},
		{&ManualPendingError{Version: 44, Name: "nombre"}, "migración 0044_nombre es manual y está pendiente"},
		{&ChecksumMismatchError{Version: 12, Name: "z"}, "la huella de la 0012 cambió"},
		{&LockTimeoutError{After: time.Second}, "otra copia está migrando (tiempo agotado)"},
		{errors.New("anything else: postgres://u:p@h/d"), "no se pudo poner la base al día"},
	}
	for _, c := range cases {
		require.Equal(t, c.want, startupMessage(fmt.Errorf("w: %w", c.err)))
	}
}

func errorLogRows(t *testing.T, q execQuerier) (n int, message, endpoint, file string, status, account *int32) {
	t.Helper()
	require.NoError(t, q.QueryRow(context.Background(), `SELECT count(*) FROM error_logs`).Scan(&n))
	if n == 0 {
		return
	}
	var acc *string
	var st *int32
	require.NoError(t, q.QueryRow(context.Background(),
		`SELECT message, endpoint, file, http_status, account_id::text FROM error_logs LIMIT 1`).Scan(&message, &endpoint, &file, &st, &acc))
	status = st
	if acc != nil {
		one := int32(1)
		account = &one
	}
	return
}

func TestReportStartupFailure_WritesOneRowWithTheFixedMessage(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	require.NoError(t, Up(ctx, pool, files(map[string]string{
		"0001_error_logs.sql": `CREATE TABLE accounts (id uuid PRIMARY KEY);
CREATE TABLE error_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message text NOT NULL, http_status integer,
 endpoint text NOT NULL, file text NOT NULL, line integer NOT NULL, account_id uuid REFERENCES accounts (id), created_at timestamptz NOT NULL DEFAULT now());`,
	}), Options{LockTimeout: time.Minute}))

	ReportStartupFailure(ctx, pool, &MigrationError{Version: 44, Name: "x", Err: errors.New("column \"foo\" with value a@b.c")})

	n, message, endpoint, file, status, account := errorLogRows(t, pool)
	require.Equal(t, 1, n)
	require.Equal(t, "no se aplicó la migración 0044_x", message)
	require.Equal(t, "job:startup", endpoint)
	require.Contains(t, file, "report_test.go")
	require.Nil(t, status)
	require.Nil(t, account)
	var line int
	require.NoError(t, pool.QueryRow(ctx, `SELECT line FROM error_logs`).Scan(&line))
	require.Positive(t, line)
}

func TestReportStartupFailure_WithoutErrorLogsDoesNothingAndDoesNotFail(t *testing.T) {
	pool, _ := newTestDB(t)
	require.NotPanics(t, func() { ReportStartupFailure(context.Background(), pool, errors.New("boom")) })
	require.False(t, tableExists(t, pool, "error_logs"))
}

func TestReportStartupFailure_GivesUpAtTheTimeout(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	_, err := pool.Exec(ctx, `CREATE TABLE accounts (id uuid PRIMARY KEY);
CREATE TABLE error_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message text NOT NULL, http_status integer,
 endpoint text NOT NULL, file text NOT NULL, line integer NOT NULL, account_id uuid REFERENCES accounts (id), created_at timestamptz NOT NULL DEFAULT now())`)
	require.NoError(t, err)

	// Another session holds the table: the insert would wait for ever.
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `LOCK TABLE error_logs IN ACCESS EXCLUSIVE MODE`)
	require.NoError(t, err)

	start := time.Now()
	reportStartupFailure(ctx, pool, errors.New("boom"), "f.go", 1, 200*time.Millisecond)
	require.Less(t, time.Since(start), 2*time.Second)
}
