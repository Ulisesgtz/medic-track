package doctors_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := doctors.NewHandler(doctors.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/accounts/{accountId}/doctors", h.ListDoctors)
	r.Post("/accounts/{accountId}/doctors", h.CreateDoctor)
	r.Get("/accounts/{accountId}/doctors/unlinked-names", h.UnlinkedNames)
	r.Get("/doctors/{doctorId}", h.GetDoctor)
	r.Put("/doctors/{doctorId}", h.UpdateDoctor)
	r.Delete("/doctors/{doctorId}", h.DeleteDoctor)
	acc := `{"error":"account_not_found","message":"Not found"}`
	doc := `{"error":"doctor_not_found","message":"Not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/accounts/x/doctors", acc},
		{http.MethodPost, "/accounts/x/doctors", acc},
		{http.MethodGet, "/accounts/x/doctors/unlinked-names", acc},
		{http.MethodGet, "/doctors/x", doc},
		{http.MethodPut, "/doctors/x", doc},
		{http.MethodDelete, "/doctors/x", doc},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
