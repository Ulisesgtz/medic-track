// Command migrate applies the schema migrations by hand (specs/091). The API does the same on every start; this is for the
// CI, scripts/e2e-local.sh and the owner:
//
//	migrate status                     what is applied and what is pending (reads only)
//	migrate apply [--include-manual]   bring the database up to date (go run ./cmd/migrate apply, from backend/)
//
// It reads DATABASE_URL and nothing else but MIGRATE_LOCK_TIMEOUT, and never prints the connection string. Exit code: 0 up
// to date, 1 a migration failed, a manual one is pending or status found a problem, 2 wrong use or no connection.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/migrate"
	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

const usage = "uso: migrate status | migrate apply [--include-manual]   (necesita DATABASE_URL)"

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	code := run(ctx, os.Args[1:], os.Getenv, os.Stdout, os.Stderr)
	stop()
	os.Exit(code)
}

func run(ctx context.Context, args []string, getenv func(string) string, stdout, stderr io.Writer) int {
	return runFS(ctx, migrations.FS, args, getenv, stdout, stderr)
}

// command is one subcommand once its arguments are parsed.
type command func(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS, lockTimeout time.Duration, stdout, stderr io.Writer) int

func runFS(ctx context.Context, fsys fs.FS, args []string, getenv func(string) string, stdout, stderr io.Writer) int {
	cmd, ok := parse(args)
	if !ok {
		fmt.Fprintln(stderr, usage)
		return 2
	}
	dsn := getenv("DATABASE_URL")
	if dsn == "" {
		fmt.Fprintln(stderr, "falta DATABASE_URL")
		return 2
	}
	lockTimeout, err := migrate.LockTimeoutFromEnv(getenv)
	if err != nil {
		fmt.Fprintln(stderr, err) // names the variable, never its value
		return 2
	}
	pool, err := connect(ctx, dsn)
	if err != nil {
		fmt.Fprintln(stderr, "no se pudo conectar a la base: "+migrate.ConnectionMessage(err))
		return 2
	}
	defer pool.Close()
	return cmd(ctx, pool, fsys, lockTimeout, stdout, stderr)
}

// parse turns the arguments into the command to run; false is wrong use.
func parse(args []string) (command, bool) {
	if len(args) < 1 {
		return nil, false
	}
	switch args[0] {
	case "status":
		return status, len(args) == 1
	case "apply":
		flags := flag.NewFlagSet("apply", flag.ContinueOnError)
		flags.SetOutput(io.Discard)
		includeManual := flags.Bool("include-manual", false, "")
		if err := flags.Parse(args[1:]); err != nil || flags.NArg() > 0 {
			return nil, false
		}
		return func(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS, lockTimeout time.Duration, stdout, stderr io.Writer) int {
			return apply(ctx, pool, fsys, lockTimeout, *includeManual, stdout, stderr)
		}, true
	}
	return nil, false
}

func apply(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS, lockTimeout time.Duration, includeManual bool, stdout, stderr io.Writer) int {
	logf := func(format string, a ...any) { fmt.Fprintf(stdout, format+"\n", a...) }
	opts := migrate.Options{LockTimeout: lockTimeout, IncludeManual: includeManual, Log: logf}
	if err := migrate.Up(ctx, pool, fsys, opts); err != nil {
		fmt.Fprintln(stderr, "migraciones: "+migrate.SafeMessage(err))
		return 1
	}
	return 0
}

// status prints one line per migration and what the next start would do. It only reads.
func status(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS, _ time.Duration, stdout, stderr io.Writer) int {
	rep, err := migrate.Status(ctx, pool, fsys)
	if err != nil {
		fmt.Fprintln(stderr, "migraciones: "+migrate.SafeMessage(err))
		return 2
	}
	printReport(stdout, rep)
	if rep.HasProblem() {
		return 1
	}
	return 0
}

var stateText = map[string]string{
	migrate.StateExecuted:      "aplicada",
	migrate.StateBaseline:      "reconocida (ya estaba)",
	migrate.StatePending:       "pendiente",
	migrate.StatePendingManual: "pendiente · MANUAL",
	migrate.StateChanged:       "CAMBIÓ (huella distinta)",
	migrate.StateNewer:         "más nueva que este código",
}

func printReport(w io.Writer, rep migrate.Report) {
	files := 0
	for _, l := range rep.Lines {
		fmt.Fprintf(w, "%-40s %-27s %s\n", fmt.Sprintf("%04d_%s", l.Version, l.Name), lineText(l), lineWhen(l))
		if l.State != migrate.StateNewer {
			files++
		}
	}
	fmt.Fprintf(w, "%d de %d pendientes\n", rep.Pending, files)
	if rep.WouldBaseline {
		fmt.Fprintf(w, "Al arrancar, el API reconocerá la 0001–%04d sin ejecutarlas y aplicará %d\n", migrate.BaselineVersion, rep.Pending)
	}
	if len(rep.BaselineMissing) > 0 {
		fmt.Fprintf(w, "No se reconocería: falta %s\n", strings.Join(rep.BaselineMissing, ", "))
	}
}

// lineText is the state in words; a baseline migration with no date has not been recorded yet.
func lineText(l migrate.Line) string {
	if l.State == migrate.StateBaseline && l.AppliedAt.IsZero() {
		return "se reconocerá (ya está)"
	}
	return stateText[l.State]
}

func lineWhen(l migrate.Line) string {
	if l.AppliedAt.IsZero() {
		return ""
	}
	return l.AppliedAt.Local().Format("2006-01-02 15:04")
}

// connectTimeout bounds opening the pool and the first answer, so a wrong port never hangs the command.
const connectTimeout = 15 * time.Second

// connect opens the pool and checks it answers; show its errors only through migrate.ConnectionMessage (they can carry the address).
func connect(ctx context.Context, dsn string) (*pgxpool.Pool, error) {
	ctx, cancel := context.WithTimeout(ctx, connectTimeout)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}
