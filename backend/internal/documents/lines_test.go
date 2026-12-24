package documents_test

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

	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type lineRecorder struct{ entries chan *errorlog.Entry }

func (l lineRecorder) Create(_ context.Context, e *errorlog.Entry) error { l.entries <- e; return nil }

// Every endpoint (and every parameter of it) must have its own file:line in error_logs for a malformed id: the line of the
// handler that called RouteUUID, never one shared through a helper.
func TestRoutes_EachMalformedIDIsLoggedFromItsOwnHandlerLine(t *testing.T) {
	rec := lineRecorder{entries: make(chan *errorlog.Entry, 4)}
	h := documents.NewHandler(documents.NewService(nil), httpx.NewResponder(rec))
	r := chi.NewRouter()
	r.Use(withSession)
	r.Get("/children/{childId}/documents", h.List)
	r.Get("/children/{childId}/documents/{documentId}", h.Get)
	r.Get("/children/{childId}/documents/{documentId}/files/{fileId}", h.File)
	r.Post("/children/{childId}/documents", h.Create)
	r.Put("/children/{childId}/documents/{documentId}", h.Update)
	r.Delete("/children/{childId}/documents/{documentId}", h.Delete)
	r.Post("/children/{childId}/document-uploads", h.Upload)
	r.Delete("/children/{childId}/document-uploads/{uploadId}", h.DeleteUpload)

	id := uuid.NewString()
	_ = id

	seen := map[string]string{}
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/children/x/documents"},
		{http.MethodGet, "/children/x/documents/" + id + ""},
		{http.MethodGet, "/children/x/documents/" + id + "/files/" + id + ""},
		{http.MethodPost, "/children/x/documents"},
		{http.MethodPut, "/children/x/documents/" + id + ""},
		{http.MethodDelete, "/children/x/documents/" + id + ""},
		{http.MethodPost, "/children/x/document-uploads"},
		{http.MethodDelete, "/children/x/document-uploads/" + id + ""},
		{http.MethodGet, "/children/" + id + "/documents/x"},
		{http.MethodGet, "/children/" + id + "/documents/x/files/" + id + ""},
		{http.MethodGet, "/children/" + id + "/documents/" + id + "/files/x"},
		{http.MethodPut, "/children/" + id + "/documents/x"},
		{http.MethodDelete, "/children/" + id + "/documents/x"},
		{http.MethodDelete, "/children/" + id + "/document-uploads/x"},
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
