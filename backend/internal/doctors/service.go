package doctors

import (
	"context"
	"time"

	"github.com/google/uuid"
)

// Service validates what the form sends and asks the repository. Who may do what is decided before (the route's level); the
// cap inside the repository's transaction. There is no plan: the directory is free for every family (Principio IV).
type Service struct {
	repo *Repository
}

// NewService creates a doctors Service.
func NewService(repo *Repository) *Service { return &Service{repo: repo} }

// List is the family's directory.
func (s *Service) List(ctx context.Context, ownerID uuid.UUID) ([]Doctor, error) {
	return s.repo.List(ctx, ownerID)
}

// Get is one doctor.
func (s *Service) Get(ctx context.Context, doctorID uuid.UUID) (Doctor, error) {
	return s.repo.Get(ctx, doctorID)
}

// Linked is what is linked to the doctor and the actor may open (specs/099 research R3).
func (s *Service) Linked(ctx context.Context, doctorID, actor uuid.UUID) ([]LinkedAppointment, []LinkedConsultation, error) {
	return s.repo.Linked(ctx, doctorID, actor, time.Now())
}

// UnlinkedNames are the names written in consultations that link to no doctor (specs/099 R8).
func (s *Service) UnlinkedNames(ctx context.Context, ownerID, actor uuid.UUID) ([]UnlinkedName, error) {
	return s.repo.UnlinkedNames(ctx, ownerID, actor)
}

// Create validates and adds a doctor, linking the consultations and appointments asked for that the actor may change.
func (s *Service) Create(ctx context.Context, ownerID, actor uuid.UUID, in Input, linkConsultations, linkAppointments []uuid.UUID) (Doctor, Linked, error) {
	clean, errs := Validate(in)
	if len(errs) > 0 {
		return Doctor{}, Linked{}, errs
	}
	return s.repo.Create(ctx, ownerID, actor, clean, linkConsultations, linkAppointments)
}

// Update validates and replaces a doctor.
func (s *Service) Update(ctx context.Context, doctorID, actor uuid.UUID, in Input) (Doctor, error) {
	clean, errs := Validate(in)
	if len(errs) > 0 {
		return Doctor{}, errs
	}
	return s.repo.Update(ctx, doctorID, actor, clean)
}

// Delete removes a doctor.
func (s *Service) Delete(ctx context.Context, doctorID uuid.UUID) error {
	return s.repo.Delete(ctx, doctorID)
}
