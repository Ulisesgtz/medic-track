package cabinet

import (
	"context"

	"github.com/google/uuid"
)

// Service validates what the form sends and asks the repository. Who may do what is decided before (the route's level); the
// plan and the cap inside the repository's transaction.
type Service struct {
	repo *Repository
}

// NewService creates a cabinet Service.
func NewService(repo *Repository) *Service { return &Service{repo: repo} }

// List is the family's cabinet and whether the owner is on the paid plan (what adding needs).
func (s *Service) List(ctx context.Context, accountID uuid.UUID) ([]Item, bool, error) {
	items, err := s.repo.List(ctx, accountID)
	if err != nil {
		return nil, false, err
	}
	paid, err := s.repo.PaidPlan(ctx, accountID)
	return items, paid, err
}

// Get is one medicine of the family's cabinet.
func (s *Service) Get(ctx context.Context, accountID, itemID uuid.UUID) (Item, error) {
	return s.repo.Get(ctx, accountID, itemID)
}

// Create validates and adds a medicine; photoBase64 "" means no photo.
func (s *Service) Create(ctx context.Context, accountID, actor uuid.UUID, in Input, photoBase64 string) (Item, error) {
	clean, errs := Validate(in)
	var photo []byte
	if photoBase64 != "" {
		var perrs ValidationErrors
		photo, perrs = DecodePhoto(photoBase64)
		errs = append(errs, perrs...)
	}
	if len(errs) > 0 {
		return Item{}, errs
	}
	if s.repo.photos.Enabled() && len(photo) > 0 {
		// What would be refused is refused before uploading anything (specs/114); the transaction asks again with the lock.
		if err := s.repo.askRoom(ctx, accountID); err != nil {
			return Item{}, err
		}
	}
	saved, err := s.savePhoto(ctx, photo)
	if err != nil {
		return Item{}, err
	}
	id, err := s.repo.Create(ctx, accountID, actor, clean, saved)
	if err != nil {
		s.discard(ctx, saved)
		return Item{}, err
	}
	return s.repo.Get(ctx, accountID, id)
}

// Update validates and replaces a medicine. photoBase64 nil keeps the photo, "" removes it, anything else replaces it.
func (s *Service) Update(ctx context.Context, accountID, itemID, actor uuid.UUID, in Input, photoBase64 *string) (Item, error) {
	clean, errs := Validate(in)
	change := PhotoChange{Keep: photoBase64 == nil}
	if photoBase64 != nil && *photoBase64 == "" {
		change = PhotoChange{Remove: true}
	} else if photoBase64 != nil {
		photo, perrs := DecodePhoto(*photoBase64)
		errs = append(errs, perrs...)
		change = PhotoChange{Photo: Photo{Bytes: photo}}
	}
	if len(errs) > 0 {
		return Item{}, errs
	}
	var err error
	if change.Photo, err = s.savePhotoOfItem(ctx, accountID, itemID, change.Photo.Bytes); err != nil {
		return Item{}, err
	}
	if err := s.repo.Update(ctx, accountID, itemID, actor, clean, change); err != nil {
		s.discard(ctx, change.Photo)
		return Item{}, err
	}
	return s.repo.Get(ctx, accountID, itemID)
}

// savePhoto uploads the photo to the bucket BEFORE the transaction that records it (specs/084): if the bucket does not answer
// nothing is saved (photos.ErrStorageUnavailable). Without the bucket configured, or without a photo, nothing is uploaded.
func (s *Service) savePhoto(ctx context.Context, raw []byte) (Photo, error) {
	if !s.repo.photos.Enabled() || len(raw) == 0 {
		return Photo{Bytes: raw}, nil
	}
	ref, err := s.repo.photos.Save(ctx, raw)
	if err != nil {
		return Photo{}, err
	}
	return Photo{Bytes: raw, Ref: &ref}, nil
}

// savePhotoOfItem is savePhoto for an edit: nothing is uploaded for a medicine that is not there (specs/114).
func (s *Service) savePhotoOfItem(ctx context.Context, accountID, itemID uuid.UUID, raw []byte) (Photo, error) {
	if s.repo.photos.Enabled() && len(raw) > 0 {
		if _, err := s.repo.Get(ctx, accountID, itemID); err != nil {
			return Photo{}, err
		}
	}
	return s.savePhoto(ctx, raw)
}

// discard queues the object of a photo whose medicine was not saved.
func (s *Service) discard(ctx context.Context, p Photo) {
	if p.Ref != nil {
		s.repo.photos.Discard(ctx, p.Ref.Object)
	}
}

// Delete removes a medicine.
func (s *Service) Delete(ctx context.Context, accountID, itemID uuid.UUID) error {
	return s.repo.Delete(ctx, accountID, itemID)
}

// Photo is a medicine's image.
func (s *Service) Photo(ctx context.Context, accountID, itemID uuid.UUID) ([]byte, error) {
	return s.repo.Photo(ctx, accountID, itemID)
}
