package documents

import (
	"context"
	"log"
	"time"

	"github.com/google/uuid"
)

// ExpiryInterval is how often the files that waited more than PendingTTL for their document are dropped.
const ExpiryInterval = 10 * time.Minute

const failureExpire = "expire"

// FailureReporter records a failure of a background process (satisfied by *jobreport.Reporter, `job:documents`). The messages are
// fixed: never a name, an object or an account.
type FailureReporter interface {
	Report(kind, message string, accountID *uuid.UUID)
	Recovered(kind string)
}

// Expirer is what the process needs of the repository.
type Expirer interface {
	ExpirePending(ctx context.Context, now time.Time) (int, error)
}

// RunExpiry drops the waiting files that were never attached (their objects are queued for deletion in the same transaction) right
// away and then every interval until ctx is done. A failure is reported as `job:documents` with a fixed message; shutdown is not one.
func RunExpiry(ctx context.Context, e Expirer, rep FailureReporter, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		n, err := e.ExpirePending(ctx, time.Now())
		if ctx.Err() != nil {
			return
		}
		reportOutcome(rep, n, err)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func reportOutcome(rep FailureReporter, dropped int, err error) {
	if err != nil {
		log.Printf("documents: dropping the waiting files failed: %v", err)
		if rep != nil {
			rep.Report(failureExpire, "documents job failed: could not drop the files waiting for a document", nil)
		}
		return
	}
	if rep != nil {
		rep.Recovered(failureExpire)
	}
	if dropped > 0 {
		log.Printf("documents: %d waiting files dropped", dropped)
	}
}
