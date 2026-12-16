package historyexport_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/historyexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestHandlers_MalformedIDIsNotFound(t *testing.T) {
	h := historyexport.NewHandler(nil, httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Post("/children/{childId}/export", h.Export)
	r.Post("/accounts/{accountId}/export", h.ExportOwn)

	for path, want := range map[string]string{
		"/children/x/export": `{"error":"child_not_found","message":"No child exists for this id"}`,
		"/accounts/x/export": `{"error":"account_not_found","message":"No account exists for this id"}`,
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, path)
		require.JSONEq(t, want, rec.Body.String(), path)
	}
}
