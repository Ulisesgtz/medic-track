package cabinet_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := cabinet.NewHandler(cabinet.NewService(nil), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/accounts/{accountId}/medicine-cabinet", h.ListItems)
	r.Post("/accounts/{accountId}/medicine-cabinet", h.CreateItem)
	r.Get("/accounts/{accountId}/medicine-cabinet/{itemId}", h.GetItem)
	r.Put("/accounts/{accountId}/medicine-cabinet/{itemId}", h.UpdateItem)
	r.Delete("/accounts/{accountId}/medicine-cabinet/{itemId}", h.DeleteItem)
	r.Get("/accounts/{accountId}/medicine-cabinet/{itemId}/photo", h.GetPhoto)
	id := uuid.NewString()
	acc := `{"error":"account_not_found","message":"Not found"}`
	item := `{"error":"item_not_found","message":"Medicine not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/accounts/x/medicine-cabinet", acc},
		{http.MethodPost, "/accounts/x/medicine-cabinet", acc},
		{http.MethodGet, "/accounts/x/medicine-cabinet/" + id, acc},
		{http.MethodPut, "/accounts/x/medicine-cabinet/" + id, acc},
		{http.MethodDelete, "/accounts/x/medicine-cabinet/" + id, acc},
		{http.MethodGet, "/accounts/x/medicine-cabinet/" + id + "/photo", acc},
		{http.MethodGet, "/accounts/" + id + "/medicine-cabinet/x", item},
		{http.MethodPut, "/accounts/" + id + "/medicine-cabinet/x", item},
		{http.MethodDelete, "/accounts/" + id + "/medicine-cabinet/x", item},
		{http.MethodGet, "/accounts/" + id + "/medicine-cabinet/x/photo", item},
		{http.MethodGet, "/accounts/x/medicine-cabinet/x", acc},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
