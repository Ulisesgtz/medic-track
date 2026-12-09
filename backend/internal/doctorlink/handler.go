package doctorlink

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/securetoken"
)

// Handler serves the doctor's link (specs/105, contracts/api.md). Every response goes through the Responder. The identifier of a
// link and the note the family wrote travel only in request and response bodies: never in an address, an error message or
// error_logs.
type Handler struct {
	repo      *Repository
	viewer    *Viewer
	responder *httpx.Responder
}

// NewHandler creates the Handler.
func NewHandler(repo *Repository, viewer *Viewer, responder *httpx.Responder) *Handler {
	return &Handler{repo: repo, viewer: viewer, responder: responder}
}

const maxBodyBytes = 4 << 10

type errorDoc struct {
	Error   string `json:"error" example:"invalid_sections"`
	Message string `json:"message"`
} // @name DoctorLinkErrorResponse

type createRequest struct {
	// Sections: one to four different of consultations, record, vaccinations, growth.
	Sections []string `json:"sections" example:"consultations,record"`
	// Validity is how long the link works: 24h, 7d or 30d.
	Validity string `json:"validity" example:"7d"`
	// Note is private to the family, up to 60 characters. The doctor never sees it.
	Note *string `json:"note"`
} // @name CreateDoctorLinkRequest

type createdByResponse struct {
	FirstName string `json:"firstName" example:"Ana"`
} // @name DoctorLinkCreatedBy

type linkResponse struct {
	ID           string             `json:"id"`
	Sections     []Section          `json:"sections"`
	Note         *string            `json:"note"`
	CreatedAt    time.Time          `json:"createdAt"`
	ExpiresAt    time.Time          `json:"expiresAt"`
	CreatedBy    *createdByResponse `json:"createdBy"`
	LastOpenedAt *time.Time         `json:"lastOpenedAt"`
	RevokedAt    *time.Time         `json:"revokedAt"`
} // @name DoctorLinkResponse

func toLinkResponse(l Link) linkResponse {
	out := linkResponse{
		ID: l.ID.String(), Sections: l.Sections, Note: l.Note, CreatedAt: l.CreatedAt, ExpiresAt: l.ExpiresAt,
		LastOpenedAt: l.LastOpenedAt, RevokedAt: l.RevokedAt,
	}
	if l.CreatedBy != nil {
		out.CreatedBy = &createdByResponse{FirstName: *l.CreatedBy}
	}
	return out
}

// previousLinkResponse is a link that ended: when and why (cut by the family, or expired).
type previousLinkResponse struct {
	linkResponse
	EndedAt   time.Time `json:"endedAt"`
	EndReason LinkState `json:"endReason" enums:"revoked,expired"`
} // @name DoctorLinkPreviousResponse

type listResponse struct {
	Active   []linkResponse         `json:"active"`
	Previous []previousLinkResponse `json:"previous"`
} // @name DoctorLinkListResponse

type revokedResponse struct {
	Link linkResponse `json:"link"`
} // @name DoctorLinkRevokedResponse

type createdResponse struct {
	Link linkResponse `json:"link"`
	// Token is the link's identifier. It exists in the clear only in this answer; the app puts it in the `#` of the address.
	Token string `json:"token"`
} // @name DoctorLinkCreatedResponse

func decode(w http.ResponseWriter, r *http.Request, into any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	return json.NewDecoder(r.Body).Decode(into) == nil
}

// Create handles POST /children/{childId}/doctor-links.
//
//	@Summary		Make a read-only link for the doctor
//	@Description	Part of the paid plan (422 "freemium_consultation_limit_exceeded" with reason "doctor_link"). A child keeps at most 5
//	@Description	links in force (409 "doctor_link_limit"). The token is returned once.
//	@Tags			doctor-links
//	@Accept			json
//	@Produce		json
//	@Param			childId	path		string			true	"Child UUID"
//	@Param			payload	body		createRequest	true	"Sections, validity and an optional private note"
//	@Success		201		{object}	createdResponse
//	@Failure		400		{object}	errorDoc	"invalid_sections, invalid_validity or invalid_note"
//	@Failure		404		{object}	errorDoc	"No child exists for this id"
//	@Failure		409		{object}	errorDoc	"doctor_link_limit"
//	@Failure		422		{object}	errorDoc	"The plan"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc	"No valid Clerk session"
//	@Failure		403		{object}	errorDoc	"Only a Tutor can make links"
//	@Router			/children/{childId}/doctor-links [post]
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	a, _ := access.FromContext(ctx)
	actor := a.ActorAccountID
	childID, err := uuid.Parse(chi.URLParam(r, "childId"))
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusNotFound, "child_not_found", "No child exists for this id", &actor)
		return
	}
	var req createRequest
	if !decode(w, r, &req) {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "invalid_request", "Invalid request body", &actor)
		return
	}
	sections, err := ParseSections(req.Sections)
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "invalid_sections", "Choose from one to four different sections", &actor)
		return
	}
	validity, err := ParseValidity(req.Validity)
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "invalid_validity", "The validity must be 24h, 7d or 30d", &actor)
		return
	}
	note, err := NormalizeNote(req.Note)
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "invalid_note", "The note is too long", &actor)
		return
	}
	link, token, err := h.repo.Create(ctx, childID, actor, sections, validity, note)
	if err != nil {
		h.writeCreateError(w, r, err, &actor)
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusCreated, createdResponse{Link: toLinkResponse(*link), Token: token}, &actor)
}

func (h *Handler) writeCreateError(w http.ResponseWriter, r *http.Request, err error, actor *uuid.UUID) {
	ctx := r.Context()
	var plan *consultation.PlanLimitError
	switch {
	case errors.As(err, &plan):
		h.responder.WriteJSON(ctx, w, http.StatusUnprocessableEntity, consultation.PlanLimitBody(plan.Reason), actor)
	case errors.Is(err, ErrLimit):
		h.responder.WriteJSONError(ctx, w, http.StatusConflict, "doctor_link_limit", "The child already has the most links in force", actor)
	case errors.Is(err, ErrNotFound):
		h.responder.WriteJSONError(ctx, w, http.StatusNotFound, "child_not_found", "No child exists for this id", actor)
	default:
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", "Could not make the link", actor)
	}
}

type viewRequest struct {
	Token string `json:"token"`
} // @name DoctorLinkViewRequest

// View handles POST /doctor-links/view (public, no session, strict limiter).
//
//	@Summary		What a doctor's link shows
//	@Description	Only the sections the family chose, as of now. Every reason the link does not open (unknown, cut, expired, hidden
//	@Description	child, account being deleted, free plan) answers the same 404 "link_unavailable", and none is written to error_logs.
//	@Tags			doctor-links
//	@Accept			json
//	@Produce		json
//	@Param			payload	body		viewRequest	true	"The link's token"
//	@Success		200		{object}	View
//	@Failure		404		{object}	errorDoc	"link_unavailable"
//	@Failure		429		{object}	errorDoc	"Too many attempts"
//	@Router			/doctor-links/view [post]
func (h *Handler) View(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	// The answer is private to whoever holds the link: nothing may keep it, index it or pass its address along (D9).
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")

	var req viewRequest
	if !decode(w, r, &req) {
		h.unavailable(w)
		return
	}
	hash, ok := securetoken.ParseToken(req.Token)
	if !ok {
		h.unavailable(w)
		return
	}
	opened, err := h.repo.Open(ctx, hash)
	if errors.Is(err, ErrUnavailable) {
		h.unavailable(w)
		return
	}
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", "Could not open the link", nil)
		return
	}
	view, err := h.viewer.BuildView(ctx, opened.ChildID, opened.Sections, opened.ExpiresAt, time.Now())
	if errors.Is(err, ErrUnavailable) {
		h.unavailable(w)
		return
	}
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", "Could not read the record", nil)
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, view, nil)
}

// unavailable is the one answer for every reason a link does not open. Anyone can provoke it, so it is not logged.
func (h *Handler) unavailable(w http.ResponseWriter) {
	h.responder.WriteJSONErrorUnlogged(w, http.StatusNotFound, "link_unavailable", "This link is no longer available")
}

// List handles GET /children/{childId}/doctor-links.
//
//	@Summary		A child's links for the doctor
//	@Description	The links in force (newest first) and those that ended in the last 90 days (latest end first, with when and why).
//	@Description	Works on every plan: the family always sees what it made. Never a token or a hash.
//	@Tags			doctor-links
//	@Produce		json
//	@Param			childId	path		string	true	"Child UUID"
//	@Success		200		{object}	listResponse
//	@Failure		404		{object}	errorDoc	"No child exists for this id"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc	"No valid Clerk session"
//	@Failure		403		{object}	errorDoc	"Only a Tutor can see the links"
//	@Router			/children/{childId}/doctor-links [get]
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	a, _ := access.FromContext(ctx)
	actor := a.ActorAccountID
	childID, err := uuid.Parse(chi.URLParam(r, "childId"))
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusNotFound, "child_not_found", "No child exists for this id", &actor)
		return
	}
	listing, err := h.repo.List(ctx, childID)
	if err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", "Could not read the links", &actor)
		return
	}
	out := listResponse{Active: make([]linkResponse, 0, len(listing.Active)), Previous: make([]previousLinkResponse, 0, len(listing.Previous))}
	for _, l := range listing.Active {
		out.Active = append(out.Active, toLinkResponse(l))
	}
	for _, l := range listing.Previous {
		out.Previous = append(out.Previous, previousLinkResponse{linkResponse: toLinkResponse(l), EndedAt: l.EndedAt(), EndReason: State(l, time.Now())})
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, out, &actor)
}

// Revoke handles POST /children/{childId}/doctor-links/{linkId}/revoke.
//
//	@Summary		Cut a link for the doctor
//	@Description	At once and for good: the doctor's next opening gets "link_unavailable". Cutting a link already cut returns the same
//	@Description	link; one that already expired is 409 "doctor_link_ended". Works on every plan.
//	@Tags			doctor-links
//	@Produce		json
//	@Param			childId	path		string	true	"Child UUID"
//	@Param			linkId	path		string	true	"Link UUID"
//	@Success		200		{object}	revokedResponse
//	@Failure		404		{object}	errorDoc	"The link is not of this child"
//	@Failure		409		{object}	errorDoc	"doctor_link_ended"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc	"No valid Clerk session"
//	@Failure		403		{object}	errorDoc	"Only a Tutor can cut links"
//	@Router			/children/{childId}/doctor-links/{linkId}/revoke [post]
func (h *Handler) Revoke(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	a, _ := access.FromContext(ctx)
	actor := a.ActorAccountID
	childID, childErr := uuid.Parse(chi.URLParam(r, "childId"))
	linkID, linkErr := uuid.Parse(chi.URLParam(r, "linkId"))
	if childErr != nil || linkErr != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusNotFound, "link_not_found", "No link exists for this child", &actor)
		return
	}
	link, err := h.repo.Revoke(ctx, childID, linkID, actor)
	switch {
	case errors.Is(err, ErrNotFound):
		h.responder.WriteJSONError(ctx, w, http.StatusNotFound, "link_not_found", "No link exists for this child", &actor)
	case errors.Is(err, ErrEnded):
		h.responder.WriteJSONError(ctx, w, http.StatusConflict, "doctor_link_ended", "The link already expired", &actor)
	case err != nil:
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", "Could not cut the link", &actor)
	default:
		h.responder.WriteJSON(ctx, w, http.StatusOK, revokedResponse{Link: toLinkResponse(*link)}, &actor)
	}
}
