package accountdeletion_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/accountdeletion"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestHandlers_MalformedAccountIDIsAccountNotFound(t *testing.T) {
	h := accountdeletion.NewHandler(nil, httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/accounts/{accountId}/deletion", h.GetDeletion)
	r.Post("/accounts/{accountId}/deletion", h.RequestDeletion)
	r.Post("/accounts/{accountId}/deletion/cancel", h.CancelDeletion)

	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/accounts/x/deletion"},
		{http.MethodPost, "/accounts/x/deletion"},
		{http.MethodPost, "/accounts/x/deletion/cancel"},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, nil))
		require.Equal(t, http.StatusNotFound, rec.Code, c.path)
		require.JSONEq(t, `{"error":"account_not_found","message":"No account exists for this id"}`, rec.Body.String(), c.path)
	}
}
