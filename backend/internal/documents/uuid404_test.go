package documents_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// withSession gives the request the access the router's guards would have put there.
func withSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(w, r.WithContext(access.WithAccess(r.Context(), access.Access{Level: access.Full, ActorAccountID: uuid.New()})))
	})
}

// A malformed id in the route (written here as "x") answers a fixed 404 per parameter, before anything else happens.
func TestHandlers_MalformedRouteIDsAreNotFound(t *testing.T) {
	h := documents.NewHandler(documents.NewService(nil), httpx.NewResponder(discardRecorder{}))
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
	r.Get("/accounts/{accountId}/documents", h.List)
	r.Get("/accounts/{accountId}/documents/{documentId}", h.Get)
	r.Get("/accounts/{accountId}/documents/{documentId}/files/{fileId}", h.File)
	r.Post("/accounts/{accountId}/documents", h.Create)
	r.Put("/accounts/{accountId}/documents/{documentId}", h.Update)
	r.Delete("/accounts/{accountId}/documents/{documentId}", h.Delete)
	r.Post("/accounts/{accountId}/document-uploads", h.Upload)
	r.Delete("/accounts/{accountId}/document-uploads/{uploadId}", h.DeleteUpload)
	id := uuid.NewString()
	want := `{"error":"not_found","message":"Not found"}`

	for _, c := range []struct{ method, path, want string }{
		{http.MethodGet, "/children/x/documents", want},
		{http.MethodGet, "/children/x/documents/" + id, want},
		{http.MethodGet, "/children/x/documents/" + id + "/files/" + id, want},
		{http.MethodPost, "/children/x/documents", want},
		{http.MethodPut, "/children/x/documents/" + id, want},
		{http.MethodDelete, "/children/x/documents/" + id, want},
		{http.MethodPost, "/children/x/document-uploads", want},
		{http.MethodDelete, "/children/x/document-uploads/" + id, want},
		{http.MethodGet, "/accounts/x/documents", want},
		{http.MethodGet, "/accounts/x/documents/" + id, want},
		{http.MethodGet, "/accounts/x/documents/" + id + "/files/" + id, want},
		{http.MethodPost, "/accounts/x/documents", want},
		{http.MethodPut, "/accounts/x/documents/" + id, want},
		{http.MethodDelete, "/accounts/x/documents/" + id, want},
		{http.MethodPost, "/accounts/x/document-uploads", want},
		{http.MethodDelete, "/accounts/x/document-uploads/" + id, want},
		{http.MethodGet, "/children/" + id + "/documents/x", want},
		{http.MethodGet, "/children/" + id + "/documents/x/files/" + id, want},
		{http.MethodGet, "/children/" + id + "/documents/" + id + "/files/x", want},
		{http.MethodPut, "/children/" + id + "/documents/x", want},
		{http.MethodDelete, "/children/" + id + "/documents/x", want},
		{http.MethodDelete, "/children/" + id + "/document-uploads/x", want},
		{http.MethodGet, "/accounts/" + id + "/documents/x", want},
		{http.MethodGet, "/accounts/" + id + "/documents/x/files/" + id, want},
		{http.MethodGet, "/accounts/" + id + "/documents/" + id + "/files/x", want},
		{http.MethodPut, "/accounts/" + id + "/documents/x", want},
		{http.MethodDelete, "/accounts/" + id + "/documents/x", want},
		{http.MethodDelete, "/accounts/" + id + "/document-uploads/x", want},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(`{}`)))
		require.Equal(t, http.StatusNotFound, rec.Code, c.method+" "+c.path)
		require.JSONEq(t, c.want, rec.Body.String(), c.method+" "+c.path)
	}
}
