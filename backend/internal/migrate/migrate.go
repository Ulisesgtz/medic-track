package migrate

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Options tunes Up.
type Options struct {
	// LockTimeout is how long to wait for another copy that is migrating (DefaultLockTimeout when zero).
	LockTimeout time.Duration
	// Log receives one line per event, in Spanish. Never gets a connection string. Nil = silent.
	Log func(format string, args ...any)
	// IncludeManual also applies the migrations marked -- peditrack:manual.
	IncludeManual bool

	lockPoll time.Duration // for tests; lockPollInterval when zero
}

func (o Options) logf(format string, args ...any) {
	if o.Log != nil {
		o.Log(format, args...)
	}
}

func (o Options) timeout() time.Duration { return orDefault(o.LockTimeout, DefaultLockTimeout) }

func (o Options) poll() time.Duration { return orDefault(o.lockPoll, lockPollInterval) }

func orDefault(d, fallback time.Duration) time.Duration {
	if d > 0 {
		return d
	}
	return fallback
}

// Up applies, in order, every migration of fsys that the database does not have yet. It is safe to run on every start
// and from several copies at once: the first to take the lock migrates, the rest find nothing left to do.
func Up(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS, opts Options) error {
	migs, err := Load(fsys)
	if err != nil {
		return err
	}
	pc, err := pool.Acquire(ctx)
	if err != nil {
		return fmt.Errorf("opening a connection to migrate: %w", err)
	}
	defer pc.Release()
	conn := pc.Conn()

	// The lock comes first: two copies creating the registry at once would collide on the table's own type.
	release, err := acquireLock(ctx, conn, opts.timeout(), opts.poll())
	if err != nil {
		return err
	}
	defer release()

	return upLocked(ctx, conn, migs, opts)
}

// upLocked is Up with the lock held: it reads the registry again (another copy may have just finished) and applies.
func upLocked(ctx context.Context, conn *pgx.Conn, migs []Migration, opts Options) error {
	if err := ensureRegistry(ctx, conn); err != nil {
		return err
	}
	applied, err := readRegistryOrBaseline(ctx, conn, migs, opts)
	if err != nil {
		return err
	}
	if err := verifyChecksums(migs, applied); err != nil {
		return err
	}
	for _, v := range unknownVersions(migs, applied) {
		opts.logf("migraciones: la base tiene la %04d, que este código no conoce (¿se desplegó una versión anterior?)", v)
	}
	for _, m := range pending(migs, applied) {
		if m.Manual && !opts.IncludeManual {
			// What came before is already applied; nothing after a manual migration runs until the owner applies it.
			return &ManualPendingError{Version: m.Version, Name: m.Name}
		}
		if err := applyLogged(ctx, conn, m, opts); err != nil {
			return err
		}
	}
	opts.logf("migraciones: al día (%d)", len(migs))
	return nil
}

// readRegistryOrBaseline reads the registry; if it is empty and the database is DEV's (spec 091 baseline) it records
// migrations 0001..BaselineVersion first and reads again. A registry that has rows never evaluates the baseline.
func readRegistryOrBaseline(ctx context.Context, conn *pgx.Conn, migs []Migration, opts Options) (map[int]Applied, error) {
	applied, err := readRegistry(ctx, conn)
	if err != nil || len(applied) > 0 {
		return applied, err
	}
	recorded, err := recognizeBaseline(ctx, conn, migs, opts)
	if err != nil || !recorded {
		return applied, err
	}
	return readRegistry(ctx, conn)
}

// verifyChecksums refuses to go on when a registered migration's file is not the one that was applied (FR-009): the fix
// is a new migration, never an edit.
func verifyChecksums(migs []Migration, applied map[int]Applied) error {
	for _, m := range migs {
		if a, ok := applied[m.Version]; ok && a.Checksum != m.Checksum {
			return &ChecksumMismatchError{Version: m.Version, Name: m.Name}
		}
	}
	return nil
}

func applyLogged(ctx context.Context, conn *pgx.Conn, m Migration, opts Options) error {
	start := time.Now()
	if err := applyOne(ctx, conn, m); err != nil {
		return err
	}
	opts.logf("migraciones: aplicada %s (%d ms)", m.Label(), time.Since(start).Milliseconds())
	return nil
}

// pending is the migrations with no registry row, in ascending order (migs already is).
func pending(migs []Migration, applied map[int]Applied) []Migration {
	var out []Migration
	for _, m := range migs {
		if _, ok := applied[m.Version]; !ok {
			out = append(out, m)
		}
	}
	return out
}

// unknownVersions are the registry versions with no file: the database is newer than this code.
func unknownVersions(migs []Migration, applied map[int]Applied) []int {
	known := make(map[int]bool, len(migs))
	for _, m := range migs {
		known[m.Version] = true
	}
	var out []int
	for v := range applied {
		if !known[v] {
			out = append(out, v)
		}
	}
	sort.Ints(out)
	return out
}

// LockTimeoutFromEnv reads MIGRATE_LOCK_TIMEOUT (a Go duration); empty means DefaultLockTimeout and an invalid or
// non-positive value is an error, so a typo stops the start instead of silently waiting the default.
func LockTimeoutFromEnv(getenv func(string) string) (time.Duration, error) {
	raw := getenv("MIGRATE_LOCK_TIMEOUT")
	if raw == "" {
		return DefaultLockTimeout, nil
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d <= 0 {
		return 0, errors.New("MIGRATE_LOCK_TIMEOUT must be a positive duration such as 2m or 90s")
	}
	return d, nil
}
