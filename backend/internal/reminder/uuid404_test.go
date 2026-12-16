package reminder_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestHandlers_MalformedAccountIDIsAccountNotFound(t *testing.T) {
	h := reminder.NewHandler(nil, httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Post("/accounts/{accountId}/reminder-devices", h.RegisterDevice)
	r.Post("/accounts/{accountId}/reminder-devices/remove", h.RemoveDevice)

	for _, path := range []string{"/accounts/x/reminder-devices", "/accounts/x/reminder-devices/remove"} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, path)
		require.JSONEq(t, `{"error":"account_not_found","message":"Account not found"}`, rec.Body.String(), path)
	}
}
