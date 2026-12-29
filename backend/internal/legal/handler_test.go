package legal

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

type discardRecorder struct{}

func (discardRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

func get(t *testing.T, path string) (int, map[string]any) {
	t.Helper()
	s := newSample()
	s.add(Terms, "2027-02-01-2", true, "x")["draft"] = true
	h := NewHandler(NewRepository(nil, s.mustLoad(t)), httpx.NewResponder(discardRecorder{}))
	r := chi.NewRouter()
	r.Get("/legal/current", h.Current)
	r.Get("/legal/documents/{document}", h.Document)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return rec.Code, body
}

func TestHandler_Current(t *testing.T) {
	code, body := get(t, "/legal/current")

	require.Equal(t, http.StatusOK, code)
	require.Equal(t, map[string]any{
		"terms":   map[string]any{"version": "2027-02-01-2", "publishedOn": "2027-02-01", "draft": true},
		"privacy": map[string]any{"version": "2027-01-01", "publishedOn": "2027-01-01", "draft": false},
		"consent": map[string]any{"version": "2027-01-01", "documents": "Acepto", "healthData": "Consiento", "declaration": "Declaro"},
	}, body)
}

func TestHandler_Document(t *testing.T) {
	code, body := get(t, "/legal/documents/privacy")

	require.Equal(t, http.StatusOK, code)
	require.Equal(t, map[string]any{"document": "privacy", "version": "2027-01-01", "publishedOn": "2027-01-01", "draft": false,
		"markdown": "## 1. Uno\n\nTexto 2027-01-01 con [liga](/x).\n"}, body)
}

func TestHandler_Document_Unknown(t *testing.T) {
	for _, path := range []string{"/legal/documents/consent", "/legal/documents/nothing"} {
		code, body := get(t, path)
		require.Equal(t, http.StatusNotFound, code)
		require.Equal(t, "legal_document_not_found", body["error"])
	}
}
