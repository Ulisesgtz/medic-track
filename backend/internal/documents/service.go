package documents

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// Service holds the rules of the documents: validation first (before any transaction opens), then the repository, then what the
// actor can do. Every error is a fixed code; nothing the family wrote is repeated.
type Service struct {
	repo *Repository
	now  func() time.Time
}

// NewService creates a Service.
func NewService(repo *Repository) *Service { return &Service{repo: repo, now: time.Now} }

// SetNow replaces the clock (tests).
func (s *Service) SetNow(now func() time.Time) { s.now = now }

// Actor is who writes or reads: the session's account and whether it can do everything on the subject.
type Actor struct {
	AccountID uuid.UUID
	Full      bool
}

// UploadInput is one file to the waiting zone: what the app says it is (photo or pdf), its name and its bytes.
type UploadInput struct {
	Kind string
	Name string
	Data []byte
}

// Opened is a file ready to be sent: its bytes and its kind (jpeg, png, webp or pdf).
type Opened struct {
	Data []byte
	Kind string
}

func fileError(err error) error {
	switch err {
	case ErrFileRequired:
		return ValidationErrors{{Field: "file", Message: CodeRequired}}
	case ErrFileNotAllowed:
		return ValidationErrors{{Field: "file", Message: CodeNotAllowed}}
	case ErrFileTooLarge:
		return ValidationErrors{{Field: "file", Message: CodeTooLarge}}
	}
	return err
}

// Upload checks a file by its signature and size, asks the plan and the cap of waiting files, saves it encrypted in the bucket
// BEFORE the transaction and records it as waiting. If the record fails the object is discarded; if the bucket fails nothing is
// recorded (photos.ErrStorageUnavailable).
func (s *Service) Upload(ctx context.Context, subject Subject, actor Actor, in UploadInput) (Upload, error) {
	kind, err := DetectKind(in.Data, in.Kind)
	if err != nil {
		return Upload{}, fileError(err)
	}
	if !s.repo.StorageEnabled() {
		return Upload{}, photos.ErrStorageUnavailable
	}
	if err := s.askPlanAndRoom(ctx, subject, actor); err != nil {
		return Upload{}, err
	}
	ref, err := s.repo.photos.SaveFile(ctx, in.Data, kind)
	if err != nil {
		return Upload{}, err
	}
	u, err := s.repo.AddUpload(ctx, subject, actor.AccountID, ref, CleanFileName(in.Name, in.Kind))
	if err != nil {
		s.repo.photos.Discard(ctx, ref.Object)
		return Upload{}, err
	}
	return u, nil
}

// askPlanAndRoom is the cheap check before the bucket is used: the plan and the cap of waiting files. The writing transaction
// checks them again with the locks; this one only avoids spending the bucket on what would be refused.
func (s *Service) askPlanAndRoom(ctx context.Context, subject Subject, actor Actor) error {
	paid, err := s.repo.Paid(ctx, subject)
	if err != nil {
		return err
	}
	if !paid {
		return ErrPlanRequired
	}
	waiting, err := s.repo.CountPending(ctx, actor.AccountID)
	if err != nil {
		return err
	}
	if waiting >= MaxPending {
		return ErrLimitPending
	}
	return nil
}

// DeleteUpload takes back a file that has not been attached.
func (s *Service) DeleteUpload(ctx context.Context, subject Subject, actor Actor, id uuid.UUID) error {
	return s.repo.DeleteUpload(ctx, subject, actor.AccountID, id)
}

func parseUploads(raw []string) ([]uuid.UUID, error) {
	out := make([]uuid.UUID, 0, len(raw))
	for _, r := range raw {
		id, err := uuid.Parse(r)
		if err != nil {
			return nil, uploadInvalidErr
		}
		out = append(out, id)
	}
	return out, nil
}

// Create validates and saves a document with the writer's waiting files and its links.
func (s *Service) Create(ctx context.Context, subject Subject, actor Actor, in Input) (*Document, error) {
	c, errs := Validate(in, s.now())
	uploads, upErr := parseUploads(in.Uploads)
	if upErr != nil {
		errs = append(errs, httpx.FieldError{Field: "upload", Message: CodeInvalid})
	}
	if len(errs) > 0 {
		return nil, errs
	}
	if !s.repo.StorageEnabled() {
		return nil, photos.ErrStorageUnavailable
	}
	d, err := s.repo.Create(ctx, subject, actor.AccountID, c, uploads)
	if err != nil {
		return nil, err
	}
	s.decorate(ctx, subject, actor, d)
	return d, nil
}

// Update validates and corrects a document: the final lists of files and links, the version the writer saw. Invalid input never
// reaches the database.
func (s *Service) Update(ctx context.Context, subject Subject, actor Actor, id uuid.UUID, in Input) (*Document, error) {
	c, errs := Validate(in, s.now())
	if in.UploadsPresent || len(in.Uploads) > 0 {
		// `uploads` is how a new document brings its files; an edit sends the final list in `files` ({uploadId} attaches a waiting one).
		errs = append(errs, httpx.FieldError{Field: "uploads", Message: CodeNotAllowed})
	}
	items, err := ParseFiles(in.Files)
	if err != nil {
		errs = append(errs, httpx.FieldError{Field: "files", Message: CodeInvalid})
	}
	if len(errs) > 0 {
		return nil, errs
	}
	if !s.repo.StorageEnabled() {
		return nil, photos.ErrStorageUnavailable
	}
	d, err := s.repo.Update(ctx, subject, actor.AccountID, id, c, items, in.ExpectedVersion)
	if err != nil {
		return nil, err
	}
	s.decorate(ctx, subject, actor, d)
	return d, nil
}

// Delete removes a document for good, on any plan.
func (s *Service) Delete(ctx context.Context, subject Subject, _ Actor, id uuid.UUID) error {
	return s.repo.Delete(ctx, subject, id)
}

// decorate says what the actor can do with a document: write (they can do everything) and add (the plan).
func (s *Service) decorate(ctx context.Context, subject Subject, actor Actor, d *Document) {
	d.CanWrite = actor.Full
	d.PlanAllowsAdd, _ = s.repo.Paid(ctx, subject)
}

// List is the subject's documents with what the actor can do.
func (s *Service) List(ctx context.Context, subject Subject, actor Actor) (Listing, error) {
	paid, err := s.repo.Paid(ctx, subject)
	if err != nil {
		return Listing{}, err
	}
	docs, err := s.repo.List(ctx, subject)
	if err != nil {
		return Listing{}, err
	}
	return Listing{Documents: docs, CanWrite: actor.Full, PlanAllowsAdd: paid}, nil
}

// Get is one document with its links opened. Without the bucket and the key a document that has links cannot be opened (503).
func (s *Service) Get(ctx context.Context, subject Subject, actor Actor, id uuid.UUID) (*Document, error) {
	d, err := s.repo.Get(ctx, subject, id)
	if err != nil {
		return nil, err
	}
	s.decorate(ctx, subject, actor, d)
	return d, nil
}

// OpenFile is the bytes of one file of one document, decrypted from the bucket.
func (s *Service) OpenFile(ctx context.Context, subject Subject, documentID, fileID uuid.UUID) (Opened, error) {
	ref, err := s.repo.FileRef(ctx, subject, documentID, fileID)
	if err != nil {
		return Opened{}, err
	}
	data, err := s.repo.LoadFile(ctx, ref)
	if err != nil {
		return Opened{}, err
	}
	return Opened{Data: data, Kind: ref.Type}, nil
}
