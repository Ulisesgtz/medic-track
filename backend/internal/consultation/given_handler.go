package consultation

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
)

// givenRequest is the body of registering or correcting a given dose. The hour and the note travel only here, never in an
// address (the note is free text).
type givenRequest struct {
	GivenAt *time.Time `json:"givenAt" example:"2026-12-03T09:10:00Z"`
	Note    *string    `json:"note" example:"medio sobre"`
	// UTCOffsetMinutes is the device's zone, to read the local date of givenAt against the consultation's.
	UTCOffsetMinutes *int `json:"utcOffsetMinutes" example:"-360"`
} // @name GivenRequest

type givenNotFoundResponseDoc struct {
	Error   string `json:"error" example:"given_not_found"`
	Message string `json:"message" example:"Registered dose not found"`
} // @name GivenNotFoundResponse

type givenErrorResponseDoc struct {
	Error   string `json:"error" example:"medication_ended"`
	Message string `json:"message" example:"The medication is no longer used"`
} // @name GivenErrorResponse

// givenIDs reads the three ids of the route; a malformed one is a 404, like the other medication routes.
func (h *Handler) givenIDs(w http.ResponseWriter, r *http.Request, withGiven bool) (consultationID, medicationID, givenID uuid.UUID, ok bool) {
	if consultationID, ok = h.responder.RouteUUID(w, r, "consultationId", medicationNotFoundBody(), nil); !ok {
		return uuid.Nil, uuid.Nil, uuid.Nil, false
	}
	if medicationID, ok = h.responder.RouteUUID(w, r, "medicationId", medicationNotFoundBody(), nil); !ok {
		return uuid.Nil, uuid.Nil, uuid.Nil, false
	}
	if withGiven {
		if givenID, ok = h.responder.RouteUUID(w, r, "givenId", medicationNotFoundBody(), nil); !ok {
			return uuid.Nil, uuid.Nil, uuid.Nil, false
		}
	}
	return consultationID, medicationID, givenID, true
}

// givenActor is who writes, from what RequireAccess left in the context; without it nothing is allowed (fail closed).
func givenActor(r *http.Request) (Actor, bool) {
	got, ok := access.FromContext(r.Context())
	if !ok {
		return Actor{}, false
	}
	return Actor{AccountID: got.ActorAccountID, Full: got.Level == access.Full}, true
}

// readGivenInput decodes and checks the body; it answers the 400 itself and returns false when it can't go on.
func (h *Handler) readGivenInput(w http.ResponseWriter, r *http.Request) (GivenInput, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxSmallBodyBytes)
	var req givenRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.responder.WriteJSONError(r.Context(), w, http.StatusBadRequest, "validation_error", "Malformed JSON body", nil)
		return GivenInput{}, false
	}
	if req.GivenAt == nil || req.GivenAt.IsZero() {
		h.writeGivenValidation(w, r, "givenAt", "required")
		return GivenInput{}, false
	}
	if off := req.UTCOffsetMinutes; off != nil && (*off < minUTCOffsetMinutes || *off > maxUTCOffsetMinutes) {
		h.writeGivenValidation(w, r, "utcOffsetMinutes", "invalid")
		return GivenInput{}, false
	}
	return GivenInput{GivenAt: *req.GivenAt, Note: req.Note, UTCOffsetMinutes: req.UTCOffsetMinutes}, true
}

// givenCall is what a write of a registered dose carries: the ids of its route, the body and who acts.
type givenCall struct {
	consultationID, medicationID, givenID uuid.UUID
	input                                 GivenInput
	actor                                 Actor
}

// readGivenCall reads the route ids, the body and the actor, answering the failure itself (ok false).
func (h *Handler) readGivenCall(w http.ResponseWriter, r *http.Request, withGivenID bool, what string) (givenCall, bool) {
	var c givenCall
	var ok bool
	if c.consultationID, c.medicationID, c.givenID, ok = h.givenIDs(w, r, withGivenID); !ok {
		return c, false
	}
	if c.input, ok = h.readGivenInput(w, r); !ok {
		return c, false
	}
	if c.actor, ok = givenActor(r); !ok {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", what, nil)
		return c, false
	}
	return c, true
}

func (h *Handler) writeGivenValidation(w http.ResponseWriter, r *http.Request, field, message string) {
	h.responder.WriteJSON(r.Context(), w, http.StatusBadRequest, validationErrorBody(ValidationErrors{{Field: field, Message: message}}, "One or more fields are invalid"), nil)
}

// givenFieldErrors are the refusals answered as a 400 with a field and a fixed code.
var givenFieldErrors = []struct {
	err            error
	field, message string
}{
	{ErrGivenFuture, "givenAt", "future"},
	{ErrGivenBeforeConsultation, "givenAt", "before_consultation"},
	{ErrNotAsNeeded, "medicationId", "not_as_needed"},
	{ErrRecordOnly, "medicationId", "record_only"},
}

// givenStatusErrors are the refusals answered with their own status and code.
var givenStatusErrors = []struct {
	err     error
	status  int
	code    string
	message string
}{
	{ErrMedicationEnded, http.StatusConflict, "medication_ended", "The medication is no longer used"},
	{ErrGivenLimit, http.StatusUnprocessableEntity, "given_limit_exceeded", "The medication reached its limit of registered doses"},
	{ErrGivenForbidden, http.StatusForbidden, "forbidden", "Only who registered it, or a tutor, can change it"},
	{ErrGivenNotFound, http.StatusNotFound, "given_not_found", "Registered dose not found"},
}

// writeGivenError answers a failed write of a registered dose with the contract's status and code.
func (h *Handler) writeGivenError(w http.ResponseWriter, r *http.Request, err error, what string) {
	var validation ValidationErrors
	if errors.As(err, &validation) {
		h.responder.WriteJSON(r.Context(), w, http.StatusBadRequest, validationErrorBody(validation, "One or more fields are invalid"), nil)
		return
	}
	for _, e := range givenFieldErrors {
		if errors.Is(err, e.err) {
			h.writeGivenValidation(w, r, e.field, e.message)
			return
		}
	}
	for _, e := range givenStatusErrors {
		if errors.Is(err, e.err) {
			h.responder.WriteJSONError(r.Context(), w, e.status, e.code, e.message, nil)
			return
		}
	}
	if errors.Is(err, ErrMedicationNotFound) {
		h.responder.WriteJSON(r.Context(), w, http.StatusNotFound, medicationNotFoundBody(), nil)
		return
	}
	h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", what, nil)
}

// RecordGiven handles POST /consultations/{consultationId}/medications/{medicationId}/given (specs/095).
//
//	@Summary		Register that an as-needed medication was given
//	@Description	Registers one time an «en caso de» medication was given: when and an optional note, with who registered it.
//	@Description	The app only records it; it never says when the next one could be. Any person who sees the consultation may
//	@Description	register (a Caregiver too), on any plan.
//	@Tags			consultations
//	@Accept			json
//	@Produce		json
//	@Param			consultationId	path		string			true	"Consultation UUID"
//	@Param			medicationId	path		string			true	"Medication UUID"
//	@Param			body			body		givenRequest	true	"When it was given and an optional note"
//	@Success		201				{object}	givenDoseResponse
//	@Failure		400				{object}	validationErrorResponseDoc	"givenAt: required|future|before_consultation; note: too_long; medicationId: not_as_needed|record_only"
//	@Failure		404				{object}	medicationNotFoundResponseDoc	"No such medication in this consultation"
//	@Failure		409				{object}	givenErrorResponseDoc	"medication_ended"
//	@Failure		422				{object}	givenErrorResponseDoc	"given_limit_exceeded"
//	@Security		ClerkSession
//	@Failure		401				{object}	sessionErrorResponseDoc	"No valid Clerk session"
//	@Failure		403				{object}	sessionErrorResponseDoc	"The session cannot see this consultation"
//	@Router			/consultations/{consultationId}/medications/{medicationId}/given [post]
func (h *Handler) RecordGiven(w http.ResponseWriter, r *http.Request) {
	call, ok := h.readGivenCall(w, r, false, "Could not register the dose")
	if !ok {
		return
	}
	given, err := h.service.RecordGiven(r.Context(), call.consultationID, call.medicationID, call.input, call.actor)
	if err != nil {
		h.writeGivenError(w, r, err, "Could not register the dose")
		return
	}
	h.responder.WriteJSON(r.Context(), w, http.StatusCreated, toGivenDoseResponse(*given, viewerOf(r.Context())), nil)
}

// UpdateGiven handles PATCH /consultations/{consultationId}/medications/{medicationId}/given/{givenId} (specs/095).
//
//	@Summary		Correct a registered dose of an as-needed medication
//	@Description	Replaces the hour and the note. Only who registered it or a person who can do everything; allowed with the
//	@Description	medication no longer used.
//	@Tags			consultations
//	@Accept			json
//	@Produce		json
//	@Param			consultationId	path		string			true	"Consultation UUID"
//	@Param			medicationId	path		string			true	"Medication UUID"
//	@Param			givenId			path		string			true	"Registered dose UUID"
//	@Param			body			body		givenRequest	true	"The new hour and note"
//	@Success		200				{object}	givenDoseResponse
//	@Failure		400				{object}	validationErrorResponseDoc	"givenAt: required|future|before_consultation; note: too_long"
//	@Failure		404				{object}	givenNotFoundResponseDoc	"No such medication or registered dose"
//	@Security		ClerkSession
//	@Failure		401				{object}	sessionErrorResponseDoc	"No valid Clerk session"
//	@Failure		403				{object}	sessionErrorResponseDoc	"Not its author and not a person who can do everything"
//	@Router			/consultations/{consultationId}/medications/{medicationId}/given/{givenId} [patch]
func (h *Handler) UpdateGiven(w http.ResponseWriter, r *http.Request) {
	call, ok := h.readGivenCall(w, r, true, "Could not correct the dose")
	if !ok {
		return
	}
	given, err := h.service.UpdateGiven(r.Context(), call.consultationID, call.medicationID, call.givenID, call.input, call.actor)
	if err != nil {
		h.writeGivenError(w, r, err, "Could not correct the dose")
		return
	}
	h.responder.WriteJSON(r.Context(), w, http.StatusOK, toGivenDoseResponse(*given, viewerOf(r.Context())), nil)
}

// DeleteGiven handles DELETE /consultations/{consultationId}/medications/{medicationId}/given/{givenId} (specs/095).
//
//	@Summary		Delete a registered dose of an as-needed medication
//	@Description	Only who registered it or a person who can do everything; allowed with the medication no longer used.
//	@Tags			consultations
//	@Param			consultationId	path	string	true	"Consultation UUID"
//	@Param			medicationId	path	string	true	"Medication UUID"
//	@Param			givenId			path	string	true	"Registered dose UUID"
//	@Success		204
//	@Failure		404	{object}	givenNotFoundResponseDoc	"No such medication or registered dose"
//	@Security		ClerkSession
//	@Failure		401	{object}	sessionErrorResponseDoc	"No valid Clerk session"
//	@Failure		403	{object}	sessionErrorResponseDoc	"Not its author and not a person who can do everything"
//	@Router			/consultations/{consultationId}/medications/{medicationId}/given/{givenId} [delete]
func (h *Handler) DeleteGiven(w http.ResponseWriter, r *http.Request) {
	consultationID, medicationID, givenID, ok := h.givenIDs(w, r, true)
	if !ok {
		return
	}
	actor, ok := givenActor(r)
	if !ok {
		h.responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not delete the dose", nil)
		return
	}
	if err := h.service.DeleteGiven(r.Context(), consultationID, medicationID, givenID, actor); err != nil {
		h.writeGivenError(w, r, err, "Could not delete the dose")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
