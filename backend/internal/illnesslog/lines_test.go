package illnesslog_test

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

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
)

type lineRecorder struct{ entries chan *errorlog.Entry }

func (l lineRecorder) Create(_ context.Context, e *errorlog.Entry) error { l.entries <- e; return nil }

// Every endpoint (and every parameter of it) must have its own file:line in error_logs for a malformed id: the line of the
// handler that called RouteUUID, never one shared through a helper.
func TestRoutes_EachMalformedIDIsLoggedFromItsOwnHandlerLine(t *testing.T) {
	rec := lineRecorder{entries: make(chan *errorlog.Entry, 4)}
	h := illnesslog.NewHandler(illnesslog.NewService(nil), httpx.NewResponder(rec))
	r := chi.NewRouter()
	r.Use(withSession)
	r.Get("/children/{childId}/illness-log", h.List)
	r.Post("/children/{childId}/illness-log", h.Create)
	r.Get("/children/{childId}/illness-log/chart", h.Chart)
	r.Put("/children/{childId}/illness-log/{entryId}", h.Update)
	r.Delete("/children/{childId}/illness-log/{entryId}", h.Delete)

	id := uuid.NewString()
	_ = id

	seen := map[string]string{}
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/children/x/illness-log"},
		{http.MethodPost, "/children/x/illness-log"},
		{http.MethodGet, "/children/x/illness-log/chart"},
		{http.MethodPut, "/children/x/illness-log/" + id + ""},
		{http.MethodDelete, "/children/x/illness-log/" + id + ""},
		{http.MethodPut, "/children/" + id + "/illness-log/x"},
		{http.MethodDelete, "/children/" + id + "/illness-log/x"},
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
