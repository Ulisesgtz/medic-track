package consultation_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type lineRecorder struct{ entries chan *errorlog.Entry }

func (l lineRecorder) Create(_ context.Context, e *errorlog.Entry) error { l.entries <- e; return nil }

// Every endpoint (and every parameter of it) must have its own file:line in error_logs for a malformed id: the line of the
// handler that called RouteUUID, never one shared through a helper.
func TestGivenRoutes_EachMalformedIDIsLoggedFromItsOwnHandlerLine(t *testing.T) {
	rec := lineRecorder{entries: make(chan *errorlog.Entry, 4)}
	h := consultation.NewHandler(consultation.NewService(nil), httpx.NewResponder(rec))
	r := chi.NewRouter()
	r.Use(withSession)
	r.Post("/consultations/{consultationId}/medications/{medicationId}/given", h.RecordGiven)
	r.Patch("/consultations/{consultationId}/medications/{medicationId}/given/{givenId}", h.UpdateGiven)
	r.Delete("/consultations/{consultationId}/medications/{medicationId}/given/{givenId}", h.DeleteGiven)

	id := uuid.NewString()
	_ = id

	seen := map[string]string{}
	for _, c := range []struct{ method, path string }{
		{http.MethodPost, "/consultations/x/medications/" + id + "/given"},
		{http.MethodPost, "/consultations/" + id + "/medications/x/given"},
		{http.MethodPatch, "/consultations/x/medications/" + id + "/given/" + id + ""},
		{http.MethodPatch, "/consultations/" + id + "/medications/x/given/" + id + ""},
		{http.MethodPatch, "/consultations/" + id + "/medications/" + id + "/given/x"},
		{http.MethodDelete, "/consultations/x/medications/" + id + "/given/" + id + ""},
		{http.MethodDelete, "/consultations/" + id + "/medications/x/given/" + id + ""},
		{http.MethodDelete, "/consultations/" + id + "/medications/" + id + "/given/x"},
	} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, w.Code, c.method+" "+c.path)
		select {
		case e := <-rec.entries:
			at := fmt.Sprintf("%s:%d", e.File, e.Line)
			name := c.method + " " + c.path
			require.NotContains(t, seen, at, "%s and %s are logged from the same line", name, seen[at])
			seen[at] = name
		case <-time.After(2 * time.Second):
			t.Fatal("no error_logs entry for " + c.method + " " + c.path)
		}
	}
}
