package doctors

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// Handler serves the directory's routes (specs/099). Every response goes through the Responder; what a family wrote about a
// doctor (name, phones, address, note) is only ever in JSON bodies, never in an address, a message or error_logs.
type Handler struct {
	service   *Service
	responder *httpx.Responder
}

// NewHandler creates a doctors Handler.
func NewHandler(service *Service, responder *httpx.Responder) *Handler {
	return &Handler{service: service, responder: responder}
}

const (
	maxBody             = 64 << 10
	maxLinkConsultation = 500
	maxLinkAppointment  = 50
)

type phoneJSON struct {
	Number string  `json:"number" example:"33 1234 5678"`
	Label  *string `json:"label" example:"Consultorio"`
} // @name DoctorPhone

type inputRequest struct {
	Name      string      `json:"name" example:"Dra. Laura Méndez"`
	Specialty string      `json:"specialty" example:"Pediatra"`
	Phones    []phoneJSON `json:"phones"`
	Place     string      `json:"place" example:"Hospital Ángeles"`
	Address   string      `json:"address" example:"Av. Patria 1555, Zapopan, Jal."`
	MapsURL   string      `json:"mapsUrl" example:"https://maps.app.goo.gl/abc"`
	Note      string      `json:"note"`
} // @name DoctorInput

type createRequest struct {
	inputRequest
	// LinkConsultationIDs and LinkAppointmentIDs: records to link to the new doctor (at most 500 and 50). Only the ones the
	// session may change, of this family and without a valid doctor are linked; the rest are ignored.
	LinkConsultationIDs []string `json:"linkConsultationIds"`
	LinkAppointmentIDs  []string `json:"linkAppointmentIds"`
} // @name DoctorCreateInput

type doctorResponse struct {
	ID        string      `json:"id" example:"a1b2c3d4-0000-0000-0000-000000000000"`
	Name      string      `json:"name"`
	Specialty *string     `json:"specialty"`
	Phones    []phoneJSON `json:"phones"`
	Place     *string     `json:"place"`
	Address   *string     `json:"address"`
	MapsURL   *string     `json:"mapsUrl"`
	Note      *string     `json:"note"`
	CreatedBy *string     `json:"createdBy" example:"Ana"`
	CreatedAt string      `json:"createdAt" example:"2026-12-04T18:00:00Z"`
	UpdatedBy *string     `json:"updatedBy" example:"Luis"`
	UpdatedAt *string     `json:"updatedAt" example:"2026-12-05T18:00:00Z"`
} // @name Doctor

type linkedResponse struct {
	Consultations int `json:"consultations"`
	Appointments  int `json:"appointments"`
} // @name DoctorLinked

type createdResponse struct {
	doctorResponse
	Linked linkedResponse `json:"linked"`
} // @name DoctorCreated

type listResponse struct {
	Doctors []doctorResponse `json:"doctors"`
	CanEdit bool             `json:"canEdit" example:"true"`
} // @name DoctorList

type detailResponse struct {
	Doctor  doctorResponse `json:"doctor"`
	CanEdit bool           `json:"canEdit" example:"true"`
	// UpcomingAppointments and Consultations: what the session may open that is linked to this doctor.
	UpcomingAppointments []linkedAppointmentResponse  `json:"upcomingAppointments"`
	Consultations        []linkedConsultationResponse `json:"consultations"`
} // @name DoctorDetail

type subjectResponse struct {
	// ChildID and Name: a child's. Own is true for a person's own one (Name is theirs, Mine says it is the session's).
	ChildID *string `json:"childId,omitempty" example:"a1b2c3d4-0000-0000-0000-000000000000"`
	Name    string  `json:"name" example:"Mateo"`
	Own     bool    `json:"own,omitempty" example:"false"`
	Mine    bool    `json:"mine,omitempty" example:"false"`
} // @name DoctorSubject

type linkedAppointmentResponse struct {
	ID          string          `json:"id"`
	ScheduledAt string          `json:"scheduledAt" example:"2026-12-20T16:30:00Z"`
	Subject     subjectResponse `json:"subject"`
	Note        string          `json:"note"`
} // @name DoctorLinkedAppointment

type linkedConsultationResponse struct {
	ID          string          `json:"id"`
	ConsultDate string          `json:"consultDate" example:"2026-11-02"`
	Subject     subjectResponse `json:"subject"`
	Symptoms    []string        `json:"symptoms"`
} // @name DoctorLinkedConsultation

type unlinkedNameResponse struct {
	Name            string   `json:"name" example:"Dr Pérez"`
	Count           int      `json:"count" example:"3"`
	LastDate        string   `json:"lastDate" example:"2026-11-02"`
	ConsultationIDs []string `json:"consultationIds"`
} // @name DoctorUnlinkedName

type unlinkedNamesResponse struct {
	Names []unlinkedNameResponse `json:"names"`
} // @name DoctorUnlinkedNames

// fieldErrorDoc is one field of a `validation_error` (`httpx.ValidationBody`): its name and a fixed code, never the value.
type fieldErrorDoc struct {
	Field   string `json:"field" example:"name"`
	Message string `json:"message" example:"required"`
} // @name DoctorFieldError

type errorDoc struct {
	Error   string `json:"error" example:"doctor_not_found"`
	Message string `json:"message"`
	// Details names the fields of a 400 `validation_error` (the code is fixed: `required`, `too_long`, `invalid`).
	Details []fieldErrorDoc `json:"details,omitempty"`
} // @name DoctorErrorResponse

func toResponse(d Doctor) doctorResponse {
	out := doctorResponse{
		ID: d.ID.String(), Name: d.Name, Specialty: nullable(d.Specialty), Phones: make([]phoneJSON, 0, len(d.Phones)), Place: nullable(d.Place),
		Address: nullable(d.Address), MapsURL: nullable(d.MapsURL), Note: nullable(d.Note), CreatedBy: nullable(d.CreatedBy),
		CreatedAt: d.CreatedAt.UTC().Format(time.RFC3339), UpdatedBy: nullable(d.UpdatedBy),
	}
	for _, p := range d.Phones {
		out.Phones = append(out.Phones, phoneJSON{Number: p.Number, Label: nullable(p.Label)})
	}
	if d.UpdatedAt != nil {
		at := d.UpdatedAt.UTC().Format(time.RFC3339)
		out.UpdatedAt = &at
	}
	return out
}

func toSubject(s Subject) subjectResponse {
	out := subjectResponse{Name: s.Name, Own: s.Own, Mine: s.Mine}
	if s.ChildID != nil {
		id := s.ChildID.String()
		out.ChildID = &id
	}
	return out
}

func toLinked(appointments []LinkedAppointment, consultations []LinkedConsultation) ([]linkedAppointmentResponse, []linkedConsultationResponse) {
	as := make([]linkedAppointmentResponse, 0, len(appointments))
	for _, a := range appointments {
		as = append(as, linkedAppointmentResponse{ID: a.ID.String(), ScheduledAt: a.ScheduledAt.UTC().Format(time.RFC3339), Subject: toSubject(a.Subject), Note: a.Note})
	}
	cs := make([]linkedConsultationResponse, 0, len(consultations))
	for _, c := range consultations {
		symptoms := c.Symptoms
		if symptoms == nil {
			symptoms = []string{}
		}
		cs = append(cs, linkedConsultationResponse{ID: c.ID.String(), ConsultDate: c.ConsultDate.Format("2006-01-02"), Subject: toSubject(c.Subject), Symptoms: symptoms})
	}
	return as, cs
}

func inputOf(req inputRequest) Input {
	in := Input{Name: req.Name, Specialty: req.Specialty, Place: req.Place, Address: req.Address, MapsURL: req.MapsURL, Note: req.Note}
	for _, p := range req.Phones {
		label := ""
		if p.Label != nil {
			label = *p.Label
		}
		in.Phones = append(in.Phones, Phone{Number: p.Number, Label: label})
	}
	return in
}

func levelOf(ctx context.Context) (uuid.UUID, bool) {
	a, ok := access.FromContext(ctx)
	if !ok {
		return uuid.Nil, false
	}
	return a.ActorAccountID, a.Level >= access.Full
}

func actorPtr(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}
	return &id
}

// notFoundBody is the 404 of a malformed id in the route; `code` says which kind of thing it named.
func notFoundBody(code string) map[string]string {
	return httpx.ErrorBody(code, "Not found")
}

// decode reads the body into v: at most 64 KiB and no unknown field, or it answers 400 invalid_request.
func (h *Handler) decode(w http.ResponseWriter, r *http.Request, actor uuid.UUID, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	// Anything after the JSON value (a second value, junk) is refused too: only spaces may follow.
	if err := dec.Decode(v); err != nil || dec.Decode(&struct{}{}) != io.EOF {
		h.responder.WriteJSONError(r.Context(), w, http.StatusBadRequest, "invalid_request", "Malformed JSON body", actorPtr(actor))
		return false
	}
	return true
}

// writeError maps the domain errors to the contract's answers, with fixed messages.
func (h *Handler) writeError(ctx context.Context, w http.ResponseWriter, err error, actor uuid.UUID, internal string) {
	var verrs ValidationErrors
	switch {
	case errors.As(err, &verrs):
		h.responder.WriteJSON(ctx, w, http.StatusBadRequest, httpx.ValidationBody("Invalid doctor", verrs), actorPtr(actor))
	case errors.Is(err, ErrDoctorNotFound):
		h.responder.WriteJSON(ctx, w, http.StatusNotFound, map[string]string{"error": "doctor_not_found", "message": "Doctor not found"}, actorPtr(actor))
	case errors.Is(err, ErrLimit):
		h.responder.WriteJSON(ctx, w, http.StatusUnprocessableEntity, map[string]string{
			"error": "doctor_limit_exceeded", "message": "The family reached its limit of doctors", "limit": strconv.Itoa(MaxDoctors),
		}, actorPtr(actor))
	default:
		h.responder.WriteJSONError(ctx, w, http.StatusInternalServerError, "internal_error", internal, actorPtr(actor))
	}
}

func parseIDs(raw []string, max int) ([]uuid.UUID, bool) {
	if len(raw) > max {
		return nil, false
	}
	out := make([]uuid.UUID, 0, len(raw))
	for _, s := range raw {
		id, err := uuid.Parse(s)
		if err != nil {
			return nil, false
		}
		out = append(out, id)
	}
	return out, true
}

// ListDoctors handles GET /accounts/{accountId}/doctors.
//
//	@Summary		The family's directory of doctors
//	@Description	Alphabetical by name (without «Dr.»/«Dra.»), never by use. `accountId` is the family owner's. Any plan.
//	@Tags			doctors
//	@Produce		json
//	@Param			accountId	path		string	true	"The family owner's account UUID"
//	@Success		200			{object}	listResponse
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session is not in this family"
//	@Router			/accounts/{accountId}/doctors [get]
func (h *Handler) ListDoctors(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	ownerID, ok := h.responder.RouteUUID(w, r, "accountId", notFoundBody("account_not_found"), nil)
	if !ok {
		return
	}
	actor, full := levelOf(ctx)
	list, err := h.service.List(ctx, ownerID)
	if err != nil {
		h.writeError(ctx, w, err, actor, "Could not list the doctors")
		return
	}
	out := listResponse{Doctors: make([]doctorResponse, 0, len(list)), CanEdit: full}
	for _, d := range list {
		out.Doctors = append(out.Doctors, toResponse(d))
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, out, actorPtr(actor))
}

// CreateDoctor handles POST /accounts/{accountId}/doctors.
//
//	@Summary		Add a doctor to the family's directory
//	@Description	Any plan; at most 200 doctors per family. `linkConsultationIds` (≤ 500) and `linkAppointmentIds` (≤ 50) link existing records to the new doctor in the same transaction: only those the session may change, of this family and without a valid doctor; linking never edits the consultation.
//	@Tags			doctors
//	@Accept			json
//	@Produce		json
//	@Param			accountId	path		string			true	"The family owner's account UUID"
//	@Param			payload		body		createRequest	true	"The doctor"
//	@Success		201			{object}	createdResponse
//	@Failure		400			{object}	errorDoc	"An invalid field or an unreadable body"
//	@Failure		422			{object}	errorDoc	"doctor_limit_exceeded"
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session can't change this directory"
//	@Router			/accounts/{accountId}/doctors [post]
func (h *Handler) CreateDoctor(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	ownerID, ok := h.responder.RouteUUID(w, r, "accountId", notFoundBody("account_not_found"), nil)
	if !ok {
		return
	}
	actor, _ := levelOf(ctx)
	var req createRequest
	if !h.decode(w, r, actor, &req) {
		return
	}
	consultations, okC := parseIDs(req.LinkConsultationIDs, maxLinkConsultation)
	appointments, okA := parseIDs(req.LinkAppointmentIDs, maxLinkAppointment)
	if !okC || !okA {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "invalid_request", "Invalid ids to link", actorPtr(actor))
		return
	}
	d, linked, err := h.service.Create(ctx, ownerID, actor, inputOf(req.inputRequest), consultations, appointments)
	if err != nil {
		h.writeError(ctx, w, err, actor, "Could not add the doctor")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusCreated, createdResponse{
		doctorResponse: toResponse(d), Linked: linkedResponse{Consultations: linked.Consultations, Appointments: linked.Appointments},
	}, actorPtr(actor))
}

// UnlinkedNames handles GET /accounts/{accountId}/doctors/unlinked-names.
//
//	@Summary		Names written in consultations that are not in the directory
//	@Description	The names, exactly as written (trimmed, never unified), of the consultations the session may open that have no doctor of the directory, most recent first, with how many and their ids. Only who can add doctors.
//	@Tags			doctors
//	@Produce		json
//	@Param			accountId	path		string	true	"The family owner's account UUID"
//	@Success		200			{object}	unlinkedNamesResponse
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session can't change this directory"
//	@Router			/accounts/{accountId}/doctors/unlinked-names [get]
func (h *Handler) UnlinkedNames(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	ownerID, ok := h.responder.RouteUUID(w, r, "accountId", notFoundBody("account_not_found"), nil)
	if !ok {
		return
	}
	actor, _ := levelOf(ctx)
	names, err := h.service.UnlinkedNames(ctx, ownerID, actor)
	if err != nil {
		h.writeError(ctx, w, err, actor, "Could not list the names")
		return
	}
	out := unlinkedNamesResponse{Names: make([]unlinkedNameResponse, 0, len(names))}
	for _, n := range names {
		ids := make([]string, 0, len(n.ConsultationIDs))
		for _, id := range n.ConsultationIDs {
			ids = append(ids, id.String())
		}
		out.Names = append(out.Names, unlinkedNameResponse{Name: n.Name, Count: n.Count, LastDate: n.LastDate.Format("2006-01-02"), ConsultationIDs: ids})
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, out, actorPtr(actor))
}

// GetDoctor handles GET /doctors/{doctorId}.
//
//	@Summary		One doctor of the family's directory
//	@Description	With what the session may open that is linked to the doctor (consultations and next appointments).
//	@Tags			doctors
//	@Produce		json
//	@Param			doctorId	path		string	true	"Doctor UUID"
//	@Success		200			{object}	detailResponse
//	@Failure		404			{object}	errorDoc	"No such doctor"
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session is not in this family"
//	@Router			/doctors/{doctorId} [get]
func (h *Handler) GetDoctor(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	doctorID, ok := h.responder.RouteUUID(w, r, "doctorId", notFoundBody("doctor_not_found"), nil)
	if !ok {
		return
	}
	actor, full := levelOf(ctx)
	d, err := h.service.Get(ctx, doctorID)
	if err != nil {
		h.writeError(ctx, w, err, actor, "Could not read the doctor")
		return
	}
	appointments, consultations, err := h.service.Linked(ctx, doctorID, actor)
	if err != nil {
		h.writeError(ctx, w, err, actor, "Could not read what is linked to the doctor")
		return
	}
	as, cs := toLinked(appointments, consultations)
	h.responder.WriteJSON(ctx, w, http.StatusOK, detailResponse{
		Doctor: toResponse(d), CanEdit: full, UpcomingAppointments: as, Consultations: cs,
	}, actorPtr(actor))
}

// UpdateDoctor handles PUT /doctors/{doctorId}.
//
//	@Summary		Correct a doctor
//	@Description	Any plan. The whole doctor is replaced and who edited it and when is stamped. The names written in consultations and appointments are not rewritten.
//	@Tags			doctors
//	@Accept			json
//	@Produce		json
//	@Param			doctorId	path		string			true	"Doctor UUID"
//	@Param			payload		body		inputRequest	true	"The doctor"
//	@Success		200			{object}	doctorResponse
//	@Failure		400			{object}	errorDoc	"An invalid field or an unreadable body"
//	@Failure		404			{object}	errorDoc	"No such doctor"
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session can't change this directory"
//	@Router			/doctors/{doctorId} [put]
func (h *Handler) UpdateDoctor(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	doctorID, ok := h.responder.RouteUUID(w, r, "doctorId", notFoundBody("doctor_not_found"), nil)
	if !ok {
		return
	}
	actor, _ := levelOf(ctx)
	var req inputRequest
	if !h.decode(w, r, actor, &req) {
		return
	}
	d, err := h.service.Update(ctx, doctorID, actor, inputOf(req))
	if err != nil {
		h.writeError(ctx, w, err, actor, "Could not edit the doctor")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, toResponse(d), actorPtr(actor))
}

// DeleteDoctor handles DELETE /doctors/{doctorId}.
//
//	@Summary		Remove a doctor from the directory
//	@Description	For good. Consultations and appointments that linked it keep the name written (the link is cleared). Any plan.
//	@Tags			doctors
//	@Param			doctorId	path	string	true	"Doctor UUID"
//	@Success		204
//	@Failure		404	{object}	errorDoc	"No such doctor"
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Failure		403	{object}	errorDoc	"The session can't change this directory"
//	@Router			/doctors/{doctorId} [delete]
func (h *Handler) DeleteDoctor(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	doctorID, ok := h.responder.RouteUUID(w, r, "doctorId", notFoundBody("doctor_not_found"), nil)
	if !ok {
		return
	}
	actor, _ := levelOf(ctx)
	if err := h.service.Delete(ctx, doctorID); err != nil {
		h.writeError(ctx, w, err, actor, "Could not remove the doctor")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
