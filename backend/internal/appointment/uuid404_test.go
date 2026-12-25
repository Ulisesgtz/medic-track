package appointment_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/appointment"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// A malformed id in the route answers the same 404 body whatever the parameter is (child, consultation, appointment or
// account): the app never tells which kind of thing was missing. It never reaches the database.
func TestHandlers_MalformedRouteIDAnswersTheSame404(t *testing.T) {
	h := appointment.NewHandler(appointment.NewService(nil), httpx.NewResponder(&capture{}))
	r := chi.NewRouter()
	r.Get("/children/{childId}/appointments", h.ForChild)
	r.Get("/consultations/{consultationId}/appointment", h.ForConsultation)
	r.Post("/consultations/{consultationId}/appointments", h.Create)
	r.Post("/children/{childId}/appointments", h.CreateForChild)
	r.Get("/appointments/{appointmentId}", h.Get)
	r.Patch("/appointments/{appointmentId}", h.Update)
	r.Post("/appointments/{appointmentId}/status", h.SetStatus)
	r.Put("/appointments/{appointmentId}/my-reminders", h.SetMyReminders)
	r.Get("/accounts/{accountId}/appointments", h.ForPerson)
	r.Post("/accounts/{accountId}/appointments", h.CreateOwn)

	for method, paths := range map[string][]string{
		http.MethodGet:   {"/children/x/appointments", "/consultations/x/appointment", "/appointments/x", "/accounts/x/appointments"},
		http.MethodPost:  {"/consultations/x/appointments", "/children/x/appointments", "/appointments/x/status", "/accounts/x/appointments"},
		http.MethodPatch: {"/appointments/x"},
		http.MethodPut:   {"/appointments/x/my-reminders"},
	} {
		for _, path := range paths {
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(`{}`)))
			require.Equal(t, http.StatusNotFound, rec.Code, method+" "+path)
			require.JSONEq(t, `{"error":"appointment_not_found","message":"Appointment not found"}`, rec.Body.String(), method+" "+path)
		}
	}
}
