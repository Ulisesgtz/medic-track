package consultation_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// withSession gives the request the access the router's guards would have put there.
func withSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(w, r.WithContext(access.WithAccess(r.Context(), access.Access{Level: access.Full, ActorAccountID: uuid.New()})))
	})
}

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := consultation.NewHandler(consultation.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Use(withSession)
	r.Get("/children/{childId}/consultations", h.ListConsultations)
	r.Get("/children/{childId}/overview", h.GetChildOverview)
	r.Get("/children/{childId}/as-needed", h.ListAsNeededForChild)
	r.Post("/children/{childId}/consultations/search", h.SearchConsultations)
	r.Get("/children/{childId}/history-options", h.HistoryOptions)
	r.Post("/children/{childId}/consultations", h.CreateConsultation)
	r.Get("/consultations/{consultationId}", h.GetConsultation)
	r.Get("/consultations/{consultationId}/photo", h.GetPhoto)
	r.Patch("/consultations/{consultationId}/doses/{doseId}", h.UpdateDose)
	r.Put("/consultations/{consultationId}", h.UpdateConsultation)
	r.Post("/consultations/{consultationId}/medications/{medicationId}/end", h.EndTreatment)
	r.Post("/consultations/{consultationId}/medications/{medicationId}/extend", h.ExtendTreatment)
	r.Post("/consultations/{consultationId}/medications/{medicationId}/given", h.RecordGiven)
	r.Patch("/consultations/{consultationId}/medications/{medicationId}/given/{givenId}", h.UpdateGiven)
	r.Delete("/consultations/{consultationId}/medications/{medicationId}/given/{givenId}", h.DeleteGiven)
	r.Put("/consultations/{consultationId}/my-reminders", h.SetOwnReminders)
	r.Get("/accounts/{accountId}/consultations", h.ListOwnConsultations)
	r.Post("/accounts/{accountId}/consultations", h.CreateOwnConsultation)
	r.Get("/accounts/{accountId}/overview", h.GetOwnOverview)
	r.Get("/accounts/{accountId}/as-needed", h.ListAsNeededForPerson)
	r.Post("/accounts/{accountId}/consultations/search", h.SearchOwnConsultations)
	r.Get("/accounts/{accountId}/history-options", h.OwnHistoryOptions)
	r.Put("/accounts/{accountId}/consultation-sharing", h.SetSharing)
	id := uuid.NewString()
	child := `{"error":"child_not_found","message":"Child not found"}`
	cons := `{"error":"consultation_not_found","message":"Consultation not found"}`
	dose := `{"error":"dose_not_found","message":"Dose not found"}`
	med := `{"error":"medication_not_found","message":"Medication not found"}`
	acc := `{"error":"account_not_found","message":"Account not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/children/x/consultations", child},
		{http.MethodGet, "/children/x/overview", child},
		{http.MethodGet, "/children/x/as-needed", child},
		{http.MethodPost, "/children/x/consultations/search", child},
		{http.MethodGet, "/children/x/history-options", child},
		{http.MethodPost, "/children/x/consultations", child},
		{http.MethodGet, "/consultations/x", cons},
		{http.MethodGet, "/consultations/x/photo", cons},
		{http.MethodPut, "/consultations/x", cons},
		{http.MethodPut, "/consultations/x/my-reminders", cons},
		{http.MethodPatch, "/consultations/x/doses/" + id, dose},
		{http.MethodPatch, "/consultations/" + id + "/doses/x", dose},
		{http.MethodPost, "/consultations/x/medications/" + id + "/end", med},
		{http.MethodPost, "/consultations/" + id + "/medications/x/end", med},
		{http.MethodPost, "/consultations/x/medications/" + id + "/extend", med},
		{http.MethodPost, "/consultations/" + id + "/medications/x/extend", med},
		{http.MethodPost, "/consultations/x/medications/" + id + "/given", med},
		{http.MethodPost, "/consultations/" + id + "/medications/x/given", med},
		{http.MethodPatch, "/consultations/x/medications/" + id + "/given/" + id, med},
		{http.MethodPatch, "/consultations/" + id + "/medications/x/given/" + id, med},
		{http.MethodPatch, "/consultations/" + id + "/medications/" + id + "/given/x", med},
		{http.MethodDelete, "/consultations/x/medications/" + id + "/given/" + id, med},
		{http.MethodDelete, "/consultations/" + id + "/medications/x/given/" + id, med},
		{http.MethodDelete, "/consultations/" + id + "/medications/" + id + "/given/x", med},
		{http.MethodGet, "/accounts/x/consultations", acc},
		{http.MethodPost, "/accounts/x/consultations", acc},
		{http.MethodGet, "/accounts/x/overview", acc},
		{http.MethodGet, "/accounts/x/as-needed", acc},
		{http.MethodPost, "/accounts/x/consultations/search", acc},
		{http.MethodGet, "/accounts/x/history-options", acc},
		{http.MethodPut, "/accounts/x/consultation-sharing", acc},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
