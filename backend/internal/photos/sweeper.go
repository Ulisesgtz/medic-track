package photos

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

const (
	// SweepInterval is how often the bucket is compared with the database.
	SweepInterval = 24 * time.Hour
	// OrphanAge: an object younger than this is never an orphan (its transaction may still be running).
	OrphanAge  = 24 * time.Hour
	sweepBatch = 500
)

// Sweeper queues for deletion the objects of the bucket that no table names (FR-011): the ones a failed transaction left behind
// when the best-effort discard missed them.
type Sweeper struct {
	Pool     *pgxpool.Pool
	Store    objectstore.Store
	Reporter FailureReporter
	Now      func() time.Time
}

// Sweep lists the bucket and queues the orphans older than OrphanAge. It returns how many it queued.
func (s *Sweeper) Sweep(ctx context.Context) (int, error) {
	objects, err := s.Store.List(ctx, ObjectPrefix)
	if err != nil {
		return 0, fmt.Errorf("listing the photo objects")
	}
	now := time.Now
	if s.Now != nil {
		now = s.Now
	}
	cutoff := now().Add(-OrphanAge)
	var old []string
	for _, o := range objects {
		if !o.Modified.IsZero() && o.Modified.Before(cutoff) {
			old = append(old, o.Key)
		}
	}
	queued := 0
	for start := 0; start < len(old); start += sweepBatch {
		end := min(start+sweepBatch, len(old))
		tag, err := s.Pool.Exec(ctx, `
			INSERT INTO photo_object_deletions (object_key)
			SELECT k FROM unnest($1::text[]) AS k
			WHERE NOT EXISTS (SELECT 1 FROM consultations WHERE photo_object = k)
			  AND NOT EXISTS (SELECT 1 FROM vaccine_card_photos WHERE photo_object = k)
			  AND NOT EXISTS (SELECT 1 FROM medicine_cabinet_items WHERE photo_object = k)
			  AND NOT EXISTS (SELECT 1 FROM document_files WHERE photo_object = k)
			ON CONFLICT DO NOTHING`, old[start:end])
		if err != nil {
			return queued, fmt.Errorf("queuing the orphan photo objects")
		}
		queued += int(tag.RowsAffected())
	}
	return queued, nil
}

// Run sweeps right away and then every interval until ctx is done.
func (s *Sweeper) Run(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		queued, err := s.Sweep(ctx)
		switch {
		case ctx.Err() != nil:
			return
		case err != nil:
			s.Reporter.Report("sweep", "photo sweep failed: "+err.Error(), nil)
		default:
			s.Reporter.Recovered("sweep")
			if queued > 0 {
				log.Printf("photos: %d orphan objects queued for deletion", queued)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
