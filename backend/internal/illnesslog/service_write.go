package illnesslog

import (
	"context"

	"github.com/google/uuid"
)

// Update validates and replaces an entry. The actor may change it if they can do everything or wrote it; the repository decides
// that with the entry locked. Every plan.
func (s *Service) Update(ctx context.Context, subject Subject, actor Actor, id uuid.UUID, in Input) (*Entry, error) {
	c, errs := Validate(in, s.now())
	if len(errs) > 0 {
		return nil, errs
	}
	e, err := s.repo.Update(ctx, subject, actor, id, in.ExpectedVersion, c)
	if err != nil {
		return nil, err
	}
	e.CanEdit = canEdit(actor, *e)
	return e, nil
}

// Delete removes an entry for real. Every plan.
func (s *Service) Delete(ctx context.Context, subject Subject, actor Actor, id uuid.UUID, expectedVersion int) error {
	return s.repo.Delete(ctx, subject, actor, id, expectedVersion)
}

// Chart is the temperatures written down inside the period. The plan is decided FIRST: without the paid plan nothing is read
// (ErrPlanRequired) and no data leaves the server. With both bounds the period is at most MaxChartSpan.
func (s *Service) Chart(ctx context.Context, subject Subject, q ChartQuery) (Chart, error) {
	paid, err := s.repo.Paid(ctx, subject)
	if err != nil {
		return Chart{}, err
	}
	if !paid {
		return Chart{}, ErrPlanRequired
	}
	if q.From != nil && q.To != nil {
		if q.To.Before(*q.From) {
			return Chart{}, ValidationErrors{{Field: "to", Message: CodeInvalid}}
		}
		if q.To.Sub(*q.From) > MaxChartSpan {
			return Chart{}, ValidationErrors{{Field: "to", Message: CodeOutOfRange}}
		}
	}
	return s.repo.ChartPoints(ctx, subject, q)
}
