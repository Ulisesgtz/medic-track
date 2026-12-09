package consultation

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// What the history's PDF (specs/050) needs from this package: the paid plan's rule under its own reason, the consultation read
// without its photo (the document asks for each photo apart), the photo alone, and the history's criteria rules.

// PlanLimitPDFExport is the reason the API sends when a free family asks for the history's PDF (specs/050).
const PlanLimitPDFExport = "pdf_export"

// PlanLimitDoctorLink is the reason the API sends when a free family asks for a read-only link for the doctor (specs/105).
const PlanLimitDoctorLink = "doctor_link"

// RequirePaid refuses with a *PlanLimitError{reason} unless the account that owns the child is on the paid plan.
// ErrChildNotFound if there is no such child.
func (r *Repository) RequirePaid(ctx context.Context, childID uuid.UUID, reason string) error {
	_, plan, err := accountPlanOf(ctx, r.pool, childID, false)
	if err != nil {
		return err
	}
	if plan != planPaid {
		return &PlanLimitError{Reason: reason}
	}
	return nil
}

// RequirePaidIn is RequirePaid read through a transaction the caller already holds (specs/105: Create locks the child's row and
// must read the plan on that same connection, not take a second one from the pool while it holds the first).
func (r *Repository) RequirePaidIn(ctx context.Context, tx pgx.Tx, childID uuid.UUID, reason string) error {
	_, plan, err := accountPlanOf(ctx, tx, childID, false)
	if err != nil {
		return err
	}
	if plan != planPaid {
		return &PlanLimitError{Reason: reason}
	}
	return nil
}

// SearchAfterPlan is Search for a caller that already checked the plan under its own reason (the PDF: pdf_export), so the
// plan is decided once and a plan that lapses in between can't answer with the history's reason.
func (r *Repository) SearchAfterPlan(ctx context.Context, childID uuid.UUID, s HistorySearch) ([]Consultation, error) {
	return r.search(ctx, childSubject(childID), s)
}

// SearchOwnAfterPlan is SearchAfterPlan over a person's own consultations (the PDF of their own history, specs/058).
func (r *Repository) SearchOwnAfterPlan(ctx context.Context, accountID uuid.UUID, s HistorySearch) ([]Consultation, error) {
	return r.search(ctx, personSubject(accountID), s)
}

// RequirePaidPerson refuses with a *PlanLimitError{reason} unless a person's own things are on the paid plan (their account's
// or a paying family's, specs/058). ErrAccountNotFound if there is no such account.
func (r *Repository) RequirePaidPerson(ctx context.Context, accountID uuid.UUID, reason string) error {
	paid, err := personalPlanOf(ctx, r.pool, accountID, false)
	if err != nil {
		return err
	}
	if !paid {
		return &PlanLimitError{Reason: reason}
	}
	return nil
}

// Photo is the consultation's prescription photo alone; see Repository.Photo.
func (s *Service) Photo(ctx context.Context, id uuid.UUID) ([]byte, error) {
	return s.repo.Photo(ctx, id)
}

// ValidateHistorySearch is the history's criteria rules (specs/031), for the PDF's «Usar los filtros del historial».
func ValidateHistorySearch(in HistorySearch) (HistorySearch, ValidationErrors) {
	return validateHistorySearch(in)
}

// ParseDay reads a "YYYY-MM-DD" day; empty is nil.
func ParseDay(value string) (*time.Time, error) { return parseSearchDate(value) }

// GetByIDWithoutPhoto is GetByID without reading the prescription photo (which can weigh megabytes).
func (r *Repository) GetByIDWithoutPhoto(ctx context.Context, id uuid.UUID) (*Consultation, error) {
	return r.getByID(ctx, id, false)
}

// Photo is the consultation's prescription photo; empty if it was saved without one. ErrConsultationNotFound if it doesn't exist.
func (r *Repository) Photo(ctx context.Context, id uuid.UUID) ([]byte, error) {
	var photo []byte
	var stored storedPhoto
	err := r.pool.QueryRow(ctx, `SELECT photo, photo_object, photo_size, photo_type FROM consultations WHERE id = $1`, id).
		Scan(&photo, &stored.object, &stored.size, &stored.kind)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrConsultationNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading the prescription photo: %w", err)
	}
	if ref := stored.ref(); ref != nil {
		return r.photos.Load(ctx, *ref) // photos.ErrStorageUnavailable when the bucket does not answer
	}
	return photo, nil
}

type photoResponse struct {
	// PhotoBase64 is the prescription photo; empty when the consultation was saved without one.
	PhotoBase64 string `json:"photoBase64"`
} // @name ConsultationPhotoResponse

// GetPhoto handles GET /consultations/{consultationId}/photo (specs/050).
//
//	@Summary		The prescription photo of a consultation
//	@Description	Only the photo, for the history's PDF, which asks for each photo apart instead of all of them in one answer.
//	@Tags			consultations
//	@Produce		json
//	@Param			consultationId	path		string	true	"Consultation UUID"
//	@Success		200				{object}	photoResponse
//	@Failure		404				{object}	consultationNotFoundResponseDoc	"No consultation exists for this id"
//	@Security		ClerkSession
//	@Failure		401				{object}	sessionErrorResponseDoc	"No valid Clerk session"
//	@Failure		403				{object}	sessionErrorResponseDoc	"The session does not own this resource"
//	@Failure		503	{object}	photoUnavailableDoc	"The photo storage did not answer"
//	@Router			/consultations/{consultationId}/photo [get]
func (h *Handler) GetPhoto(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "consultationId"))
	if err != nil {
		h.responder.WriteJSON(r.Context(), w, http.StatusNotFound, consultationNotFoundBody(), nil)
		return
	}
	photo, err := h.service.Photo(r.Context(), id)
	if errors.Is(err, ErrConsultationNotFound) {
		h.responder.WriteJSON(r.Context(), w, http.StatusNotFound, consultationNotFoundBody(), nil)
		return
	}
	if errors.Is(err, photos.ErrStorageUnavailable) {
		h.responder.WriteJSON(r.Context(), w, http.StatusServiceUnavailable, photos.UnavailableBody(), nil)
		return
	}
	if err != nil {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not read the photo", nil)
		return
	}
	h.responder.WriteJSON(r.Context(), w, http.StatusOK, photoResponse{PhotoBase64: base64.StdEncoding.EncodeToString(photo)}, nil)
}
