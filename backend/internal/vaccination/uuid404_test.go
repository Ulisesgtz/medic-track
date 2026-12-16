package vaccination_test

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
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := vaccination.NewHandler(vaccination.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/children/{childId}/vaccinations", h.ListVaccinations)
	r.Post("/children/{childId}/vaccinations", h.CreateVaccination)
	r.Patch("/children/{childId}/vaccinations/{vaccinationId}", h.UpdateVaccination)
	r.Delete("/children/{childId}/vaccinations/{vaccinationId}", h.DeleteVaccination)
	r.Get("/children/{childId}/vaccine-card-photos", h.ListPhotos)
	r.Post("/children/{childId}/vaccine-card-photos", h.AddPhoto)
	r.Get("/children/{childId}/vaccine-card-photos/{photoId}", h.GetPhoto)
	r.Delete("/children/{childId}/vaccine-card-photos/{photoId}", h.DeletePhoto)
	id := uuid.NewString()
	want := `{"error":"vaccination_not_found","message":"Not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/children/x/vaccinations", want},
		{http.MethodPost, "/children/x/vaccinations", want},
		{http.MethodPatch, "/children/x/vaccinations/" + id, want},
		{http.MethodDelete, "/children/x/vaccinations/" + id, want},
		{http.MethodPatch, "/children/" + id + "/vaccinations/x", want},
		{http.MethodDelete, "/children/" + id + "/vaccinations/x", want},
		{http.MethodGet, "/children/x/vaccine-card-photos", want},
		{http.MethodPost, "/children/x/vaccine-card-photos", want},
		{http.MethodGet, "/children/x/vaccine-card-photos/" + id, want},
		{http.MethodDelete, "/children/x/vaccine-card-photos/" + id, want},
		{http.MethodGet, "/children/" + id + "/vaccine-card-photos/x", want},
		{http.MethodDelete, "/children/" + id + "/vaccine-card-photos/x", want},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
