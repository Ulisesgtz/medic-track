package supplement_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := supplement.NewHandler(supplement.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/children/{childId}/routines", h.ListRoutines)
	r.Post("/children/{childId}/routines", h.CreateRoutine)
	r.Get("/routines/{routineId}", h.GetRoutine)
	r.Patch("/routines/{routineId}/doses/{doseId}", h.UpdateDose)
	r.Put("/routines/{routineId}/my-reminders", h.SetMyReminders)
	r.Post("/routines/{routineId}/done", h.MarkRoutineDone)
	r.Patch("/routines/{routineId}", h.UpdateRoutine)
	r.Put("/routines/{routineId}/activity-type", h.SetActivityType)
	r.Post("/routines/{routineId}/pause", h.PauseRoutine)
	r.Post("/routines/{routineId}/resume", h.ResumeRoutine)
	r.Post("/routines/{routineId}/finish", h.FinishRoutine)
	r.Delete("/routines/{routineId}", h.DeleteRoutine)
	r.Get("/accounts/{accountId}/routines", h.ListPersonalRoutines)
	r.Post("/accounts/{accountId}/routines", h.CreatePersonalRoutine)
	r.Post("/accounts/{accountId}/routines/notice-seen", h.AcknowledgePersonalNotice)
	id := uuid.NewString()
	child := `{"error":"child_not_found","message":"Child not found"}`
	routine := `{"error":"routine_not_found","message":"Routine not found"}`
	dose := `{"error":"dose_not_found","message":"Dose not found"}`
	acc := `{"error":"account_not_found","message":"Account not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/children/x/routines", child},
		{http.MethodPost, "/children/x/routines", child},
		{http.MethodGet, "/routines/x", routine},
		{http.MethodPatch, "/routines/x/doses/" + id, dose},
		{http.MethodPatch, "/routines/" + id + "/doses/x", dose},
		{http.MethodPut, "/routines/x/my-reminders", routine},
		{http.MethodPost, "/routines/x/done", routine},
		{http.MethodPatch, "/routines/x", routine},
		{http.MethodPut, "/routines/x/activity-type", routine},
		{http.MethodPost, "/routines/x/pause", routine},
		{http.MethodPost, "/routines/x/resume", routine},
		{http.MethodPost, "/routines/x/finish", routine},
		{http.MethodDelete, "/routines/x", routine},
		{http.MethodGet, "/accounts/x/routines", acc},
		{http.MethodPost, "/accounts/x/routines", acc},
		{http.MethodPost, "/accounts/x/routines/notice-seen", acc},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
