// Command migrate applies the schema migrations by hand (specs/091). The API does the same on every start; this is for the
// CI, scripts/e2e-local.sh and the owner:
//
//	migrate apply [--include-manual]   bring the database up to date (go run ./cmd/migrate apply, from backend/)
//
// It reads DATABASE_URL and nothing else but MIGRATE_LOCK_TIMEOUT, and never prints the connection string. Exit code: 0 up
// to date, 1 a migration failed or a manual one is pending, 2 wrong use or no connection.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/signal"
	"syscall"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/migrate"
	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

const usage = "uso: migrate apply [--include-manual]   (necesita DATABASE_URL)"

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	code := run(ctx, os.Args[1:], os.Getenv, os.Stdout, os.Stderr)
	stop()
	os.Exit(code)
}

func run(ctx context.Context, args []string, getenv func(string) string, stdout, stderr io.Writer) int {
	return runFS(ctx, migrations.FS, args, getenv, stdout, stderr)
}

func runFS(ctx context.Context, fsys fs.FS, args []string, getenv func(string) string, stdout, stderr io.Writer) int {
	if len(args) < 1 || args[0] != "apply" {
		fmt.Fprintln(stderr, usage)
		return 2
	}
	flags := flag.NewFlagSet("apply", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	includeManual := flags.Bool("include-manual", false, "")
	if err := flags.Parse(args[1:]); err != nil || flags.NArg() > 0 {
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
		fmt.Fprintln(stderr, "no se pudo conectar a la base (revisa DATABASE_URL)")
		return 2
	}
	defer pool.Close()

	logf := func(format string, a ...any) { fmt.Fprintf(stdout, format+"\n", a...) }
	opts := migrate.Options{LockTimeout: lockTimeout, IncludeManual: *includeManual, Log: logf}
	if err := migrate.Up(ctx, pool, fsys, opts); err != nil {
		fmt.Fprintln(stderr, "migraciones: "+migrate.SafeMessage(err))
		return 1
	}
	return 0
}

// connect opens the pool and checks it answers; its errors are never shown (they can carry the address).
func connect(ctx context.Context, dsn string) (*pgxpool.Pool, error) {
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
