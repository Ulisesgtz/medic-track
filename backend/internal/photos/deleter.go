package photos

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

const (
	// DeleterInterval is how often the queue of deletions is worked.
	DeleterInterval = time.Minute
	// DeleterBatch is how many objects one pass takes.
	DeleterBatch = 100
	// MaxRetryWait caps the growing wait after a failed delete.
	MaxRetryWait = time.Hour
)

// FailureReporter records a failure of a background process (satisfied by *jobreport.Reporter, `job:photos`). Messages carry
// counts only: never the name of an object.
type FailureReporter interface {
	Report(kind, message string, accountID *uuid.UUID)
	Recovered(kind string)
}

// Deleter applies the queue of deletions: an object nothing uses any more (replaced, removed, purged) goes from the bucket and
// then from the queue; a failure leaves it queued with a growing wait.
type Deleter struct {
	Pool     *pgxpool.Pool
	Store    objectstore.Store
	Reporter FailureReporter
	Now      func() time.Time
}

// Tick works one batch. It returns how many objects went and how many failed.
func (d *Deleter) Tick(ctx context.Context) (deleted, failed int, err error) {
	tx, err := d.Pool.Begin(ctx)
	if err != nil {
		return 0, 0, fmt.Errorf("opening the deletions transaction")
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	rows, err := tx.Query(ctx, `
		SELECT object_key, attempts FROM photo_object_deletions
		WHERE due_at <= now() ORDER BY due_at LIMIT $1 FOR UPDATE SKIP LOCKED`, DeleterBatch)
	if err != nil {
		return 0, 0, fmt.Errorf("reading the deletions queue")
	}
	type job struct {
		key      string
		attempts int
	}
	var jobs []job
	for rows.Next() {
		var j job
		if err := rows.Scan(&j.key, &j.attempts); err != nil {
			rows.Close()
			return 0, 0, fmt.Errorf("reading the deletions queue")
		}
		jobs = append(jobs, j)
	}
	rows.Close()
	if rows.Err() != nil {
		return 0, 0, fmt.Errorf("reading the deletions queue")
	}
	for _, j := range jobs {
		if err := d.Store.Delete(ctx, j.key); err != nil {
			failed++
			_, err = tx.Exec(ctx, `UPDATE photo_object_deletions SET attempts = attempts + 1,
				due_at = now() + make_interval(secs => $2) WHERE object_key = $1`, j.key, retryWait(j.attempts).Seconds())
		} else {
			deleted++
			_, err = tx.Exec(ctx, `DELETE FROM photo_object_deletions WHERE object_key = $1`, j.key)
		}
		if err != nil {
			return 0, 0, fmt.Errorf("updating the deletions queue")
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, 0, fmt.Errorf("closing the deletions transaction")
	}
	return deleted, failed, nil
}

// retryWait is how long a failed delete waits: 30 s, then double, up to MaxRetryWait.
func retryWait(attempts int) time.Duration {
	if attempts > 7 {
		return MaxRetryWait
	}
	w := 30 * time.Second << attempts
	if w > MaxRetryWait {
		return MaxRetryWait
	}
	return w
}

// Run works the queue every interval until ctx is done; a failure is reported (kind "delete") and a clean pass says it
// recovered. A failure caused by the server shutting down is not one.
func (d *Deleter) Run(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		d.report("delete", func() (int, error) {
			_, failed, err := d.Tick(ctx)
			return failed, err
		}, ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// report runs one pass of a process and tells the reporter how it went: fixed messages with counts, nothing else.
func (d *Deleter) report(kind string, pass func() (int, error), ctx context.Context) {
	failed, err := pass()
	switch {
	case ctx.Err() != nil:
		return
	case err != nil:
		log.Printf("photos: %s: %v", kind, err)
		d.Reporter.Report(kind, "photo "+kind+" failed: the queue could not be worked", nil)
	case failed > 0:
		d.Reporter.Report(kind, fmt.Sprintf("photo %s failed: %d objects could not be removed", kind, failed), nil)
	default:
		d.Reporter.Recovered(kind)
	}
}
