package migrate

import (
	"context"
	"errors"
	"fmt"
	"net"
	"regexp"
	"runtime"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

// Failures that stop the start. Each has a sentinel for errors.Is and a type with what the message needs.
var (
	ErrManualPending    = errors.New("a manual migration is pending")
	ErrChecksumMismatch = errors.New("a registered migration changed after it was applied")
)

// ManualPendingError is a migration marked -- peditrack:manual that has not been applied and was not asked for.
type ManualPendingError struct {
	Version int
	Name    string
}

func (e *ManualPendingError) Error() string {
	return fmt.Sprintf("migration %04d_%s is manual and pending", e.Version, e.Name)
}

func (e *ManualPendingError) Is(target error) bool { return target == ErrManualPending }

// ChecksumMismatchError is a registered migration whose file no longer has the checksum it had when it was applied.
type ChecksumMismatchError struct {
	Version int
	Name    string
}

func (e *ChecksumMismatchError) Error() string {
	return fmt.Sprintf("migration %04d_%s changed after it was applied", e.Version, e.Name)
}

func (e *ChecksumMismatchError) Is(target error) bool { return target == ErrChecksumMismatch }

// LockTimeoutError is ErrLockTimeout with how long it waited.
type LockTimeoutError struct{ After time.Duration }

func (e *LockTimeoutError) Error() string { return ErrLockTimeout.Error() }

func (e *LockTimeoutError) Is(target error) bool { return target == ErrLockTimeout }

var connectionString = regexp.MustCompile(`postgres(?:ql)?://\S+`)

// SafeMessage is the console line for a failed start: in Spanish, as in specs/091 contracts/startup.md, and never with
// a connection string, a host, a user or the values of a row. Of a Postgres error it keeps only the code and the message.
func SafeMessage(err error) string {
	var (
		baseline *BaselineMismatchError
		lock     *LockTimeoutError
		manual   *ManualPendingError
		sum      *ChecksumMismatchError
		failed   *MigrationError
	)
	switch {
	case errors.As(err, &baseline):
		return baseline.Error()
	case errors.As(err, &lock):
		return fmt.Sprintf("otra copia está migrando desde hace más de %s", lock.After)
	case errors.As(err, &manual):
		return fmt.Sprintf("la %04d_%s es manual; aplícala con go run ./cmd/migrate apply --include-manual", manual.Version, manual.Name)
	case errors.As(err, &sum):
		return fmt.Sprintf("la %04d_%s cambió después de aplicarse (huella distinta); agrega una migración nueva en vez de editarla", sum.Version, sum.Name)
	case errors.As(err, &failed):
		return fmt.Sprintf("falló la %04d_%s: %s", failed.Version, failed.Name, safeCause(failed.Err))
	}
	return safeCause(err)
}

// safeCause keeps the code and message of a Postgres error (never its Detail, Where or Hint), names the cause of a failed
// connection without its address, and strips the connection strings from any other text.
func safeCause(err error) string {
	var pg *pgconn.PgError
	var conn *pgconn.ConnectError
	var parse *pgconn.ParseConfigError
	switch {
	case errors.As(err, &pg) && !isLoginCode(pg.Code):
		return stripConnectionStrings(pg.Code + " " + pg.Message)
	case errors.As(err, &conn), errors.As(err, &parse), errors.As(err, &pg), isUnknownHost(err), isTimeoutOrRefused(err):
		return ConnectionMessage(err)
	}
	return stripConnectionStrings(err.Error())
}

// Fixed texts of ConnectionMessage: they say what failed, never where (no URL, user, password, host or port).
const (
	msgBadURL      = "la DATABASE_URL no tiene el formato postgresql://usuario:contraseña@servidor:puerto/base"
	msgUnknownHost = "no se encontró el servidor de la base (si usaste la dirección interna *.railway.internal, usa la pública de Connect → Public Network)"
	msgNoAnswer    = "el servidor de la base no respondió (revisa el puerto y que el TCP Proxy de Railway esté activo)"
	msgBadLogin    = "la base rechazó el usuario o la contraseña"
	msgNoDatabase  = "esa base no existe en el servidor"
	msgTLS         = "falló la conexión segura (TLS) con la base"
	msgOtherConn   = "no se pudo conectar a la base (otro error de conexión)"
)

// wsaECONNREFUSED is what Windows reports for a refused connection (syscall.ECONNREFUSED is another number there).
const wsaECONNREFUSED = syscall.Errno(10061)

func isLoginCode(code string) bool { return code == "28P01" || code == "28000" || code == "3D000" }

func isTimeoutOrRefused(err error) bool {
	var ne net.Error
	return errors.Is(err, syscall.ECONNREFUSED) || errors.Is(err, wsaECONNREFUSED) ||
		errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &ne) && ne.Timeout())
}

// ConnectionMessage is the cause of a failed connection in Spanish, one of a few fixed texts: it never echoes the error,
// which can carry the connection string, the user, the password, the host or the port.
func ConnectionMessage(err error) string {
	var (
		parse *pgconn.ParseConfigError
		dns   *net.DNSError
		pg    *pgconn.PgError
	)
	switch {
	case errors.As(err, &parse):
		return msgBadURL
	case errors.As(err, &dns):
		return msgUnknownHost
	case errors.As(err, &pg) && (pg.Code == "28P01" || pg.Code == "28000"):
		return msgBadLogin
	case errors.As(err, &pg) && pg.Code == "3D000":
		return msgNoDatabase
	case isTimeoutOrRefused(err):
		return msgNoAnswer
	case isTLS(err):
		return msgTLS
	}
	return msgOtherConn
}

// isTLS looks at the text of the cause (a ConnectError only wraps it; its own text names the user and database).
func isTLS(err error) bool {
	var conn *pgconn.ConnectError
	if errors.As(err, &conn) {
		if err = conn.Unwrap(); err == nil {
			return false
		}
	}
	text := strings.ToLower(err.Error())
	return strings.Contains(text, "tls") || strings.Contains(text, "x509")
}

func stripConnectionStrings(s string) string { return connectionString.ReplaceAllString(s, "…") }

// startupMessage is the fixed text of the error_logs row: it names the migration, never the cause.
func startupMessage(err error) string {
	var (
		baseline *BaselineMismatchError
		manual   *ManualPendingError
		sum      *ChecksumMismatchError
		failed   *MigrationError
	)
	switch {
	case errors.As(err, &baseline) && len(baseline.Missing) > 0:
		return fmt.Sprintf("la base no coincide con la línea base (%04d)", baseline.Missing[0].Version)
	case errors.Is(err, ErrLockTimeout):
		return "otra copia está migrando (tiempo agotado)"
	case errors.As(err, &manual):
		return fmt.Sprintf("migración %04d_%s es manual y está pendiente", manual.Version, manual.Name)
	case errors.As(err, &sum):
		return fmt.Sprintf("la huella de la %04d cambió", sum.Version)
	case errors.As(err, &failed):
		return fmt.Sprintf("no se aplicó la migración %04d_%s", failed.Version, failed.Name)
	}
	return "no se pudo poner la base al día"
}

// startupReportTimeout bounds the report: a start that is already failing must not hang on its own diagnosis.
const startupReportTimeout = 3 * time.Second

const startupEndpoint = "job:startup"

// ReportStartupFailure leaves a row in error_logs (endpoint job:startup, fixed message, no status, no account) so a
// failed deploy shows up next to the other errors. It does nothing when error_logs does not exist yet and never fails:
// whatever goes wrong here stays out of the way of the failure it reports. file and line are the caller's.
func ReportStartupFailure(ctx context.Context, pool execQuerier, err error) {
	_, file, line, ok := runtime.Caller(1)
	if !ok {
		file, line = "unknown", 0
	}
	reportStartupFailure(ctx, pool, err, file, line, startupReportTimeout)
}

func reportStartupFailure(ctx context.Context, pool execQuerier, err error, file string, line int, timeout time.Duration) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	var exists bool
	if pool.QueryRow(ctx, `SELECT to_regclass('public.error_logs') IS NOT NULL`).Scan(&exists) != nil || !exists {
		return
	}
	_, _ = pool.Exec(ctx, `INSERT INTO error_logs (message, endpoint, file, line) VALUES ($1, $2, $3, $4)`,
		startupMessage(err), startupEndpoint, file, line)
}

func isUnknownHost(err error) bool {
	var dns *net.DNSError
	return errors.As(err, &dns)
}
