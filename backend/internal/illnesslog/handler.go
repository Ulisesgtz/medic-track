package illnesslog

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// Handler serves the log's routes. Every response goes through the Responder; the note, the symptoms and the temperature are only
// ever in JSON bodies, never in an address, a message or error_logs.
type Handler struct {
	service   *Service
	responder *httpx.Responder
}

// NewHandler creates an illness log Handler.
func NewHandler(service *Service, responder *httpx.Responder) *Handler {
	return &Handler{service: service, responder: responder}
}

const maxBody = 16 << 10

type inputRequest struct {
	RecordedAt       string   `json:"recordedAt" example:"2026-12-03T09:10:00Z"`
	UTCOffsetMinutes int      `json:"utcOffsetMinutes" example:"-360"`
	Temperature      *float64 `json:"temperature" example:"38.5"`
	MeasureSite      *string  `json:"measureSite" example:"axillary"`
	SymptomCodes     []string `json:"symptomCodes"`
	Note             *string  `json:"note"`
	ConsultationID   *string  `json:"consultationId"`
	ExpectedVersion  int      `json:"expectedVersion" example:"1"`
} // @name IllnessLogInput

type symptomDoc struct {
	Code string `json:"code" example:"cough"`
	Name string `json:"name" example:"Tos"`
} // @name IllnessLogSymptom

type consultationDoc struct {
	ID         string `json:"id" example:"a1b2c3d4-0000-0000-0000-000000000000"`
	DoctorName string `json:"doctorName" example:"Dra. Pérez"`
	Date       string `json:"date" example:"2026-12-02"`
} // @name IllnessLogConsultation

type entryResponse struct {
	ID               string           `json:"id" example:"a1b2c3d4-0000-0000-0000-000000000000"`
	RecordedAt       string           `json:"recordedAt" example:"2026-12-03T09:10:00Z"`
	UTCOffsetMinutes int              `json:"utcOffsetMinutes" example:"-360"`
	Temperature      *float64         `json:"temperature" example:"38.5"`
	MeasureSite      *string          `json:"measureSite" example:"axillary"`
	Symptoms         []symptomDoc     `json:"symptoms"`
	Note             *string          `json:"note"`
	Consultation     *consultationDoc `json:"consultation"`
	CreatedByName    *string          `json:"createdByName" example:"Ana"`
	CreatedAt        string           `json:"createdAt" example:"2026-12-03T09:11:00Z"`
	CorrectedByName  *string          `json:"correctedByName" example:"Luis"`
	CorrectedAt      *string          `json:"correctedAt"`
	Version          int              `json:"version" example:"1"`
	CanEdit          bool             `json:"canEdit"`
} // @name IllnessLogEntry

type listResponse struct {
	Entries    []entryResponse `json:"entries"`
	NextCursor *string         `json:"nextCursor"`
	Total      int             `json:"total" example:"12"`
} // @name IllnessLogList

type errorDoc struct {
	Error   string `json:"error" example:"not_found"`
	Message string `json:"message"`
} // @name IllnessLogErrorResponse

func formatTime(t time.Time) string { return t.UTC().Format(time.RFC3339) }

func toResponse(e Entry) entryResponse {
	out := entryResponse{
		ID: e.ID.String(), RecordedAt: formatTime(e.RecordedAt), UTCOffsetMinutes: e.UTCOffsetMinutes, Temperature: e.Temperature(),
		MeasureSite: e.MeasureSite, Symptoms: make([]symptomDoc, 0, len(e.Symptoms)), Note: e.Note, CreatedByName: e.CreatedByName,
		CreatedAt: formatTime(e.CreatedAt), CorrectedByName: e.CorrectedByName, Version: e.Version, CanEdit: e.CanEdit,
	}
	for _, s := range e.Symptoms {
		out.Symptoms = append(out.Symptoms, symptomDoc{Code: s.Code, Name: s.Name})
	}
	if e.Consultation != nil {
		out.Consultation = &consultationDoc{ID: e.Consultation.ID.String(), DoctorName: e.Consultation.DoctorName, Date: e.Consultation.Date}
	}
	if e.CorrectedAt != nil {
		t := formatTime(*e.CorrectedAt)
		out.CorrectedAt = &t
	}
	return out
}

func inputOf(req inputRequest) Input {
	in := Input{RecordedAt: req.RecordedAt, UTCOffsetMinutes: req.UTCOffsetMinutes, Temperature: req.Temperature,
		SymptomCodes: req.SymptomCodes, ExpectedVersion: req.ExpectedVersion}
	if req.MeasureSite != nil {
		in.MeasureSite = *req.MeasureSite
	}
	if req.Note != nil {
		in.Note = *req.Note
	}
	if req.ConsultationID != nil {
		in.ConsultationID = *req.ConsultationID
	}
	return in
}

func actorPtr(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}
	return &id
}

// who is the session's access turned into the service's Actor.
func who(ctx context.Context) Actor {
	a, _ := access.FromContext(ctx)
	return Actor{AccountID: a.ActorAccountID, Full: a.Level >= access.Full}
}

// subjectParam is the route parameter that names whose log it is: `{childId}` (a child) or `{accountId}` (the person's own). A malformed id is the same
// 404 as one that doesn't exist.
func subjectParam(r *http.Request) string {
	if chi.URLParam(r, "childId") != "" {
		return "childId"
	}
	return "accountId"
}

// subjectFor is the Subject a route parameter and its id name.
func subjectFor(param string, id uuid.UUID) Subject {
	if param == "childId" {
		return ChildSubject(id)
	}
	return PersonSubject(id)
}

// notFoundBody is the 404 of a malformed id in the route, whatever the parameter.
func notFoundBody() map[string]string {
	return httpx.ErrorBody("not_found", "Not found")
}

// writeError maps the domain errors to the contract's answers. The messages are fixed: none repeats what the parent wrote.
func (h *Handler) writeError(ctx context.Context, w http.ResponseWriter, err error, actor uuid.UUID, internalMessage string) {
	var verrs ValidationErrors
	var conflict *ConflictError
	switch {
	case errors.As(err, &verrs):
		h.responder.WriteJSON(ctx, w, http.StatusBadRequest, httpx.ValidationBody("Invalid illness log entry", verrs), actorPtr(actor))
	case errors.As(err, &conflict):
		h.responder.WriteJSON(ctx, w, http.StatusConflict, map[string]any{
			"error": "illness_log_conflict", "message": "The entry was changed by somebody else", "currentVersion": conflict.CurrentVersion,
		}, actorPtr(actor))
	case errors.Is(err, ErrPlanRequired):
		h.responder.WriteJSON(ctx, w, http.StatusUnprocessableEntity, map[string]string{
			"error": "freemium_consultation_limit_exceeded", "message": "The temperature chart is part of the paid plan", "reason": "illness_chart",
		}, actorPtr(actor))
	case errors.Is(err, ErrLimitExceeded):
		h.responder.WriteJSON(ctx, w, http.StatusUnprocessableEntity, map[string]string{
			"error": "illness_log_limit_exceeded", "message": "The log reached its limit of entries", "limit": strconv.Itoa(MaxPerSubject),
		}, actorPtr(actor))
	case errors.Is(err, ErrForbidden):
		h.responder.WriteJSON(ctx, w, http.StatusForbidden, map[string]string{"error": "illness_log_forbidden", "message": "Only who wrote the entry can change it"}, actorPtr(actor))
	case errors.Is(err, ErrNotFound), errors.Is(err, ErrSubjectNotFound):
		h.responder.WriteJSON(ctx, w, http.StatusNotFound, map[string]string{"error": "not_found", "message": "Not found"}, actorPtr(actor))
	default:
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", internalMessage, actorPtr(actor))
	}
}

// List handles GET /children/{childId}/illness-log and GET /accounts/{accountId}/illness-log.
//
//	@Summary		The illness log: temperatures, symptoms and notes written down, newest first
//	@Description	Any plan. `before` is the previous page's `nextCursor`; `limit` 1–100 (50 by default); `consultationId` keeps the linked ones.
//	@Description	Nothing here qualifies a value.
//	@Tags			illness-log
//	@Produce		json
//	@Param			childId			path		string	true	"Child UUID"
//	@Param			before			query		string	false	"Cursor of the previous page"
//	@Param			limit			query		int		false	"Page size"
//	@Param			consultationId	query		string	false	"Only the entries linked to this consultation"
//	@Success		200				{object}	listResponse
//	@Failure		400				{object}	errorDoc	"A bad cursor, limit or consultation id"
//	@Security		ClerkSession
//	@Failure		401				{object}	errorDoc	"No valid Clerk session"
//	@Failure		403				{object}	errorDoc	"The session has no access to this child"
//	@Router			/children/{childId}/illness-log [get]
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor := who(ctx)
	q, bad := parseListQuery(r)
	if len(bad) > 0 {
		h.writeError(ctx, w, bad, actor.AccountID, "")
		return
	}
	page, err := h.service.List(ctx, subject, actor, q)
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not list the illness log")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, listResponseOf(page), actorPtr(actor.AccountID))
}

// parseListQuery reads the page asked for; each bad parameter is a fixed code that never repeats what was sent.
func parseListQuery(r *http.Request) (ListQuery, ValidationErrors) {
	values := r.URL.Query()
	q := ListQuery{Before: values.Get("before")}
	var bad ValidationErrors
	if raw := values.Get("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > MaxPageSize {
			bad = append(bad, httpx.FieldError{Field: "limit", Message: CodeInvalid})
		}
		q.Limit = n
	}
	if raw := values.Get("consultationId"); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil {
			bad = append(bad, httpx.FieldError{Field: "consultationId", Message: CodeInvalid})
		}
		q.ConsultationID = &id
	}
	return q, bad
}

func listResponseOf(page Page) listResponse {
	out := listResponse{Entries: make([]entryResponse, 0, len(page.Entries)), NextCursor: page.NextCursor, Total: page.Total}
	for _, e := range page.Entries {
		out.Entries = append(out.Entries, toResponse(e))
	}
	return out
}

// Create handles POST /children/{childId}/illness-log and POST /accounts/{accountId}/illness-log.
//
//	@Summary		Write an entry down
//	@Description	A date and hour (not in the future, not before the birth) and at least one of: a temperature in °C with one decimal
//	@Description	(30.0–45.0, a check of the capture and not a threshold), symptoms of the catalog, or a note (≤ 500). Every plan.
//	@Description	422 `illness_log_limit_exceeded` past 5000 entries.
//	@Tags			illness-log
//	@Accept			json
//	@Produce		json
//	@Param			childId	path		string			true	"Child UUID"
//	@Param			payload	body		inputRequest	true	"The entry"
//	@Success		201		{object}	entryResponse
//	@Failure		400		{object}	errorDoc	"An invalid field (`details`: field and code) or a malformed body"
//	@Failure		422		{object}	errorDoc	"The cap of entries (illness_log_limit_exceeded)"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc	"No valid Clerk session"
//	@Failure		403		{object}	errorDoc	"The session has no access to this child"
//	@Router			/children/{childId}/illness-log [post]
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	var req inputRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "validation_error", "Malformed JSON body", nil)
		return
	}
	actor := who(ctx)
	if actor.AccountID == uuid.Nil {
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", "Could not write the entry", nil)
		return
	}
	e, err := h.service.Create(ctx, subject, actor, inputOf(req))
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not write the entry")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusCreated, toResponse(*e), actorPtr(actor.AccountID))
}
