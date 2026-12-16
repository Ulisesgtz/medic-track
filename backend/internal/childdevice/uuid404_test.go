package childdevice_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/childdevice"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// Malformed ids in the route (and a request that carries no actor) answer one fixed 404 per endpoint; a valid pair of ids
// with no actor must not get further than that answer.
func TestHandlers_MalformedIDsAreNotFound(t *testing.T) {
	h := childdevice.NewHandler(nil, httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Post("/children/{childId}/device-links", h.CreateLink)
	r.Get("/children/{childId}/device-links", h.List)
	r.Post("/children/{childId}/device-links/{linkId}/revoke", h.Revoke)
	r.Patch("/children/{childId}/device-links/{linkId}", h.Update)
	id := uuid.NewString()
	childBody := `{"error":"child_not_found","message":"No child exists for this id"}`
	phoneBody := `{"error":"not_found","message":"No such phone"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodPost, "/children/x/device-links", childBody},
		{http.MethodPost, "/children/" + id + "/device-links", childBody}, // valid id but nobody is acting
		{http.MethodGet, "/children/x/device-links", childBody},
		{http.MethodPost, "/children/x/device-links/" + id + "/revoke", phoneBody},
		{http.MethodPost, "/children/" + id + "/device-links/x/revoke", phoneBody},
		{http.MethodPost, "/children/" + id + "/device-links/" + id + "/revoke", phoneBody}, // nobody is acting
		{http.MethodPatch, "/children/x/device-links/" + id, phoneBody},
		{http.MethodPatch, "/children/" + id + "/device-links/x", phoneBody},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
