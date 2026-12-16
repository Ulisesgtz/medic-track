package doctorlink_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestHandlers_MalformedIDsAreNotFound(t *testing.T) {
	h := doctorlink.NewHandler(nil, nil, httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Post("/children/{childId}/doctor-links", h.Create)
	r.Get("/children/{childId}/doctor-links", h.List)
	r.Post("/children/{childId}/doctor-links/{linkId}/revoke", h.Revoke)
	id := uuid.NewString()
	childBody := `{"error":"child_not_found","message":"No child exists for this id"}`
	linkBody := `{"error":"link_not_found","message":"No link exists for this child"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodPost, "/children/x/doctor-links", childBody},
		{http.MethodGet, "/children/x/doctor-links", childBody},
		{http.MethodPost, "/children/x/doctor-links/" + id + "/revoke", linkBody},
		{http.MethodPost, "/children/" + id + "/doctor-links/x/revoke", linkBody},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
