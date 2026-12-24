package cabinet_test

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

	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type lineRecorder struct{ entries chan *errorlog.Entry }

func (l lineRecorder) Create(_ context.Context, e *errorlog.Entry) error { l.entries <- e; return nil }

// Every endpoint (and every parameter of it) must have its own file:line in error_logs for a malformed id: the line of the
// handler that called RouteUUID, never one shared through a helper.
func TestRoutes_EachMalformedIDIsLoggedFromItsOwnHandlerLine(t *testing.T) {
	rec := lineRecorder{entries: make(chan *errorlog.Entry, 4)}
	h := cabinet.NewHandler(cabinet.NewService(nil), httpx.NewResponder(rec))
	r := chi.NewRouter()
	r.Get("/accounts/{accountId}/medicine-cabinet", h.ListItems)
	r.Post("/accounts/{accountId}/medicine-cabinet", h.CreateItem)
	r.Get("/accounts/{accountId}/medicine-cabinet/{itemId}", h.GetItem)
	r.Put("/accounts/{accountId}/medicine-cabinet/{itemId}", h.UpdateItem)
	r.Delete("/accounts/{accountId}/medicine-cabinet/{itemId}", h.DeleteItem)
	r.Get("/accounts/{accountId}/medicine-cabinet/{itemId}/photo", h.GetPhoto)

	id := uuid.NewString()
	_ = id

	seen := map[string]string{}
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/accounts/x/medicine-cabinet"},
		{http.MethodPost, "/accounts/x/medicine-cabinet"},
		{http.MethodGet, "/accounts/x/medicine-cabinet/" + id + ""},
		{http.MethodPut, "/accounts/x/medicine-cabinet/" + id + ""},
		{http.MethodDelete, "/accounts/x/medicine-cabinet/" + id + ""},
		{http.MethodGet, "/accounts/x/medicine-cabinet/" + id + "/photo"},
		{http.MethodGet, "/accounts/" + id + "/medicine-cabinet/x"},
		{http.MethodPut, "/accounts/" + id + "/medicine-cabinet/x"},
		{http.MethodDelete, "/accounts/" + id + "/medicine-cabinet/x"},
		{http.MethodGet, "/accounts/" + id + "/medicine-cabinet/x/photo"},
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
