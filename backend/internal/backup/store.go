package backup

import (
	"time"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

// Object is one copy in the storage.
type Object = objectstore.Object

// ErrNotFound is what a store answers for a key it doesn't have.
var ErrNotFound = objectstore.ErrNotFound

// NewR2Store is the client of the backups bucket: three tries and 5 s between them to download (the policy since spec 069).
func NewR2Store(cfg Config) (*objectstore.R2, error) {
	return objectstore.NewR2(cfg.R2AccountID, cfg.R2AccessKeyID, cfg.R2SecretKey, cfg.Bucket,
		objectstore.RetryPolicy{Tries: 3, Wait: 5 * time.Second})
}
