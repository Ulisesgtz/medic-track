package consultation

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// asNeededItemResponse is one «en caso de» medication in use in the block of a child or a person.
type asNeededItemResponse struct {
	MedicationID     string `json:"medicationId" example:"a1b2c3d4-0000-0000-0000-000000000000"`
	ConsultationID   string `json:"consultationId" example:"a1b2c3d4-0000-0000-0000-000000000001"`
	DoctorName       string `json:"doctorName" example:"Dra. Pérez"`
	ConsultationDate string `json:"consultationDate" example:"2026-11-28"`
	Name             string `json:"name" example:"Motrin 5 ml"`
	Indication       string `json:"indication" example:"en caso de fiebre"`
	// Last is the most recent registered dose; null while none was registered.
	Last  *givenDoseResponse `json:"last"`
	Count int                `json:"count" example:"3"`
} // @name AsNeededItemResponse

type asNeededListResponse struct {
	Items []asNeededItemResponse `json:"items"`
} // @name AsNeededListResponse

func toAsNeededListResponse(items []AsNeededItem, v viewer) asNeededListResponse {
	out := asNeededListResponse{Items: make([]asNeededItemResponse, 0, len(items))}
	for _, it := range items {
		resp := asNeededItemResponse{
			MedicationID:     it.MedicationID.String(),
			ConsultationID:   it.ConsultationID.String(),
			DoctorName:       it.DoctorName,
			ConsultationDate: it.ConsultationDate.Format(time.DateOnly),
			Name:             it.Name,
			Indication:       it.Indication,
			Count:            it.Count,
		}
		if it.Last != nil {
			last := toGivenDoseResponse(*it.Last, v)
			resp.Last = &last
		}
		out.Items = append(out.Items, resp)
	}
	return out
}

// ListAsNeededForChild handles GET /children/{childId}/as-needed (specs/095).
//
//	@Summary		A child's «en caso de» medications in use
//	@Description	The medications of kind as_needed not yet ended, of the child's consultations that keep registrations (not
//	@Description	record-only), with the last registered dose and how many there are. The most recently given first. The app
//	@Description	only lists what the family registered; it never says when the next one could be.
//	@Tags			consultations
//	@Produce		json
//	@Param			childId	path		string	true	"Child UUID"
//	@Success		200		{object}	asNeededListResponse
//	@Failure		404		{object}	childNotFoundResponseDoc	"Malformed child id"
//	@Security		ClerkSession
//	@Failure		401		{object}	sessionErrorResponseDoc	"No valid Clerk session"
//	@Failure		403		{object}	sessionErrorResponseDoc	"The session cannot see this child"
//	@Router			/children/{childId}/as-needed [get]
func (h *Handler) ListAsNeededForChild(w http.ResponseWriter, r *http.Request) {
	childID, err := uuid.Parse(chi.URLParam(r, "childId"))
	if err != nil {
		h.responder.WriteJSON(r.Context(), w, http.StatusNotFound, childNotFoundBody(), nil)
		return
	}
	items, err := h.service.AsNeededForChild(r.Context(), childID)
	if err != nil {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not read the as-needed medications", nil)
		return
	}
	h.responder.WriteJSON(r.Context(), w, http.StatusOK, toAsNeededListResponse(items, viewerOf(r.Context())), nil)
}

// ListAsNeededForPerson handles GET /accounts/{accountId}/as-needed (specs/095).
//
//	@Summary		A person's own «en caso de» medications in use
//	@Description	GET /children/{childId}/as-needed for the person's own consultations (no child); never a child's.
//	@Tags			consultations
//	@Produce		json
//	@Param			accountId	path		string	true	"Account UUID of the person"
//	@Success		200			{object}	asNeededListResponse
//	@Failure		404			{object}	accountNotFoundResponseDoc	"Malformed account id"
//	@Security		ClerkSession
//	@Failure		401			{object}	sessionErrorResponseDoc	"No valid Clerk session"
//	@Failure		403			{object}	sessionErrorResponseDoc	"The session cannot see this person's consultations"
//	@Router			/accounts/{accountId}/as-needed [get]
func (h *Handler) ListAsNeededForPerson(w http.ResponseWriter, r *http.Request) {
	accountID, ok := h.accountParam(w, r)
	if !ok {
		return
	}
	items, err := h.service.AsNeededForPerson(r.Context(), accountID)
	if err != nil {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not read the as-needed medications", nil)
		return
	}
	h.responder.WriteJSON(r.Context(), w, http.StatusOK, toAsNeededListResponse(items, viewerOf(r.Context())), nil)
}
