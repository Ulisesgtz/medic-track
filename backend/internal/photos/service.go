package photos

import (
	"bytes"
	"context"
	"errors"
	"io"
	"time"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Ulisesgtz/medic-track/backend/internal/imagecheck"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

// ObjectPrefix starts the name of every photo object.
const ObjectPrefix = "p/"

// MaxSealedBytes bounds what a download reads: a 10 MiB document (the largest the app stores) plus the age header, with room.
const MaxSealedBytes = 12 << 20

var (
	// ErrStorageUnavailable: the bucket did not answer, or what it holds does not open (altered, wrong key). The caller says
	// «could not save» or «could not load», never why.
	ErrStorageUnavailable = errors.New("photo storage unavailable")
	// ErrNotAnImage: the bytes are not a photo the app accepts.
	ErrNotAnImage = errors.New("not an accepted image")
)

// Execer is the database as the queue needs it: a pool or a transaction.
type Execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// Service saves and loads photos. A nil *Service is the «photos stay in the database» of every environment without the
// configuration: Enabled is false and the repositories keep using their bytea.
type Service struct {
	store     objectstore.Store
	recipient age.Recipient
	ids       []age.Identity
	db        Execer // where Discard queues
	timeout   time.Duration
	retryWait time.Duration
	newName   func() string
	now       func() time.Time
	cap       *dailyCap // nil = no daily cap
}

// NewService builds the service: the first identity encrypts what is new and all of them open. db may be nil (no Discard).
func NewService(store objectstore.Store, db Execer, identities []*age.X25519Identity) *Service {
	ids := make([]age.Identity, len(identities))
	for i, id := range identities {
		ids[i] = id
	}
	return &Service{
		store: store, recipient: identities[0].Recipient(), ids: ids, db: db,
		timeout: 10 * time.Second, retryWait: 200 * time.Millisecond,
		newName: func() string { return ObjectPrefix + uuid.NewString() },
		now:     time.Now,
	}
}

// Enabled tells whether photos go to the bucket. Safe on nil.
func (s *Service) Enabled() bool { return s != nil }

// Save encrypts a photo and uploads it under a new opaque name. It runs BEFORE the transaction that records the reference: if
// it fails nothing was saved (ErrStorageUnavailable), and if the transaction fails afterwards the caller discards the object.
func (s *Service) Save(ctx context.Context, img []byte) (Ref, error) {
	kind := imagecheck.Kind(img)
	if kind == "" {
		return Ref{}, ErrNotAnImage
	}
	return s.SaveFile(ctx, img, kind)
}

// SaveFile is Save for a file whose caller already checked its signature and decided its kind (a document's PDF or photo): it
// encrypts and uploads with the same time limit, and answers ErrStorageUnavailable when the bucket does not. It is the one
// door into the bucket, so the daily cap lives here (ErrDailyLimit).
func (s *Service) SaveFile(ctx context.Context, data []byte, kind string) (Ref, error) {
	sealed, err := Seal(data, s.recipient)
	if err != nil {
		return Ref{}, ErrStorageUnavailable
	}
	giveBack, err := s.reserve(int64(len(sealed)))
	if err != nil {
		return Ref{}, err
	}
	name := s.newName()
	ctx, cancel := context.WithTimeout(ctx, s.timeout)
	defer cancel()
	if err := s.store.Put(ctx, name, bytes.NewReader(sealed), int64(len(sealed))); err != nil {
		if ctx.Err() != nil {
			// Cut by the deadline or by the client leaving: the object may be there. Its bytes stay counted and its name is queued
			// (Discard detaches from the ended context).
			s.Discard(ctx, name)
		} else {
			giveBack()
		}
		return Ref{}, ErrStorageUnavailable
	}
	return Ref{Object: name, Size: len(data), Type: kind}, nil
}

// SealText encrypts a short text (a document's link) with the same recipient as the photos: the database never holds it in the
// clear. OpenText opens it with any of the identities, so a rotated key still reads what the old one sealed.
func (s *Service) SealText(text string) ([]byte, error) {
	return Seal([]byte(text), s.recipient)
}

// OpenText is the reverse of SealText.
func (s *Service) OpenText(sealed []byte) (string, error) {
	plain, err := Open(sealed, s.ids)
	if err != nil {
		return "", err
	}
	return string(plain), nil
}

// Load downloads and decrypts a photo, with a short timeout and one more try.
func (s *Service) Load(ctx context.Context, ref Ref) ([]byte, error) {
	if !s.Enabled() {
		return nil, ErrStorageUnavailable
	}
	sealed, err := s.fetch(ctx, ref.Object)
	if err != nil {
		return nil, ErrStorageUnavailable
	}
	plain, err := Open(sealed, s.ids)
	if err != nil || len(plain) != ref.Size {
		return nil, ErrStorageUnavailable
	}
	return plain, nil
}

// fetch reads an object whole, trying twice.
func (s *Service) fetch(ctx context.Context, name string) ([]byte, error) {
	var err error
	for try := 0; try < 2; try++ {
		var b []byte
		if b, err = s.fetchOnce(ctx, name); err == nil {
			return b, nil
		}
		if errors.Is(err, objectstore.ErrNotFound) || !objectstore.Sleep(ctx, s.retryWait) {
			break
		}
	}
	return nil, err
}

func (s *Service) fetchOnce(ctx context.Context, name string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, s.timeout)
	defer cancel()
	r, err := s.store.Get(ctx, name)
	if err != nil {
		return nil, err
	}
	defer r.Close()
	return io.ReadAll(io.LimitReader(r, MaxSealedBytes))
}

// Read is the photo of a row that may hold it in the bucket (ref) or still in the database (legacy bytes, during the move).
func (s *Service) Read(ctx context.Context, ref *Ref, legacy []byte) ([]byte, error) {
	if ref == nil {
		return legacy, nil
	}
	return s.Load(ctx, *ref)
}

// Discard queues an object whose reference never made it to the database (best effort: the sweep catches what this misses).
func (s *Service) Discard(ctx context.Context, name string) {
	if s == nil || s.db == nil || name == "" {
		return
	}
	_ = Enqueue(context.WithoutCancel(ctx), s.db, name)
}

// Enqueue puts an object in the queue of deletions, in the same transaction that stops using it.
func Enqueue(ctx context.Context, db Execer, name string) error {
	_, err := db.Exec(ctx, `INSERT INTO photo_object_deletions (object_key) VALUES ($1) ON CONFLICT DO NOTHING`, name)
	return err
}
