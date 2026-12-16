package illnesslog_test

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

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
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
	h := illnesslog.NewHandler(illnesslog.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Use(withSession)
	r.Get("/children/{childId}/illness-log", h.List)
	r.Post("/children/{childId}/illness-log", h.Create)
	r.Get("/children/{childId}/illness-log/chart", h.Chart)
	r.Put("/children/{childId}/illness-log/{entryId}", h.Update)
	r.Delete("/children/{childId}/illness-log/{entryId}", h.Delete)
	r.Get("/accounts/{accountId}/illness-log", h.List)
	r.Post("/accounts/{accountId}/illness-log", h.Create)
	r.Get("/accounts/{accountId}/illness-log/chart", h.Chart)
	r.Put("/accounts/{accountId}/illness-log/{entryId}", h.Update)
	r.Delete("/accounts/{accountId}/illness-log/{entryId}", h.Delete)
	id := uuid.NewString()
	want := `{"error":"not_found","message":"Not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/children/x/illness-log", want},
		{http.MethodPost, "/children/x/illness-log", want},
		{http.MethodGet, "/children/x/illness-log/chart", want},
		{http.MethodPut, "/children/x/illness-log/" + id, want},
		{http.MethodDelete, "/children/x/illness-log/" + id, want},
		{http.MethodGet, "/accounts/x/illness-log", want},
		{http.MethodPost, "/accounts/x/illness-log", want},
		{http.MethodGet, "/accounts/x/illness-log/chart", want},
		{http.MethodPut, "/accounts/x/illness-log/" + id, want},
		{http.MethodDelete, "/accounts/x/illness-log/" + id, want},
		{http.MethodPut, "/children/" + id + "/illness-log/x", want},
		{http.MethodDelete, "/children/" + id + "/illness-log/x", want},
		{http.MethodPut, "/accounts/" + id + "/illness-log/x", want},
		{http.MethodDelete, "/accounts/" + id + "/illness-log/x", want},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
