package childprofile_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/childprofile"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func TestUpdateChild_MalformedChildIDIsChildNotFound(t *testing.T) {
	h := childprofile.NewHandler(nil, httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Put("/children/{childId}", h.UpdateChild)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/children/x", strings.NewReader(`{}`)))
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.JSONEq(t, `{"error":"child_not_found","message":"Child not found"}`, rec.Body.String())
}
