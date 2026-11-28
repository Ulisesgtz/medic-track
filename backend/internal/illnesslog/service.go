package illnesslog

import (
	"context"
	"time"

	"github.com/google/uuid"
)

// Service holds the rules of the log: validation first (before any transaction opens), then the repository, then what the actor
// can do with each entry.
type Service struct {
	repo *Repository
	now  func() time.Time
}

// NewService creates a Service.
func NewService(repo *Repository) *Service { return &Service{repo: repo, now: time.Now} }

// SetNow replaces the clock (tests).
func (s *Service) SetNow(now func() time.Time) { s.now = now }

// canEdit is whether the actor can correct and delete an entry: they can do everything, or they wrote it.
func canEdit(a Actor, e Entry) bool {
	return a.Full || (e.CreatedByID != nil && *e.CreatedByID == a.AccountID && a.AccountID != uuid.Nil)
}

// Create validates and writes an entry down. Every plan.
func (s *Service) Create(ctx context.Context, subject Subject, actor Actor, in Input) (*Entry, error) {
	c, errs := Validate(in, s.now())
	if len(errs) > 0 {
		return nil, errs
	}
	e, err := s.repo.Create(ctx, subject, actor.AccountID, c)
	if err != nil {
		return nil, err
	}
	e.CanEdit = canEdit(actor, *e)
	return e, nil
}

// List is a page of the subject's entries. Every plan.
func (s *Service) List(ctx context.Context, subject Subject, actor Actor, q ListQuery) (Page, error) {
	p, err := s.repo.List(ctx, subject, q)
	if err != nil {
		return Page{}, err
	}
	for i := range p.Entries {
		p.Entries[i].CanEdit = canEdit(actor, p.Entries[i])
	}
	return p, nil
}
