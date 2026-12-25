package family_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/clerk/clerk-sdk-go/v2"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/family"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// withSession gives the request a verified session, as RequireSession would.
func withSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims := &clerk.SessionClaims{}
		claims.Subject = "user_" + uuid.NewString()
		next.ServeHTTP(w, r.WithContext(clerk.ContextWithSessionClaims(r.Context(), claims)))
	})
}

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := family.NewHandler(family.NewService(nil, nil, nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Use(withSession)
	r.Post("/family/invitations/{invitationId}/resend", h.ResendInvitation)
	r.Post("/family/invitations/{invitationId}/cancel", h.CancelInvitation)
	r.Post("/family/members/{memberId}/remove", h.RemoveMember)
	inv := `{"error":"invitation_not_found","message":"Invitation not found"}`
	mem := `{"error":"member_not_found","message":"Member not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodPost, "/family/invitations/x/resend", inv},
		{http.MethodPost, "/family/invitations/x/cancel", inv},
		{http.MethodPost, "/family/members/x/remove", mem},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
