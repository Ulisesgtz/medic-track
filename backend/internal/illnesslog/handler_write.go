package illnesslog

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// Update handles PUT /children/{childId}/illness-log/{entryId} and PUT /accounts/{accountId}/illness-log/{entryId}.
//
//	@Summary		Correct an entry
//	@Description	The whole entry again plus `expectedVersion`. Who can do everything corrects any entry; a Caregiver (or a Tutor of a
//	@Description	lapsed family) only the ones they wrote (403 `illness_log_forbidden`). Another version: 409 `illness_log_conflict`
//	@Description	with `currentVersion`. Saving the same thing changes nothing. Every plan.
//	@Tags			illness-log
//	@Accept			json
//	@Produce		json
//	@Param			childId	path		string			true	"Child UUID"
//	@Param			entryId	path		string			true	"Entry UUID"
//	@Param			payload	body		inputRequest	true	"The entry"
//	@Success		200		{object}	entryResponse
//	@Failure		400		{object}	errorDoc	"An invalid field or a malformed body"
//	@Failure		403		{object}	errorDoc	"Somebody else's entry (illness_log_forbidden)"
//	@Failure		404		{object}	errorDoc	"No such entry for this subject"
//	@Failure		409		{object}	errorDoc	"Another version is saved (illness_log_conflict)"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc	"No valid Clerk session"
//	@Router			/children/{childId}/illness-log/{entryId} [put]
func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	id, ok := h.responder.RouteUUID(w, r, "entryId", notFoundBody(), nil)
	if !ok {
		return
	}
	var req inputRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "validation_error", "Malformed JSON body", nil)
		return
	}
	actor := who(ctx)
	e, err := h.service.Update(ctx, subject, actor, id, inputOf(req))
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not correct the entry")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, toResponse(*e), actorPtr(actor.AccountID))
}

type deleteRequest struct {
	ExpectedVersion int `json:"expectedVersion" example:"2"`
} // @name IllnessLogDelete

// Delete handles DELETE /children/{childId}/illness-log/{entryId} and DELETE /accounts/{accountId}/illness-log/{entryId}.
//
//	@Summary		Delete an entry for real
//	@Description	Body `{expectedVersion}`. Same permissions and conflicts as the correction. Every plan.
//	@Tags			illness-log
//	@Accept			json
//	@Produce		json
//	@Param			childId	path	string			true	"Child UUID"
//	@Param			entryId	path	string			true	"Entry UUID"
//	@Param			payload	body	deleteRequest	true	"The version the screen saw"
//	@Success		204
//	@Failure		403	{object}	errorDoc	"Somebody else's entry (illness_log_forbidden)"
//	@Failure		404	{object}	errorDoc	"No such entry for this subject"
//	@Failure		409	{object}	errorDoc	"Another version is saved (illness_log_conflict)"
//	@Security		ClerkSession
//	@Failure		401	{object}	errorDoc	"No valid Clerk session"
//	@Router			/children/{childId}/illness-log/{entryId} [delete]
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	id, ok := h.responder.RouteUUID(w, r, "entryId", notFoundBody(), nil)
	if !ok {
		return
	}
	var req deleteRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.responder.WriteJSONError(ctx, w, http.StatusBadRequest, "validation_error", "Malformed JSON body", nil)
		return
	}
	actor := who(ctx)
	if err := h.service.Delete(ctx, subject, actor, id, req.ExpectedVersion); err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not delete the entry")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type chartPointDoc struct {
	ID               string  `json:"id"`
	RecordedAt       string  `json:"recordedAt" example:"2026-12-03T09:10:00Z"`
	UTCOffsetMinutes int     `json:"utcOffsetMinutes" example:"-360"`
	Temperature      float64 `json:"temperature" example:"38.5"`
	MeasureSite      *string `json:"measureSite"`
} // @name IllnessLogChartPoint

type chartResponse struct {
	Points []chartPointDoc `json:"points"`
	First  *string         `json:"first"`
	Last   *string         `json:"last"`
} // @name IllnessLogChart

type planLimitDoc struct {
	Error   string `json:"error" example:"freemium_consultation_limit_exceeded"`
	Message string `json:"message"`
	Reason  string `json:"reason" example:"illness_chart"`
} // @name IllnessLogPlanLimit

// Chart handles GET /children/{childId}/illness-log/chart and GET /accounts/{accountId}/illness-log/chart.
//
//	@Summary		The temperatures written down, for the chart (paid plan)
//	@Description	The plan is decided first: without the paid plan, 422 `freemium_consultation_limit_exceeded` with reason `illness_chart`
//	@Description	and no data. `from`/`to` (RFC 3339) are the visible period, at most 400 days when both are sent; with neither, every
//	@Description	temperature. Only what was written: nothing computed, no reference.
//	@Tags			illness-log
//	@Produce		json
//	@Param			childId	path		string	true	"Child UUID"
//	@Param			from	query		string	false	"Start of the period (RFC 3339)"
//	@Param			to		query		string	false	"End of the period (RFC 3339)"
//	@Success		200		{object}	chartResponse
//	@Failure		400		{object}	errorDoc		"A bad period"
//	@Failure		422		{object}	planLimitDoc	"Not the paid plan"
//	@Security		ClerkSession
//	@Failure		401		{object}	errorDoc	"No valid Clerk session"
//	@Router			/children/{childId}/illness-log/chart [get]
func (h *Handler) Chart(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	param := subjectParam(r)
	subjectID, ok := h.responder.RouteUUID(w, r, param, notFoundBody(), nil)
	if !ok {
		return
	}
	subject := subjectFor(param, subjectID)
	actor := who(ctx)
	q, bad := parseChartQuery(r)
	chart, err := h.service.Chart(ctx, subject, q)
	if err == nil && len(bad) > 0 {
		err = bad
	}
	if err != nil {
		h.writeError(ctx, w, err, actor.AccountID, "Could not build the illness chart")
		return
	}
	h.responder.WriteJSON(ctx, w, http.StatusOK, chartResponseOf(chart), actorPtr(actor.AccountID))
}

// parseChartQuery reads the period of the chart (`from` and `to`, RFC 3339); a missing bound is open.
func parseChartQuery(r *http.Request) (ChartQuery, ValidationErrors) {
	var bad ValidationErrors
	parse := func(name string) *time.Time {
		raw := r.URL.Query().Get(name)
		if raw == "" {
			return nil
		}
		t, err := time.Parse(time.RFC3339, raw)
		if err != nil {
			bad = append(bad, httpx.FieldError{Field: name, Message: CodeInvalid})
			return nil
		}
		t = t.UTC()
		return &t
	}
	q := ChartQuery{From: parse("from"), To: parse("to")}
	return q, bad
}

func chartResponseOf(chart Chart) chartResponse {
	out := chartResponse{Points: make([]chartPointDoc, 0, len(chart.Points))}
	for _, p := range chart.Points {
		out.Points = append(out.Points, chartPointDoc{ID: p.ID.String(), RecordedAt: formatTime(p.RecordedAt),
			UTCOffsetMinutes: p.UTCOffsetMinutes, Temperature: p.Temperature(), MeasureSite: p.MeasureSite})
	}
	if chart.First != nil {
		f := formatTime(*chart.First)
		out.First = &f
	}
	if chart.Last != nil {
		l := formatTime(*chart.Last)
		out.Last = &l
	}
	return out
}
