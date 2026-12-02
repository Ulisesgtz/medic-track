package migrate

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// lockKey is the advisory lock that serializes migrators: the bytes "peditrk1" as an int64. It is a session lock, so
// Postgres frees it by itself if the connection that holds it dies.
const lockKey int64 = 0x7065646974726b31

const (
	// DefaultLockTimeout is how long a copy waits for another one that is migrating.
	DefaultLockTimeout = 2 * time.Minute
	lockPollInterval   = time.Second
)

// ErrLockTimeout means another copy kept the migration lock for longer than the timeout.
var ErrLockTimeout = errors.New("another copy has been migrating for longer than the timeout")

// acquireLock polls pg_try_advisory_lock on conn every poll until it gets it, the timeout passes (*LockTimeoutError, which is ErrLockTimeout) or ctx
// ends. The returned release unlocks it; closing conn frees it as well.
func acquireLock(ctx context.Context, conn *pgx.Conn, timeout, poll time.Duration) (func(), error) {
	deadline := time.Now().Add(timeout)
	for {
		var got bool
		if err := conn.QueryRow(ctx, `SELECT pg_try_advisory_lock($1)`, lockKey).Scan(&got); err != nil {
			return nil, fmt.Errorf("taking the migration lock: %w", err)
		}
		if got {
			return func() { releaseLock(conn) }, nil
		}
		if time.Now().Add(poll).After(deadline) {
			return nil, &LockTimeoutError{After: timeout}
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(poll):
		}
	}
}

// releaseLock uses a context of its own: the caller's may already be cancelled (a shutdown), and a lock left on a pooled
// connection would only be freed when the connection closes.
func releaseLock(conn *pgx.Conn) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, _ = conn.Exec(ctx, `SELECT pg_advisory_unlock($1)`, lockKey)
}
