package dataexport_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/dataexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestExportOwn_MalformedAccountIDIsAccountNotFound(t *testing.T) {
	h := dataexport.NewHandler(httpx.NewResponder(discardRecorder{}), nil, nil)
	r := chi.NewRouter()
	r.Post("/accounts/{accountId}/data-export", h.ExportOwn)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/accounts/x/data-export", nil))
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.JSONEq(t, `{"error":"account_not_found","message":"No account exists for this id"}`, rec.Body.String())
}
