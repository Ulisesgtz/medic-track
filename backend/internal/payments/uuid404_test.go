package payments_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/payments"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestHandlers_MalformedAccountIDIsAccountNotFound(t *testing.T) {
	h := payments.NewHandler(nil, httpx.NewResponder(discardRecorder{}), payments.Config{})
	r := chi.NewRouter()
	r.Get("/accounts/{accountId}/subscription", h.GetSubscription)
	r.Post("/accounts/{accountId}/subscription", h.Subscribe)
	r.Post("/accounts/{accountId}/subscription/cancel", h.Cancel)

	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/accounts/x/subscription"},
		{http.MethodPost, "/accounts/x/subscription"},
		{http.MethodPost, "/accounts/x/subscription/cancel"},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, nil))
		require.Equal(t, http.StatusNotFound, rec.Code, c.path)
		require.JSONEq(t, `{"error":"account_not_found","message":"Account not found"}`, rec.Body.String(), c.path)
	}
}
