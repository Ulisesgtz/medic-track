package migrate

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5/pgxpool"
	"net"
	"os"
	"syscall"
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

const (
	wantFormat  = "la DATABASE_URL no tiene el formato postgresql://usuario:contraseña@servidor:puerto/base"
	wantDNS     = "no se encontró el servidor de la base (si usaste la dirección interna *.railway.internal, usa la pública de Connect → Public Network)"
	wantNoReply = "el servidor de la base no respondió (revisa el puerto y que el TCP Proxy de Railway esté activo)"
	wantAuth    = "la base rechazó el usuario o la contraseña"
	wantNoDB    = "esa base no existe en el servidor"
	wantTLS     = "falló la conexión segura (TLS) con la base"
	wantOther   = "no se pudo conectar a la base (otro error de conexión)"
)

type timeoutErr struct{}

func (timeoutErr) Error() string   { return "i/o timeout" }
func (timeoutErr) Timeout() bool   { return true }
func (timeoutErr) Temporary() bool { return true }

func connectErr(cause error) error { return fmt.Errorf("failed to connect to `user=bob`: %w", cause) }

func TestConnectionMessage_ClassifiesEachCause(t *testing.T) {
	cases := []struct {
		name string
		err  error
		want string
	}{
		{"parse", pgconn.NewParseConfigError("postgres://bob:pw@secret.host", "bad", errors.New("bad")), wantFormat},
		{"dns", connectErr(&net.DNSError{Err: "no such host", Name: "secret.host"}), wantDNS},
		{"refused", connectErr(&net.OpError{Op: "dial", Err: os.NewSyscallError("connect", syscall.ECONNREFUSED)}), wantNoReply},
		{"refused windows", connectErr(syscall.Errno(10061)), wantNoReply},
		{"net timeout", connectErr(timeoutErr{}), wantNoReply},
		{"deadline", connectErr(context.DeadlineExceeded), wantNoReply},
		{"bare deadline", context.DeadlineExceeded, wantNoReply},
		{"password", connectErr(&pgconn.PgError{Code: "28P01", Message: "password authentication failed for user bob"}), wantAuth},
		{"bad auth", &pgconn.PgError{Code: "28000", Message: "x"}, wantAuth},
		{"no database", connectErr(&pgconn.PgError{Code: "3D000", Message: `database "x" does not exist`}), wantNoDB},
		{"tls", connectErr(errors.New("tls: failed to verify certificate")), wantTLS},
		{"x509", connectErr(errors.New("x509: certificate signed by unknown authority")), wantTLS},
		{"other", connectErr(errors.New("boom secret.host")), wantOther},
		{"plain other", errors.New("boom secret.host"), wantOther},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			require.Equal(t, c.want, ConnectionMessage(c.err))
			require.Equal(t, c.want, ConnectionMessage(fmt.Errorf("wrapped: %w", c.err)))
		})
	}
}

func TestSafeMessage_ConnectionErrorsUseTheSameCauses(t *testing.T) {
	require.Equal(t, wantNoReply, SafeMessage(connectErr(timeoutErr{})))
	require.Equal(t, wantDNS, SafeMessage(fmt.Errorf("x: %w", connectErr(&net.DNSError{Err: "no such host"}))))
	require.Equal(t, wantFormat, SafeMessage(pgconn.NewParseConfigError("postgres://u:p@h", "bad", errors.New("bad"))))
	require.Equal(t, wantAuth, SafeMessage(connectErr(&pgconn.PgError{Code: "28P01", Message: "m"})))
	// Other Postgres errors keep their code and message.
	require.Equal(t, "23505 dup", SafeMessage(&pgconn.PgError{Code: "23505", Message: "dup"}))
}

func TestConnectionMessage_RealFailuresNeverCarryTheInput(t *testing.T) {
	const user, pass, port = "someuser7", "sup3rsecret", "59871"
	cases := map[string]struct{ dsn, want string }{
		"malformed": {"postgres://" + user + ":" + pass + "@[bad/somedb", wantFormat},
		"refused":   {"postgres://" + user + ":" + pass + "@127.0.0.1:" + port + "/somedb?sslmode=disable", wantNoReply},
		"dns":       {"postgres://" + user + ":" + pass + "@nombre-que-no-existe.invalid:" + port + "/somedb?sslmode=disable", wantDNS},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			pool, err := pgxpool.New(ctx, c.dsn)
			if err == nil {
				defer pool.Close()
				err = pool.Ping(ctx)
			}
			require.Error(t, err)
			got := ConnectionMessage(err)
			require.Equal(t, c.want, got)
			for _, leak := range []string{user, pass, port, "127.0.0.1", "nombre-que-no-existe", "somedb"} {
				require.NotContains(t, got, leak)
				require.NotContains(t, SafeMessage(err), leak)
			}
		})
	}
}
