package account_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// A malformed account id in the route is "no account" (a stale or corrupt saved id), with the same body everywhere.
func TestHandlers_MalformedAccountIDIsAccountNotFound(t *testing.T) {
	h := account.NewHandler(account.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/accounts/{accountId}", h.GetAccount)
	r.Post("/accounts/{accountId}/children", h.AddChild)
	r.Post("/accounts/{accountId}/disclaimer-acceptance", h.AcceptDisclaimer)
	r.Put("/accounts/{accountId}/first-use-guide", h.SetFirstUseGuide)
	r.Put("/accounts/{accountId}/hidden-children", h.SetHiddenChildren)
	r.Patch("/accounts/{accountId}/reminder-settings", h.UpdateReminderSettings)

	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/accounts/x"},
		{http.MethodPost, "/accounts/x/children"},
		{http.MethodPost, "/accounts/x/disclaimer-acceptance"},
		{http.MethodPut, "/accounts/x/first-use-guide"},
		{http.MethodPut, "/accounts/x/hidden-children"},
		{http.MethodPatch, "/accounts/x/reminder-settings"},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, `{"error":"account_not_found","message":"Account not found"}`, rec.Body.String(), c.method+" "+c.path)
	}
}
