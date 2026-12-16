package httpx_test

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// routeUUIDRouter mounts a handler that calls RouteUUID on "/things/{thingId}" and reports where the call was made.
func routeUUIDRouter(responder *httpx.Responder, acc *uuid.UUID, got *uuid.UUID, answered *bool, callLine *int) http.Handler {
	r := chi.NewRouter()
	r.Get("/things/{thingId}", func(w http.ResponseWriter, req *http.Request) {
		_, _, line, _ := runtime.Caller(0)
		*callLine = line + 2
		id, ok := responder.RouteUUID(w, req, "thingId", map[string]string{"error": "thing_not_found", "message": "Thing not found"}, acc)
		*answered = ok
		if !ok {
			return
		}
		*got = id
	})
	return r
}

func TestRouteUUID_ValidWritesNothing(t *testing.T) {
	recorder := newFakeRecorder()
	responder := httpx.NewResponder(recorder)
	want := uuid.New()
	var got uuid.UUID
	var ok bool
	var line int
	rec := httptest.NewRecorder()

	routeUUIDRouter(responder, nil, &got, &ok, &line).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/things/"+want.String(), nil))

	require.True(t, ok)
	require.Equal(t, want, got)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Empty(t, rec.Body.String())
	require.Empty(t, rec.Header().Get("Content-Type"))
	require.Nil(t, recorder.lastEntry())
}

func TestRouteUUID_MalformedAnswers404AndLogsTheCaller(t *testing.T) {
	recorder := newFakeRecorder()
	responder := httpx.NewResponder(recorder)
	acc := uuid.New()
	var got uuid.UUID
	var ok bool
	var line int
	rec := httptest.NewRecorder()

	routeUUIDRouter(responder, &acc, &got, &ok, &line).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/things/not-a-uuid", nil))
	recorder.waitForRecord(t)

	require.False(t, ok)
	require.Equal(t, uuid.Nil, got)
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.Equal(t, "application/json", rec.Header().Get("Content-Type"))
	require.JSONEq(t, `{"error":"thing_not_found","message":"Thing not found"}`, rec.Body.String())

	entry := recorder.lastEntry()
	require.NotNil(t, entry)
	require.Equal(t, "Thing not found", entry.Message)
	require.Equal(t, 404, *entry.HTTPStatus)
	require.Equal(t, acc, *entry.AccountID)
	require.Equal(t, "/things/{thingId}", entry.Endpoint)
	_, thisFile, _, _ := runtime.Caller(0)
	require.Equal(t, filepath.ToSlash(thisFile), filepath.ToSlash(entry.File))
	require.Equal(t, line, entry.Line)
}

func TestRouteUUID_BodyWithoutMessageLogsStatusText(t *testing.T) {
	recorder := newFakeRecorder()
	responder := httpx.NewResponder(recorder)
	r := chi.NewRouter()
	r.Get("/x/{id}", func(w http.ResponseWriter, req *http.Request) {
		_, _ = responder.RouteUUID(w, req, "id", map[string]int{"n": 1}, nil)
	})
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/x/zzz", nil))
	recorder.waitForRecord(t)

	require.Equal(t, 404, rec.Code)
	require.Equal(t, "Not Found", recorder.lastEntry().Message)
}

func TestErrorBody_HasTheEnvelopeShape(t *testing.T) {
	require.Equal(t, map[string]string{"error": "c", "message": "m"}, httpx.ErrorBody("c", "m"))
}
