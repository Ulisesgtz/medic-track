package growth_test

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
	"github.com/Ulisesgtz/medic-track/backend/internal/growth"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := growth.NewHandler(growth.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/children/{childId}/growth-measurements", h.ListMeasurements)
	r.Post("/children/{childId}/growth-measurements", h.CreateMeasurement)
	r.Put("/children/{childId}/growth-measurements/{measurementId}", h.UpdateMeasurement)
	r.Delete("/children/{childId}/growth-measurements/{measurementId}", h.DeleteMeasurement)
	r.Put("/children/{childId}/growth-reference", h.SetReference)
	r.Get("/children/{childId}/growth-chart", h.GetChart)
	id := uuid.NewString()
	child := `{"error":"child_not_found","message":"Not found"}`
	meas := `{"error":"measurement_not_found","message":"Not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/children/x/growth-measurements", child},
		{http.MethodPost, "/children/x/growth-measurements", child},
		{http.MethodPut, "/children/x/growth-measurements/" + id, child},
		{http.MethodDelete, "/children/x/growth-measurements/" + id, child},
		{http.MethodPut, "/children/x/growth-reference", child},
		{http.MethodGet, "/children/x/growth-chart", child},
		{http.MethodPut, "/children/" + id + "/growth-measurements/x", meas},
		{http.MethodDelete, "/children/" + id + "/growth-measurements/x", meas},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
