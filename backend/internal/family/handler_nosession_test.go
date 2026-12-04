package family_test

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/family"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// A handler wired without the session middleware (a mistake in the router) answers 401 and never reaches the service, so no
// route can act "as nobody". The router test of internal/server covers the real wiring; this pins the handler's own guard.
func TestEveryHandlerWithoutASessionAnswers401(t *testing.T) {
	e := newEnv(t)
	h := family.NewHandler(e.service, httpx.NewResponder(e.log))
	r := chi.NewRouter()
	r.Get("/family", h.GetFamily)
	r.Post("/family/invitations", h.CreateInvitation)
	r.Post("/family/invitations/preview", h.PreviewInvitation)
	r.Post("/family/invitations/accept", h.AcceptInvitation)
	r.Post("/family/invitations/decline", h.DeclineInvitation)
	r.Post("/family/invitations/{invitationId}/resend", h.ResendInvitation)
	r.Post("/family/invitations/{invitationId}/cancel", h.CancelInvitation)
	r.Post("/family/members/{memberId}/remove", h.RemoveMember)
	r.Post("/family/leave", h.LeaveFamily)

	const id = "6f8f1d5e-6c0e-4a43-9d3a-2d0d6f1f6f10"
	for _, route := range []struct{ method, path string }{
		{http.MethodGet, "/family"},
		{http.MethodPost, "/family/invitations"},
		{http.MethodPost, "/family/invitations/preview"},
		{http.MethodPost, "/family/invitations/accept"},
		{http.MethodPost, "/family/invitations/decline"},
		{http.MethodPost, "/family/invitations/" + id + "/resend"},
		{http.MethodPost, "/family/invitations/" + id + "/cancel"},
		{http.MethodPost, "/family/members/" + id + "/remove"},
		{http.MethodPost, "/family/leave"},
	} {
		t.Run(route.method+" "+route.path, func(t *testing.T) {
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(route.method, route.path, bytes.NewBufferString(`{"token":"x"}`)))
			require.Equal(t, http.StatusUnauthorized, rec.Code)
		})
	}
}
