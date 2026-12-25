package childrecord_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/childrecord"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestHandlers_MalformedChildIDIsChildNotFound(t *testing.T) {
	h := childrecord.NewHandler(nil, httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/children/{childId}/record", h.GetRecord)
	r.Put("/children/{childId}/record", h.PutRecord)

	for _, method := range []string{http.MethodGet, http.MethodPut} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(method, "/children/x/record", strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, method)
		require.JSONEq(t, `{"error":"child_not_found","message":"Child not found"}`, rec.Body.String(), method)
	}
}
